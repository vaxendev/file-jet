import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { loadSource } from './helpers/source-module.mjs'

const app = new URL('../app/', import.meta.url)
const vueFiles = readdirSync(app, {
    recursive: true
})
    .map(file => {
        return file.replaceAll('\\', '/')
    })
    .filter(file => {
        return file.endsWith('.vue')
    })

function read(file) {
    return readFileSync(new URL(encodeURI(file), app), 'utf8')
}

function filesContaining(pattern) {
    return vueFiles.filter(file => {
        return pattern.test(read(file))
    })
}

test('detail tabs wrap with the arrow keys and jump with Home and End', () => {
    const { nextDetailTab } = loadSource('app/utils/detailTabs.ts')

    assert.equal(nextDetailTab('details', 'ArrowRight'), 'edit')
    assert.equal(nextDetailTab('share', 'ArrowRight'), 'details')
    assert.equal(nextDetailTab('details', 'ArrowLeft'), 'share')
    assert.equal(nextDetailTab('edit', 'Home'), 'details')
    assert.equal(nextDetailTab('edit', 'End'), 'share')
})

test('other keys leave the detail tabs alone', () => {
    const { nextDetailTab } = loadSource('app/utils/detailTabs.ts')

    assert.equal(nextDetailTab('edit', 'Enter'), null)
})

test('file, folder and note pages share the details workspace', () => {
    const pages = [
        'pages/(user)/files/[id].vue',
        'pages/(user)/folders/[folderId].vue',
        'pages/(user)/notes/[noteId].vue'
    ]

    for (const page of pages) {
        assert.ok(read(page).includes('<DetailsWorkspace'), page)
    }
})

test('only one component draws the information card', () => {
    const card = ['components/ui/DetailsInfoCard.vue']

    assert.deepEqual(filesContaining(/\bfile-information\b/), card)
    assert.deepEqual(filesContaining(/\bfile-actions\b/), card)
})

test('the unused details panel is gone', () => {
    assert.equal(existsSync(new URL('components/ui/DetailsPanel.vue', app)), false)
})

test('a file name that is not being renamed lets the click through to its row or card', () => {
    const page = read('pages/(user)/files/index.vue')
    const nameFields = page.match(/<input\b[^]*?\/>/g).filter(field => {
        return field.includes(':disabled="editingFileId !== file.id"')
    })

    assert.equal(nameFields.length, 2)

    for (const field of nameFields) {
        const classes = field.match(/\sclass="([^"]*)"/)[1].split(/\s+/)

        assert.ok(classes.includes('disabled:pointer-events-none'), classes.join(' '))
    }
})
