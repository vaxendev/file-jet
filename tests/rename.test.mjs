import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { computed, markRaw, nextTick, ref } from 'vue'
import { ownerId } from './helpers/memory-prisma.mjs'
import { startRoutes } from './helpers/route-server.mjs'
import { loadSource } from './helpers/source-module.mjs'

const fileId = 'abcdef00-0000-4000-8000-000000000001'
const folderId = 'abcdef00-0000-4000-8000-000000000002'
const otherUser = '10000000-0000-4000-8000-000000000099'

function startRename(t, name, others = {}) {
    return startRoutes(t, {
        routes: ['files/[fileId]/index.patch.ts'],
        withActivity: true,
        rows: {
            ...others,
            files: [
                {
                    id: fileId,
                    name,
                    original_name: name,
                    storage_key: `${ownerId}/file`
                },
                ...(others.files ?? [])
            ]
        }
    })
}

function rename(server, newName) {
    return server.locked('patch', `/api/files/${fileId}`, {
        newName
    })
}

const renames = [
    ['report.txt', 'base', 'base.txt'],
    ['report.txt', 'summary.txt', 'summary.txt'],
    ['PHOTO.JPG', 'photo.jpg', 'photo.JPG'],
    ['a.txt', 'a.md', 'a.md.txt'],
    ['archive.tar.gz', 'backup.tar', 'backup.tar.gz'],
    ['archive.tar.gz', 'backup.tar.gz', 'backup.tar.gz'],
    ['double.txt.txt', 'double', 'double.txt'],
    ['README', 'NOTES', 'NOTES'],
    ['README', 'NOTES.md', 'NOTES.md'],
    ['README', '.txt', '.txt'],
    ['.env', 'prod', 'prod'],
    ['.gitignore', '.gitignore-old', '.gitignore-old'],
    ['ends.', 'other', 'other'],
    ['dot.txt', 'dotted.', 'dotted..txt'],
    ['a.txt', '  spaced name  ', 'spaced name.txt'],
    ['a.txt', 'x .txt', 'x .txt'],
    ['a.txt', `${'n'.repeat(251)}.txt`, `${'n'.repeat(251)}.txt`]
]

for (const [original, typed, expected] of renames) {
    test(`renaming ${original} to "${typed.slice(0, 20)}" (${typed.length}) keeps one extension`, async t => {
        const server = await startRename(t, original)
        const answer = await rename(server, typed)

        assert.equal(answer.status, 200)
        assert.equal(answer.json.file.original_name, expected)
        assert.equal(answer.json.file.name, expected)
        assert.equal(server.tables.files[0].original_name, expected)
        assert.equal(server.tables.files[0].name, expected)
    })
}

test('a rename is recorded with the old and the new full name', async t => {
    const server = await startRename(t, 'report.txt')
    await rename(server, 'summary.txt')
    const [entry] = server.tables.activity_entries

    assert.equal(entry.action, 'renamed')
    assert.equal(entry.name, 'summary.txt')
    assert.equal(entry.previous_name, 'report.txt')
})

const refused = [
    ['   ', 'Filename is required.'],
    ['.txt', 'Filename is required.'],
    [' .TXT ', 'Filename is required.'],
    ['..', 'Invalid filename.'],
    ['a/b.txt', 'Invalid filename.'],
    ['n'.repeat(252), 'Invalid filename.'],
    [`${'n'.repeat(252)}.txt`, 'Invalid filename.']
]

for (const [typed, message] of refused) {
    test(`the name "${typed.slice(0, 20)}" (${typed.length}) is refused`, async t => {
        const server = await startRename(t, 'a.txt')
        const answer = await rename(server, typed)

        assert.equal(answer.status, 400)
        assert.equal(answer.json.message, message)
        assert.equal(server.tables.files[0].original_name, 'a.txt')
    })
}

const conflicts = [
    ['taken.txt', 'taken.txt'],
    ['taken.txt', 'TAKEN'],
    ['MY_FILE.txt', 'my_file.txt']
]

for (const [existing, typed] of conflicts) {
    test(`renaming to "${typed}" conflicts with ${existing} in the same folder`, async t => {
        const server = await startRename(t, 'mine.txt', {
            files: [
                {
                    name: existing,
                    original_name: existing
                }
            ]
        })
        const answer = await rename(server, typed)

        assert.equal(answer.status, 409)
        assert.equal(answer.json.message, 'A file with this name already exists.')
        assert.equal(server.tables.files[0].original_name, 'mine.txt')
    })
}

const similarNames = [
    ['IMG-001.txt', 'IMG_001'],
    ['100 items.txt', '100%']
]

