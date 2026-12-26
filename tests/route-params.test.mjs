import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const server = new URL('../server/', import.meta.url)

// Helpers in server/utils that read a fixed route parameter for their caller.
const helperParams = {
    getPublicShare: 'token',
    publicFileRequest: 'token'
}

// Names come from the directory listing, so a folder that kept its old case on Windows is seen.
const routeFiles = readdirSync(server, {
    recursive: true
})
    .map(file => {
        return file.replaceAll('\\', '/')
    })
    .filter(file => {
        return /^(api|routes|middleware)\/.*\.(ts|js|mjs)$/.test(file)
    })

function sourceOf(file) {
    const path = file.split('/').map(encodeURIComponent).join('/')
    return readFileSync(new URL(path, server), 'utf8')
}

function paramsInPath(file) {
    return [...file.matchAll(/\[(?:\.\.\.)?(\w+)\]/g)].map(match => {
        return match[1]
    })
}

function paramsRead(source) {
    const names = []
    const reads =
        /\b(?:getRouterParam|inboxParam)\(\s*event,\s*(['"])(\w+)\1|\bcontext\.params[?!]?\.(\w+)/g

    for (const match of source.matchAll(reads)) {
        names.push(match[2] ?? match[3])
    }

    for (const [helper, name] of Object.entries(helperParams)) {
        if (source.includes(`${helper}(`)) {
            names.push(name)
        }
    }

    return names
}

test('server routes read only parameters that their own path provides', () => {
    const mismatches = []
    let readCount = 0

    for (const file of routeFiles) {
        const provided = paramsInPath(file)

        for (const name of paramsRead(sourceOf(file))) {
            readCount++

            if (!provided.includes(name)) {
                mismatches.push(`${file} reads ${name}`)
            }
        }
    }

    assert.notEqual(readCount, 0)
    assert.deepEqual(mismatches, [])
})

test('server routes read parameters in a form the check above understands', () => {
    const unchecked = routeFiles.filter(file => {
        const source = sourceOf(file)
        const calls = source.match(/\b(?:getRouterParam|inboxParam)\(/g) ?? []
        const literalCalls =
            source.match(/\b(?:getRouterParam|inboxParam)\(\s*event,\s*(['"])\w+\1/g) ?? []
        const params = source.match(/\bcontext\.params\b/g) ?? []
        const namedParams = source.match(/\bcontext\.params[?!]?\.\w+/g) ?? []

        return (
            calls.length !== literalCalls.length ||
            params.length !== namedParams.length ||
            /\b(?:getRouterParams|getValidatedRouterParams)\(/.test(source)
        )
    })

    assert.deepEqual(unchecked, [])
})
