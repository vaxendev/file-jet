import assert from 'node:assert/strict'
import { test } from 'node:test'
import { memoryPrisma, ownerId } from './helpers/memory-prisma.mjs'
import { startRoutes } from './helpers/route-server.mjs'
import { loadSource } from './helpers/source-module.mjs'

function uid(number) {
    return `abcdef00-0000-4000-8000-${String(number).padStart(12, '0')}`
}

function assertLocked(answer, name) {
    assert.equal(answer.status, 423, name)
    assert.equal(answer.json.message, 'Unlock Hidden to access this item.', name)
    assert.equal(answer.json.data.hiddenLocked, true, name)
    assert.equal(answer.headers.get('cache-control'), 'private, no-store', name)
}

const visibleFolder = uid(1)
const hiddenFolder = uid(2)
const childFolder = uid(3)
const trashedHidden = uid(4)
const trashedChild = uid(5)

// hiddenFolder (live) > childFolder (live); trashedHidden > trashedChild (both in the trash).
const folderRows = {
    folders: [
        {
            id: visibleFolder,
            name: 'Visible'
        },
        {
            id: hiddenFolder,
            name: 'Secret',
            hidden: true
        },
        {
            id: childFolder,
            name: 'Child',
            parent_folder_id: hiddenFolder
        }
    ],
    trash: [
        {
            id: uid(14),
            item_type: 'folder',
            item_id: trashedHidden,
            root_folder_id: trashedHidden,
            name: 'Gone secret',
            hidden: true
        },
        {
            id: uid(15),
            item_type: 'folder',
            item_id: trashedChild,
            root_folder_id: trashedHidden,
            parent_folder_id: trashedHidden,
            name: 'Gone child'
        }
    ]
}

function trashedFile(number, values = {}) {
    return {
        id: uid(number),
        item_type: 'file',
        item_id: uid(number + 1000),
        name: `file-${number}`,
        original_name: `file-${number}`,
        size: 1n,
        storage_key: `${ownerId}/file-${number}`,
        ...values
    }
}

test('hidden folders are found through live and trashed parents, also in a cycle', async () => {
    const { prisma } = memoryPrisma({
        folders: [
            ...folderRows.folders,
            {
                id: uid(6),
                name: 'Under the trash',
                parent_folder_id: trashedChild
            },
            {
                id: uid(7),
                name: 'Loop one',
                parent_folder_id: uid(8),
                hidden: true
            },
            {
                id: uid(8),
                name: 'Loop two',
                parent_folder_id: uid(7)
            },
            {
                id: uid(9),
                user_id: uid(99),
                name: 'Foreign',
                hidden: true
            }
        ],
        trash: [
            ...folderRows.trash,
            {
                item_type: 'folder',
                item_id: uid(10),
                parent_folder_id: childFolder,
                name: 'Trashed alone'
            }
        ]
    })
    const { findHiddenFolders } = loadSource('server/utils/hiddenItems.ts', {
        stubs: {
            'server/utils/prisma.ts': {
                prisma
            }
        }
    })
    const found = await findHiddenFolders(ownerId)

    assert.deepEqual(
        found
            .map(folder => {
                return folder.id
            })
            .sort(),
        [
            hiddenFolder,
            childFolder,
            trashedHidden,
            trashedChild,
            uid(6),
            uid(7),
            uid(8),
            uid(10)
        ].sort()
    )
})

const trashRoutes = [
    'trash/index.get.ts',
    'trash/[itemId].patch.ts',
    'trash/[itemId].delete.ts',
    'trash/bulk-restore.post.ts',
    'trash/bulk-delete.post.ts'
]
const trashRows = {
    ...folderRows,
    trash: [
        ...folderRows.trash,
        trashedFile(20),
        trashedFile(21, {
            hidden: true
        }),
        trashedFile(22, {
            folder_id: childFolder
        }),
        trashedFile(23, {
            folder_id: trashedChild
        }),
        trashedFile(24, {
            folder_id: visibleFolder
        }),
        {
            id: uid(25),
            item_type: 'folder',
            item_id: uid(1025),
            root_folder_id: uid(1025),
            name: 'Mixed'
        },
        trashedFile(26, {
            folder_id: uid(1025),
            root_folder_id: uid(1025),
            hidden: true
        }),
        {
            id: uid(27),
            item_type: 'folder',
            item_id: uid(1027),
            root_folder_id: uid(1027),
            parent_folder_id: hiddenFolder,
            name: 'Trashed inside the hidden folder'
        }
    ]
}
const hiddenTrash = [14, 15, 21, 22, 23, 26, 27]
const openTrash = [20, 24, 25]