for (const [existing, typed] of similarNames) {
    test(`"${typed}" is free beside ${existing}`, async t => {
        const server = await startRename(t, 'mine.txt', {
            files: [
                {
                    name: existing,
                    original_name: existing
                }
            ]
        })
        const answer = await rename(server, typed)

        assert.equal(answer.status, 200)
        assert.equal(answer.json.file.original_name, `${typed}.txt`)
    })
}

test('a file keeps its own name beside another letter case', async t => {
    const server = await startRename(t, 'report.txt', {
        files: [
            {
                name: 'Report.txt',
                original_name: 'Report.txt'
            }
        ]
    })

    assert.equal((await rename(server, 'report.txt')).status, 200)
    assert.equal((await rename(server, 'REPORT.txt')).status, 409)
})

test('names in other folders, in the trash and of other users are free', async t => {
    const server = await startRename(t, 'mine.txt', {
        folders: [
            {
                id: folderId,
                name: 'Folder'
            }
        ],
        files: [
            {
                folder_id: folderId,
                name: 'taken.txt',
                original_name: 'taken.txt'
            },
            {
                user_id: otherUser,
                name: 'taken.txt',
                original_name: 'taken.txt'
            }
        ],
        trash: [
            {
                item_type: 'file',
                item_id: folderId,
                name: 'taken.txt',
                original_name: 'taken.txt'
            }
        ]
    })
    const answer = await rename(server, 'taken.txt')

    assert.equal(answer.status, 200)
    assert.equal(answer.json.file.original_name, 'taken.txt')
})

test('only the letter case of the own name can change', async t => {
    const server = await startRename(t, 'mine.txt')
    const answer = await rename(server, 'Mine.txt')

    assert.equal(answer.status, 200)
    assert.equal(answer.json.file.original_name, 'Mine.txt')
})

function readPage(page) {
    const file = new URL(encodeURI(`../app/pages/(user)/${page}.vue`), import.meta.url)

    return parse(readFileSync(file, 'utf8')).descriptor
}

// Runs the named top level declarations of a page without the rest of its setup.
function runDeclarations(page, names, globals) {
    const source = ts.createSourceFile(
        'page.ts',
        readPage(page).scriptSetup.content,
        ts.ScriptTarget.ES2022,
        true
    )
    const code = source.statements
        .filter(statement => {
            return (
                ts.isVariableStatement(statement) &&
                names.includes(statement.declarationList.declarations[0].name.getText())
            )
        })
        .map(statement => {
            return statement.getText()
        })
        .join('\n')
    const { outputText } = ts.transpileModule(`${code}\nreturn { ${names.join(', ')} }`, {
        compilerOptions: {
            target: ts.ScriptTarget.ES2022
        }
    })

    return new Function(...Object.keys(globals), outputText)(...Object.values(globals))
}

function fakeDocument() {
    const body = {}
    const page = {
        body,
        activeElement: body
    }
    const add = (values = {}) => {
        const element = {
            dataset: {},
            matches() {
                return false
            },
            focus() {
                page.activeElement = element
            },
            ...values
        }

        return element
    }

    return {
        page,
        add
    }
}

function openPage(page) {
    const sent = []
    const { page: document, add } = fakeDocument()
    const item = add()
    const input = add({
        dataset: {
            fileId
        },
        matches() {
            return true
        },
        select() {},
        closest() {
            return {
                querySelector() {
                    return item
                }
            }
        }
    })
    document.querySelector = selector => {
        return selector.startsWith('[data-preview-id') ? item : input
    }
    const names = [
        'editingFileId',
        'editingFileName',
        'isSavingRename',
        'startRename',
        'closeRename',
        'cancelRename',
        'saveRename'
    ]

    names.push(page === 'home/index' ? 'nameInput' : 'hasRenameFocus')

    const refresh = async () => {}
    const view = {
        refresh
    }
    const actions = runDeclarations(page, names, {
        ref,
        nextTick,
        document,
        renameFile(id, name) {
            return new Promise((resolve, reject) => {
                sent.push({
                    name,
                    reject,
                    resolve() {
                        resolve({
                            file: {
                                name: `${name}.txt`,
                                original_name: `${name}.txt`
                            }
                        })
                    }
                })
            })
        },
        fetchAll() {
            return view.refresh()
        },
        refreshDashboard: refresh,
        error: ref(''),
        openToast() {},
        localize(text) {
            return text
        },
        resolveApiError() {
            return ''
        }
    })

    if (actions.nameInput) {
        actions.nameInput.value = markRaw(input)
    }

    return Object.assign(view, actions, {
        sent,
        document,
        item,
        input,
        file: {
            id: fileId,
            name: 'old.txt'
        },
        clickElsewhere() {
            const other = add()
            other.focus()

            return other
        }
    })
}

