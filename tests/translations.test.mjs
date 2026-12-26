import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { loadSource } from './helpers/source-module.mjs'

const root = new URL('../', import.meta.url)
const locales = Object.fromEntries(
    ['en', 'tr', 'de'].map(language => {
        return [language, JSON.parse(read(`i18n/locales/${language}.json`))]
    })
)
const { messageKey } = loadSource('shared/utils/locale.ts')
const { describeMessage } = loadSource('shared/utils/messageDescriptor.ts')

// The position of the text argument in each function that translates or describes it.
const translators = {
    $msg: 0,
    localize: 0,
    throwError: 1,
    resolveApiError: 1,
    messageKey: 0
}
const sourceFiles = ['app', 'shared', 'server'].flatMap(folder => {
    return readdirSync(new URL(`${folder}/`, root), {
        recursive: true
    })
        .map(file => {
            return `${folder}/${file.replaceAll('\\', '/')}`
        })
        .filter(file => {
            return /\.(vue|ts)$/.test(file) && !file.startsWith('shared/generated/')
        })
})

function read(file) {
    const path = file.split('/').map(encodeURIComponent).join('/')
    return readFileSync(new URL(path, root), 'utf8')
}

function templateExpressions(node) {
    const expressions = []

    if (node.type === 5) {
        expressions.push(node.content.content)
    }

    for (const property of node.props ?? []) {
        if (property.type === 7 && property.exp) {
            expressions.push(property.exp.content)
        }
    }

    for (const child of node.children ?? []) {
        expressions.push(...templateExpressions(child))
    }

    return expressions
}

function codeOf(file) {
    if (!file.endsWith('.vue')) {
        return [read(file)]
    }

    const { descriptor } = parse(read(file))
    const scripts = [descriptor.script?.content, descriptor.scriptSetup?.content].filter(Boolean)
    const template = descriptor.template ? templateExpressions(descriptor.template.ast) : []

    return [
        ...scripts,
        ...template.map(expression => {
            return `(${expression})`
        })
    ]
}

function isInCatalog(text) {
    return Object.hasOwn(locales.en, messageKey(text)) || Boolean(describeMessage(text))
}

function visitCode(code, visit) {
    const walk = node => {
        visit(node)
        ts.forEachChild(node, walk)
    }
    walk(ts.createSourceFile('source.ts', code, ts.ScriptTarget.Latest, true))
}

function literalTexts(node) {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        return [node.text]
    }
    if (ts.isTemplateExpression(node)) {
        const spans = node.templateSpans.map(span => {
            return `1${span.literal.text}`
        })
        return [node.head.text + spans.join('')]
    }
    if (ts.isParenthesizedExpression(node)) {
        return literalTexts(node.expression)
    }
    if (ts.isConditionalExpression(node)) {
        return [...literalTexts(node.whenTrue), ...literalTexts(node.whenFalse)]
    }
    if (
        ts.isBinaryExpression(node) &&
        [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(
            node.operatorToken.kind
        )
    ) {
        return [...literalTexts(node.left), ...literalTexts(node.right)]
    }
    return []
}

function translatedArgument(node) {
    if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression)) {
        return
    }
    const name = node.expression.text

    return Object.hasOwn(translators, name) ? node.arguments[translators[name]] : undefined
}

function messagesFor(language) {
    const texts = locales[language]

    return loadSource('app/utils/messages.ts', {
        globals: {
            tryUseNuxtApp: () => {
                return {
                    $i18n: {
                        locale: {
                            value: language
                        },
                        te: key => {
                            return Object.hasOwn(locales.en, key)
                        },
                        t: (key, params = {}) => {
                            return texts[key].replace(/\{(\w+)\}/g, (match, name) => {
                                return String(params[name] ?? match)
                            })
                        }
                    }
                }
            }
        }
    })
}

test('the three locale files have the same keys and placeholders', () => {
    const placeholders = text => {
        return [...new Set(text.match(/\{\w+\}/g) ?? [])].sort()
    }

    for (const language of ['tr', 'de']) {
        assert.deepEqual(Object.keys(locales[language]).sort(), Object.keys(locales.en).sort())

        for (const [key, text] of Object.entries(locales.en)) {
            assert.deepEqual(placeholders(locales[language][key]), placeholders(text), key)
        }
    }
})

test('the generated catalog matches the locale files', () => {
    const { messageCatalog } = loadSource('shared/generated/messageCatalog.ts')

    assert.deepEqual(messageCatalog, locales)
})

test('every literal text given to a translate function is in the catalog', () => {
    const missing = []
    let literalCount = 0

    for (const file of sourceFiles) {
        for (const code of codeOf(file)) {
            visitCode(code, node => {
                const argument = translatedArgument(node)

                for (const text of argument ? literalTexts(argument) : []) {
                    literalCount++

                    if (text && !isInCatalog(text)) {
                        missing.push(`${file}: ${text}`)
                    }
                }
            })
        }
    }

    assert.ok(literalCount > 1000)
    assert.deepEqual(missing, [])
})

test('every text in a label map is in the catalog', () => {
    const missing = []
    let labelCount = 0

    for (const file of sourceFiles) {
        for (const code of codeOf(file)) {
            visitCode(code, node => {
                const isLabelMap =
                    ts.isVariableDeclaration(node) &&
                    (/Labels$/.test(node.name.getText()) ||
                        ['activityActions', 'fileReturnPages'].includes(node.name.getText()))

                if (!isLabelMap || !node.initializer) {
                    return
                }
                visitCode(`(${node.initializer.getText()})`, entry => {
                    if (ts.isPropertyAssignment(entry)) {
                        for (const text of literalTexts(entry.initializer)) {
                            labelCount++

                            if (!isInCatalog(text)) {
                                missing.push(`${file}: ${text}`)
                            }
                        }
                    }
                })
            })
        }
    }

    assert.notEqual(labelCount, 0)
    assert.deepEqual(missing, [])
})