test('the trash list leaves hidden rows out until the unlock', async t => {
    const { locked, unlocked, calls } = await startRoutes(t, {
        rows: trashRows,
        routes: trashRoutes
    })
    const ids = ({ json }) => {
        return json.items
            .map(item => {
                return item.id
            })
            .sort()
    }
    const answer = await locked('get', '/api/trash')
    assert.deepEqual(ids(answer), openTrash.map(uid).sort())
    assert.equal(answer.json.hiddenOmitted, true)
    assert.ok(calls.length <= 4, calls.join())

    calls.length = 0
    const all = await unlocked('get', '/api/trash')
    assert.deepEqual(ids(all), [...openTrash, ...hiddenTrash].map(uid).sort())
    assert.equal(all.json.hiddenOmitted, false)
    assert.deepEqual(calls.sort(), ['trash.findMany', 'users.findUnique'])
})

test('the trash list of an account without hidden rows is complete', async t => {
    const { locked } = await startRoutes(t, {
        rows: {
            trash: [trashedFile(20)]
        },
        routes: trashRoutes
    })
    const { json } = await locked('get', '/api/trash')
    assert.equal(json.items.length, 1)
    assert.equal(json.hiddenOmitted, false)
})

const trashActions = {
    restore: (send, number) => {
        return send('patch', `/api/trash/${uid(number)}`)
    },
    'bulk restore': (send, number) => {
        return send('post', '/api/trash/bulk-restore', {
            itemIds: [uid(20), uid(number)]
        })
    },
    delete: (send, number) => {
        return send('delete', `/api/trash/${uid(number)}`)
    },
    'bulk delete': (send, number) => {
        return send('post', '/api/trash/bulk-delete', {
            itemIds: [uid(20), uid(number)]
        })
    }
}

for (const [name, run] of Object.entries(trashActions)) {
    test(`trash ${name}: anything hidden in the group needs the unlock`, async t => {
        const { locked, writes } = await startRoutes(t, {
            rows: trashRows,
            routes: trashRoutes
        })

        for (const number of [...hiddenTrash, 25]) {
            assertLocked(await run(locked, number), String(number))
            assert.deepEqual(writes, [])
        }

        const unknown = await run(locked, 999)
        assert.equal(unknown.status, 404)
        assert.equal((await run(locked, 24)).status, 200)
    })

    test(`trash ${name}: works on hidden rows after the unlock`, async t => {
        for (const number of [14, 21, 22, 25, 27]) {
            const { unlocked, tables } = await startRoutes(t, {
                rows: trashRows,
                routes: trashRoutes
            })
            assert.equal((await run(unlocked, number)).status, 200, String(number))
            assert.equal(
                tables.trash.some(row => {
                    return row.id === uid(number)
                }),
                false
            )
        }
    })
}

test('trash rows left behind by a deleted hidden folder stay hidden', async t => {
    for (const run of [trashActions.delete, trashActions['bulk delete']]) {
        const { locked, unlocked, tables } = await startRoutes(t, {
            rows: {
                ...trashRows,
                trash: [
                    ...trashRows.trash,
                    {
                        id: uid(28),
                        item_type: 'folder',
                        item_id: uid(1028),
                        root_folder_id: uid(1028),
                        parent_folder_id: trashedChild,
                        name: 'Trashed before its parent'
                    }
                ]
            },
            routes: trashRoutes
        })
        assert.equal((await run(unlocked, 14)).status, 200)
        const { json } = await locked('get', '/api/trash')
        const names = json.items.map(item => {
            return item.name
        })
        assert.equal(names.includes('file-23'), false)
        assert.equal(names.includes('Trashed before its parent'), false)

        for (const row of tables.trash) {
            if ([uid(23), uid(28)].includes(row.id)) {
                assert.equal(row.hidden, true)
            }

            if ([uid(24), uid(25)].includes(row.id)) {
                assert.equal(row.hidden, false)
            }
        }
    }
})