for (const page of ['files/index', 'home/index']) {
    test(`${page}: Esc drops the typed name and returns the focus to the item`, async () => {
        const view = openPage(page)
        await view.startRename(view.file)
        view.editingFileName.value = 'discarded'
        await view.cancelRename()

        assert.equal(view.editingFileId.value, null)
        assert.equal(view.document.activeElement, view.item)

        await view.saveRename(view.file)
        assert.equal(view.sent.length, 0)
    })

    test(`${page}: Enter returns the focus to the item after the save`, async () => {
        const view = openPage(page)
        await view.startRename(view.file)
        view.editingFileName.value = 'new'
        const saving = view.saveRename(view.file)
        assert.equal(view.document.activeElement, view.input)
        view.sent[0].resolve()
        await saving

        assert.equal(view.editingFileId.value, null)
        assert.equal(view.document.activeElement, view.item)
    })

    test(`${page}: leaving the field saves without moving the focus`, async () => {
        const view = openPage(page)

        for (const name of ['old.txt', 'new']) {
            await view.startRename(view.file)
            view.editingFileName.value = name
            const other = view.clickElsewhere()
            const saving = view.saveRename(view.file)
            view.sent[0]?.resolve()
            await saving

            assert.equal(view.editingFileId.value, null)
            assert.equal(view.document.activeElement, other)
        }

        assert.equal(view.sent.length, 1)
    })

    test(`${page}: a click elsewhere after Enter sends no second request`, async () => {
        const view = openPage(page)
        await view.startRename(view.file)
        view.editingFileName.value = 'new'
        const saving = view.saveRename(view.file)
        const other = view.clickElsewhere()
        const blurred = view.saveRename(view.file)
        await view.cancelRename()

        assert.equal(view.sent.length, 1)
        assert.equal(view.editingFileId.value, fileId)

        view.sent[0].resolve()
        await Promise.all([saving, blurred])
        assert.equal(view.editingFileId.value, null)
        assert.equal(view.document.activeElement, other)
    })

    test(`${page}: a failed rename can be sent again`, async () => {
        const view = openPage(page)
        await view.startRename(view.file)
        view.editingFileName.value = 'new'
        const saving = view.saveRename(view.file)
        view.sent[0].reject(new Error('refused'))
        await saving

        assert.equal(view.editingFileId.value, fileId)
        assert.equal(view.document.activeElement, view.input)
        const again = view.saveRename(view.file)
        assert.equal(view.sent.length, 2)
        view.sent[1].resolve()
        await again
    })
}

test('the focus returns to a row that the new name moved in the list', async () => {
    const view = openPage('files/index')
    await view.startRename(view.file)
    view.editingFileName.value = 'new'
    view.refresh = async () => {
        view.document.activeElement = view.document.body
    }
    const saving = view.saveRename(view.file)
    view.sent[0].resolve()
    await saving

    assert.equal(view.document.activeElement, view.item)
})

test('home shows the name the server stored', async () => {
    const view = openPage('home/index')
    await view.startRename(view.file)
    view.editingFileName.value = 'new'
    const saving = view.saveRename(view.file)
    view.sent[0].resolve()
    await saving

    assert.equal(view.file.name, 'new.txt')
})

test('cancelling the folder form restores the name and focuses the Details tab', async () => {
    const { page: document, add } = fakeDocument()
    const input = add()
    const activeTab = ref('edit')
    const tab = add({
        id: 'folder-details-tab'
    })
    document.getElementById = id => {
        return id === tab.id ? tab : null
    }
    const { cancelEdit, draftName } = runDeclarations(
        'folders/[folderId]',
        ['draftName', 'saveError', 'cancelRename', 'cancelEdit'],
        {
            ref,
            document,
            activeTab,
            // The browser drops the focus when the form is hidden.
            async nextTick() {
                assert.equal(activeTab.value, 'details')
                document.activeElement = document.body
            },
            folder: ref({
                name: 'Old'
            })
        }
    )
    input.focus()
    draftName.value = 'Typed'
    await cancelEdit()

    assert.equal(draftName.value, 'Old')
    assert.equal(document.activeElement, tab)
})

test('the detail page and the server agree on the extension', () => {
    const { getFileExtension } = loadSource('shared/utils/fileExtension.ts')
    const names = {
        'a.txt': '.txt',
        'archive.tar.gz': '.gz',
        '.env': '',
        'ends.': '',
        README: ''
    }

    for (const [name, extension] of Object.entries(names)) {
        const { originalExtension } = runDeclarations('files/[id]', ['originalExtension'], {
            computed,
            getFileExtension,
            file: ref({
                original_name: name
            })
        })

        assert.equal(getFileExtension(name), extension, name)
        assert.equal(originalExtension.value, extension, name)
    }
})