test('errors thrown by the shared parsers are in the catalog', () => {
    const missing = []

    for (const file of ['resumableUpload', 'sender', 'tags']) {
        visitCode(read(`shared/utils/${file}.ts`), node => {
            const isError =
                (ts.isNewExpression(node) || ts.isCallExpression(node)) &&
                ['Error', 'fail'].includes(node.expression.getText())

            for (const text of isError ? literalTexts(node.arguments[0]) : []) {
                if (!isInCatalog(text)) {
                    missing.push(text)
                }
            }
        })
    }

    assert.deepEqual(missing, [])
})

const downloadLimitHelp =
    'Leave blank for unlimited downloads. Previews do not count. Each download start counts, including retries and downloads by you. A folder ZIP counts once; downloading a child separately counts once. The link closes when the limit is reached.'

for (const text of [
    'None',
    'Favorited',
    'Never',
    'Active',
    'File',
    'Folder',
    downloadLimitHelp,
    'Update this account below.'
]) {
    test(`"${text.slice(0, 40)}" is translated in Turkish and German`, () => {
        assert.equal(messagesFor('en').localize(text), text)
        assert.notEqual(messagesFor('tr').localize(text), text)
        assert.notEqual(messagesFor('de').localize(text), text)
    })
}

test('detail pages translate the None, Favorited and Never values', () => {
    const raw = []

    for (const page of ['files/[id]', 'folders/[folderId]', 'notes/[noteId]']) {
        for (const code of codeOf(`app/pages/(user)/${page}.vue`)) {
            visitCode(code, node => {
                if (
                    ts.isStringLiteral(node) &&
                    ['None', 'Favorited', 'Never'].includes(node.text) &&
                    translatedArgument(node.parent) !== node
                ) {
                    raw.push(`${page}: ${node.text}`)
                }
            })
        }
    }

    assert.deepEqual(raw, [])
})

test('templates translate label maps that keep their English values', () => {
    const raw = []

    for (const file of sourceFiles) {
        if (!file.endsWith('.vue')) {
            continue
        }
        const template = parse(read(file)).descriptor.template

        for (const expression of template ? templateExpressions(template.ast) : []) {
            if (/^\s*(typeLabels|statusLabels|reviewLabels)\[/.test(expression)) {
                raw.push(`${file}: ${expression.trim()}`)
            }
        }
    }

    assert.deepEqual(raw, [])
})

test('templates have no untranslated help sentences', () => {
    const raw = []
    const collect = (file, node) => {
        if (node.type === 2 && /[a-z]{2,} [a-z]{2,}/i.test(node.content)) {
            raw.push(`${file}: ${node.content.trim()}`)
        }
        for (const child of node.children ?? []) {
            collect(file, child)
        }
    }

    for (const file of sourceFiles) {
        const template = file.endsWith('.vue') && parse(read(file)).descriptor.template

        if (template) {
            collect(file, template.ast)
        }
    }

    assert.deepEqual(raw, [])
})

test('move conflicts name the item type in the selected language', () => {
    const names = ['Report', '5 items', 'A "b" file named "c"', 'Really?']
    const expected = {
        file: ['bir dosya', 'Eine Datei'],
        folder: ['bir klasör', 'Ein Ordner'],
        note: ['bir not', 'Eine Notiz']
    }

    for (const [type, [turkish, german]] of Object.entries(expected)) {
        for (const name of names) {
            const message = `A ${type} named "${name}" already exists in the destination.`
            const descriptor = describeMessage(message)

            assert.deepEqual(descriptor?.params, {
                p0: name
            })
            assert.ok(messagesFor('tr').localize(message).includes(turkish))
            assert.ok(messagesFor('de').localize(message).startsWith(german))
            assert.equal(messagesFor('en').localize(message), message)
        }
    }
})

test('activity lists translate stored texts and leave names of user items alone', () => {
    const { localizeActivityName, localizeActivityLocation } = messagesFor('tr')

    assert.equal(localizeActivityName('batch', '12 uploaded files'), '12 dosya yüklendi')
    assert.equal(localizeActivityName('batch', '12 uploaded items'), '12 öğe yüklendi')
    assert.equal(localizeActivityName('file', '12 uploaded files'), '12 uploaded files')
    assert.equal(localizeActivityName('folder', 'Folder'), 'Folder')
    assert.equal(localizeActivityLocation('Root'), 'Kök klasör')
    assert.equal(localizeActivityLocation('Notes'), 'Notes')

    const plain = messagesFor('en')

    assert.equal(plain.localizeActivityName('batch', '1 uploaded files'), '1 uploaded files')
    assert.equal(plain.localizeActivityLocation('Root'), 'Root')
})

test('type names are translated and stay the same when translated again', () => {
    for (const language of Object.keys(locales)) {
        const { localize } = messagesFor(language)

        for (const type of ['File', 'Folder', 'Note', 'Inbox', 'Batch', 'Item']) {
            assert.equal(localize(localize(type)), localize(type))
        }
        for (const type of ['file', 'folder', 'note', 'inbox', 'batch']) {
            assert.notEqual(messagesFor('tr').localize(type), type)
        }
    }
})
