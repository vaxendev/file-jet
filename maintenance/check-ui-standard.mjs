import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, extname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const defaultTargets = ['app', 'public/filejet-offline', 'public/offline-notes.html']
const extensions = new Set(['.vue', '.css', '.ts', '.js', '.html'])
const excluded = new Set(['node_modules', 'public/filejet-offline/locales'])

const sides = 't|r|b|l|s|e|tl|tr|bl|br|ss|se|es|ee'
const allowedClass = new RegExp(
    `^rounded-(?:(?:${sides})-)?(?:panel|control|small|full|none|\\[inherit\\])$`
)
const allowedRadii = new Set([
    'var(--radius-panel)',
    'var(--radius-control)',
    'var(--radius-small)',
    '0',
    '0px',
    '50%',
    '100%',
    '999px',
    '9999px',
    'inherit'
])
const iconSets = new Set(['solar', 'material-symbols', 'lucide', 'mdi'])

// The first alternative consumes strings, URLs and tags, so comment marks inside them are kept.
const cssCommentPattern =
    /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|url\([^)"']*\)|(\/\*[\s\S]*?\*\/)/g
const htmlCommentPattern = /<\/?[a-zA-Z](?:"[^"]*"|'[^']*'|[^"'>])*>|(<!--[\s\S]*?-->)/g
const sectionPattern = /<!--[\s\S]*?-->|<(script|style)\b[^>]*>([\s\S]*?)<\/\1\s*>/g
const attributePattern = /(?<=[\s"'])([:@#\w][^\s"'<>=]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
const applyPattern = /@apply\s+([^;}]*)/g
const radiusPattern =
    /(?<![\w-])(?:-webkit-|-moz-)?(?:border-(?:[a-z]+-[a-z]+-)?radius|border(?:[A-Z][a-z]+[A-Z][a-z]+)?Radius)(['"]?)\s*:\s*/g
const regexPrefixPattern = /(?:^|[(,=:[!&|?{};<>+\-*%~]|\b(?:return|typeof|case|in|of))\s*$/
const radiusTypePattern =
    /^(?:string|number|null|undefined)(?:\s*\|\s*(?:string|number|null|undefined))*$/

const classMessage = 'Yalnızca rounded-panel, rounded-control veya rounded-small kullanın.'
const radiusMessage = 'Yarıçap için --radius-panel, --radius-control veya --radius-small kullanın.'

function blank(text) {
    return text.replace(/[^\r\n]/g, ' ')
}

function blankComments(text, pattern) {
    return text.replace(pattern, (match, comment) => {
        return comment ? blank(comment) : match
    })
}

function splitSections(filePath, source) {
    const extension = extname(filePath)
    if (extension === '.css') {
        return [
            {
                kind: 'style',
                text: source,
                offset: 0
            }
        ]
    }
    if (extension !== '.vue' && extension !== '.html') {
        return [
            {
                kind: 'script',
                text: source,
                offset: 0
            }
        ]
    }

    const sections = []
    let markup = source
    for (const match of source.matchAll(sectionPattern)) {
        if (!match[1]) {
            continue
        }
        const offset = match.index + match[0].indexOf('>') + 1
        const end = match.index + match[0].lastIndexOf('</')
        sections.push({
            kind: match[1],
            text: source.slice(offset, end),
            offset
        })
        markup = markup.slice(0, offset) + blank(source.slice(offset, end)) + markup.slice(end)
    }
    sections.push({
        kind: 'markup',
        text: markup,
        offset: 0
    })
    return sections
}

/*
 * Collects string literals and blanks comments in one pass, so neither is mistaken for the other.
 * Template expressions are blanked in their literal and read separately.
 */

function readScript(source, offset = 0) {
    const strings = []
    let code = source

    function blankComment(start) {
        const isLine = code[start + 1] === '/'
        const close = code.indexOf(isLine ? '\n' : '*/', start + 2)
        let end = code.length
        if (close !== -1) {
            end = isLine ? close : close + 2
        }
        code = code.slice(0, start) + blank(code.slice(start, end)) + code.slice(end)
        return end
    }

    function readQuoted(start) {
        const quote = code[start]
        let index = start + 1
        while (index < code.length && code[index] !== quote) {
            if (code[index] === '\n') {
                return index
            }
            index += code[index] === '\\' ? 2 : 1
        }
        strings.push({
            text: code.slice(start + 1, index),
            offset: offset + start + 1
        })
        return index + 1
    }

    function readTemplate(start) {
        let text = ''
        let index = start + 1
        while (index < code.length && code[index] !== '`') {
            let next = index + (code[index] === '\\' ? 2 : 1)
            if (code.startsWith('${', index)) {
                next = readCode(index + 2, true)
                text += blank(code.slice(index, next))
            } else {
                text += code.slice(index, next)
            }
            index = next
        }
        strings.push({
            text,
            offset: offset + start + 1
        })
        return index + 1
    }

    function readRegex(start) {
        let inSet = false
        let index = start + 1
        while (index < code.length && code[index] !== '\n') {
            if (code[index] === '/' && !inSet) {
                return index + 1
            }
            if (code[index] === '[') {
                inSet = true
            } else if (code[index] === ']') {
                inSet = false
            }
            index += code[index] === '\\' ? 2 : 1
        }
        return start + 1
    }

    function readCode(start, insideTemplate) {
        let depth = 0
        let index = start
        while (index < code.length) {
            const character = code[index]
            if (character === "'" || character === '"') {
                index = readQuoted(index)
                continue
            }
            if (character === '`') {
                index = readTemplate(index)
                continue
            }
            if (character === '/' && /[/*]/.test(code[index + 1] ?? '')) {
                index = blankComment(index)
                continue
            }
            if (
                character === '/' &&
                regexPrefixPattern.test(code.slice(Math.max(0, index - 200), index))
            ) {
                index = readRegex(index)
                continue
            }
            if (character === '{') {
                depth += 1
            }
            if (character === '}') {
                if (insideTemplate && depth === 0) {
                    return index + 1
                }
                depth -= 1
            }
            index += 1
        }
        return index
    }

    readCode(0, false)
    return {
        strings,
        code
    }
}

function collectClassRegions(section) {
    if (section.kind === 'style') {
        return Array.from(section.text.matchAll(applyPattern), match => {
            return {
                text: match[1],
                offset: section.offset + match.index + match[0].length - match[1].length,
                isClassList: true
            }
        })
    }

    const regions = []
    for (const match of section.text.matchAll(attributePattern)) {
        const value = match[2] ?? match[3]
        const offset = section.offset + match.index + match[0].length - 1 - value.length
        const isBound = /^(?:[:@#]|v-)/.test(match[1])
        const name = match[1].replace(/^(?::|v-bind:)/, '')
        const isClassList = /^(?:class|ui)$|-class$|[a-z]Class$/.test(name)
        if (isBound) {
            for (const string of readScript(value, offset).strings) {
                regions.push({
                    ...string,
                    isClassList
                })
            }
        } else if (isClassList) {
            regions.push({
                text: value,
                offset,
                isClassList
            })
        }
    }
    return regions
}

/* Splits "max-phone:rounded-xl!" on colons outside brackets. */

function splitVariants(token) {
    const parts = ['']
    let depth = 0
    for (const character of token) {
        if (character === '[' || character === '(') {
            depth += 1
        } else if (character === ']' || character === ')') {
            depth = Math.max(0, depth - 1)
        }
        if (character === ':' && depth === 0) {
            parts.push('')
        } else {
            parts[parts.length - 1] += character
        }
    }
    return parts
}

function findClassHits(region) {
    // Script strings may hold HTML, so attribute punctuation also separates tokens there.
    const tokenPattern = region.isClassList ? /\S+/g : /[^\s"'<>=]+/g
    const looksLikeClassList =
        region.isClassList ||
        region.text.trim() === 'rounded' ||
        region.text.split(/\s+/).some(token => {
            return /[-:[]/.test(token)
        })
    const hits = []
    for (const match of region.text.matchAll(tokenPattern)) {
        const parts = splitVariants(match[0])
        const value = parts.at(-1).replace(/^!|!$/g, '')
        if (iconSets.has(parts[0]) || allowedClass.test(value)) {
            continue
        }
        if (value.startsWith('rounded-') || (value === 'rounded' && looksLikeClassList)) {
            hits.push({
                index: region.offset + match.index,
                value,
                reason: classMessage
            })
        }
    }
    return hits
}

function readRadiusValue(source, match) {
    const start = match.index + match[0].length
    const rest = source.slice(start)
    const quote = rest[0]
    if (quote === "'" || quote === '"' || quote === '`') {
        return rest.slice(1).split(quote)[0]
    }
    if (match[1] || match[0].includes('Radius')) {
        return rest.match(/^[^,;}"\r\n]*/)[0]
    }
    const value = rest.match(/^[^;}"'`<\]]*/)[0]
    // Tailwind writes spaces as underscores in arbitrary properties.
    return source[match.index - 1] === '[' ? value.replaceAll('_', ' ') : value
}

function findRadiusHits(source) {
    const hits = []
    for (const match of source.matchAll(radiusPattern)) {
        const value = readRadiusValue(source, match)
            .replace(/\s*!important\s*$/, '')
            .replace(/\s+/g, ' ')
            .trim()
        const isAllowed =
            radiusTypePattern.test(value) ||
            value.split(/[\s/]+/).every(part => {
                return allowedRadii.has(part)
            })
        if (!isAllowed) {
            hits.push({
                index: match.index,
                value,
                reason: radiusMessage
            })
        }
    }
    return hits
}

/* Returns the section text without comments and the texts that may hold classes. */

function readSection(section) {
    if (section.kind === 'script') {
        const script = readScript(section.text, section.offset)
        return {
            text: script.code,
            regions: script.strings.map(string => {
                return {
                    ...string,
                    isClassList: false
                }
            })
        }
    }
    const pattern = section.kind === 'style' ? cssCommentPattern : htmlCommentPattern
    const text = blankComments(section.text, pattern)
    return {
        text,
        regions: collectClassRegions({
            ...section,
            text
        })
    }
}

export function findUiViolations(filePath, source, exceptions = []) {
    const file = filePath.replaceAll('\\', '/')
    const sourceLines = source.split('\n')
    const hits = []
    for (const section of splitSections(file, source)) {
        const { text, regions } = readSection(section)
        for (const hit of findRadiusHits(text)) {
            hits.push({
                ...hit,
                index: section.offset + hit.index
            })
        }
        for (const region of regions) {
            hits.push(...findClassHits(region))
        }
    }

    return hits
        .sort((first, second) => {
            return first.index - second.index
        })
        .map(hit => {
            return {
                file,
                line: source.slice(0, hit.index).split('\n').length,
                value: hit.value,
                reason: hit.reason
            }
        })
        .filter(violation => {
            const line = sourceLines[violation.line - 1].trim()
            return !exceptions.some(exception => {
                return exception.file === file && exception.source === line
            })
        })
}

function listFiles(root, target) {
    const file = relative(root, target).replaceAll('\\', '/')
    if (!statSync(target).isDirectory()) {
        return extensions.has(extname(target)) ? [file] : []
    }
    if (excluded.has(file)) {
        return []
    }
    return readdirSync(target).flatMap(name => {
        return listFiles(root, resolve(target, name))
    })
}

function run() {
    const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
    const exceptions = JSON.parse(
        readFileSync(resolve(root, '.code-style-exceptions.json'), 'utf8')
    )
    const targets = process.argv.slice(2)
    const files = new Set(
        (targets.length ? targets : defaultTargets).flatMap(target => {
            return listFiles(root, resolve(root, target))
        })
    )
    const violations = Array.from(files).flatMap(file => {
        return findUiViolations(file, readFileSync(resolve(root, file), 'utf8'), exceptions)
    })
    if (violations.length) {
        for (const violation of violations) {
            console.error(
                `${violation.file}:${violation.line}: ${violation.value}: ${violation.reason}`
            )
        }
        process.exitCode = 1
        return
    }
    console.log(`Arayüz standardı kontrolü başarılı: ${files.size} dosya incelendi.`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    run()
}
