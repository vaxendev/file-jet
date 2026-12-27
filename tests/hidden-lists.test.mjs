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

const hiddenFile = uid(30)
const nestedNote = uid(31)
const openFile = uid(32)
const openRequest = uid(40)

function entry(number, values = {}) {
    return {
        id: uid(number),
        name: `entry-${number}`,
        created_at: new Date(number * 1000),
        ...values
    }
}

const activityRows = {
    ...folderRows,
    files: [
        {
            id: hiddenFile,
            name: 'secret.txt',
            original_name: 'secret.txt',
            storage_key: `${ownerId}/secret`,
            hidden: true
        },
        {
            id: openFile,
            name: 'open.txt',
            original_name: 'open.txt',
            storage_key: `${ownerId}/open`
        },
        {
            id: uid(33),
            name: 'restored.txt',
            original_name: 'restored.txt',
            storage_key: `${ownerId}/restored`,
            hidden: true,
            size: 7n
        }
    ],
    notes: [
        {
            id: nestedNote,
            title: 'Nested',
            folder_id: childFolder
        }
    ],
    trash: [
        ...folderRows.trash,
        trashedFile(34, {
            folder_id: trashedChild,
            original_name: 'plan (2).txt',
            size: 5n
        })
    ],
    file_requests: [
        {
            id: openRequest
        }
    ],
    request_uploads: [
        {
            request_id: openRequest,
            file_id: hiddenFile,
            name: 'secret.txt',
            status: 'approved'
        },
        {
            request_id: openRequest,
            name: 'plan (2).txt',
            size: 5n,
            status: 'approved'
        },
        {
            request_id: openRequest,
            name: 'restored.txt',
            size: 7n,
            status: 'approved'
        },
        {
            request_id: openRequest,
            name: 'waiting.txt'
        }
    ],
    activity_entries: [
        entry(100, {
            item_id: hiddenFile
        }),
        entry(101, {
            item_id: hiddenFolder,
            item_type: 'folder'
        }),
        entry(102, {
            item_id: nestedNote,
            item_type: 'note'
        }),
        entry(103, {
            item_id: uid(1034)
        }),
        entry(104, {
            item_id: trashedChild,
            item_type: 'folder'
        }),
        entry(105, {
            item_id: uid(98),
            request_key: 'hidden:upload:a:0'
        }),
        entry(106, {
            item_id: openRequest,
            item_type: 'inbox',
            name: 'secret.txt'
        }),
        entry(107, {
            item_id: openRequest,
            item_type: 'inbox',
            name: 'plan.txt'
        }),
        entry(108, {
            item_id: openRequest,
            item_type: 'inbox',
            name: 'plan (2).txt'
        }),
        entry(109, {
            item_id: openRequest,
            item_type: 'inbox',
            name: 'restored.txt'
        }),
        entry(110, {
            item_type: 'batch',
            name: 'nobody knows'
        }),
        entry(111, {
            item_id: openFile,
            request_key: 'upload:b:0',
            action: 'moved',
            location: 'Secret'
        }),
        entry(112, {
            item_id: openRequest,
            item_type: 'inbox',
            name: 'waiting.txt'
        }),
        entry(113, {
            item_id: openFile,
            action: 'moved',
            location: 'Visible'
        }),
        entry(114, {
            item_type: 'inbox',
            action: 'created',
            name: 'secret.txt'
        })
    ]
}
const activityRoutes = ['activity/index.get.ts', ...trashRoutes]
const entryNumbers = answer => {
    return answer.json.items.map(item => {
        return Number(item.id.slice(-3))
    })
}

test('activity leaves entries of hidden items out until the unlock', async t => {
    const { locked, unlocked, calls } = await startRoutes(t, {
        rows: activityRows,
        routes: activityRoutes
    })
    const answer = await locked('get', '/api/activity')
    assert.deepEqual(entryNumbers(answer), [114, 113, 112, 111, 110])
    assert.equal(answer.json.hiddenOmitted, true)
    assert.equal(answer.json.nextCursor, null)
    const locations = answer.json.items.map(item => {
        return item.location
    })
    assert.deepEqual(locations, [null, 'Visible', null, null, null])
    assert.ok(calls.length <= 9, calls.join())

    calls.length = 0
    const all = await unlocked('get', '/api/activity')
    assert.equal(all.json.items.length, activityRows.activity_entries.length)
    assert.equal(all.json.items[3].location, 'Secret')
    assert.equal(all.json.hiddenOmitted, false)
    assert.deepEqual(calls.sort(), ['activity_entries.findMany', 'users.findUnique'])
})

test('activity keeps full pages, the cursor and the search together with the filter', async t => {
    const { locked } = await startRoutes(t, {
        rows: {
            ...folderRows,
            activity_entries: Array.from(
                {
                    length: 180
                },
                (value, index) => {
                    return entry(100 + index, {
                        item_id: index % 3 ? null : hiddenFolder,
                        name: index % 2 ? 'odd' : 'even'
                    })
                }
            )
        },
        routes: activityRoutes
    })
    const first = await locked('get', '/api/activity')
    assert.equal(first.json.items.length, 50)
    const second = await locked('get', `/api/activity?cursor=${first.json.nextCursor}`)
    assert.equal(second.json.items.length, 50)
    const third = await locked('get', `/api/activity?cursor=${second.json.nextCursor}`)
    assert.equal(third.json.items.length, 20)
    assert.equal(third.json.nextCursor, null)
    const numbers = [first, second, third].flatMap(entryNumbers)
    assert.equal(new Set(numbers).size, 120)
    assert.ok(
        numbers.every(number => {
            return (number - 100) % 3 !== 0
        })
    )

    const found = await locked('get', '/api/activity?q=ODD')
    const foundNext = await locked('get', `/api/activity?q=ODD&cursor=${found.json.nextCursor}`)
    assert.equal(found.json.items.length, 50)
    assert.equal(foundNext.json.items.length, 10)
})

test('activity does not tell whether a filter matches something hidden', async t => {
    const { locked } = await startRoutes(t, {
        rows: activityRows,
        routes: activityRoutes
    })

    for (const query of ['q=secret', 'q=nothing', `itemId=${hiddenFile}`, `itemId=${uid(97)}`]) {
        const { json } = await locked('get', `/api/activity?${query}`)
        assert.equal(json.hiddenOmitted, true, query)
    }
})

test('activity of an account without hidden items is complete', async t => {
    const { locked } = await startRoutes(t, {
        rows: {
            activity_entries: [
                entry(100),
                entry(101, {
                    item_id: openFile,
                    request_key: 'upload:a:0'
                })
            ]
        },
        routes: activityRoutes
    })
    const answer = await locked('get', '/api/activity')
    assert.deepEqual(entryNumbers(answer), [101, 100])
    assert.equal(answer.json.hiddenOmitted, false)
})

for (const name of ['delete', 'bulk delete']) {
    test(`trash ${name}: the history of deleted hidden items stays hidden`, async t => {
        const uploadKey = `upload:${uid(1)}:${new Date(0).toISOString()}:1999`
        const { locked, unlocked, tables } = await startRoutes(t, {
            withActivity: true,
            rows: {
                ...trashRows,
                activity_entries: [
                    entry(100, {
                        item_id: uid(1021),
                        request_key: uploadKey
                    }),
                    entry(101, {
                        item_id: uid(1021)
                    }),
                    entry(102, {
                        item_id: uid(1020),
                        request_key: 'upload:a:0'
                    }),
                    entry(103, {
                        item_id: uid(1026)
                    }),
                    entry(104, {
                        user_id: uid(99),
                        item_id: uid(1021)
                    })
                ]
            },
            routes: activityRoutes
        })
        const run = trashActions[name]
        assertLocked(await run(locked, 21))
        assert.equal(tables.activity_entries.length, 5)
        assert.equal(tables.activity_entries[0].request_key, uploadKey)

        assert.equal((await run(unlocked, 21)).status, 200)
        // The visible folder that holds a hidden file stays in the history itself.
        assert.equal((await trashActions.delete(unlocked, 25)).status, 200)

        const [upload, renamed, visible, mixed, foreign, ...deleted] = tables.activity_entries
        assert.equal(upload.request_key, `hidden:${uploadKey}`)
        assert.equal(renamed.request_key, `hidden:${renamed.id}`)
        assert.equal(visible.request_key, 'upload:a:0')
        assert.equal(mixed.request_key, `hidden:${mixed.id}`)
        assert.equal(foreign.request_key, null)

        const keys = tables.activity_entries.flatMap(row => {
            return row.request_key ?? []
        })
        assert.equal(new Set(keys).size, keys.length)
        assert.ok(
            keys.every(key => {
                return key.length <= 180
            })
        )
        const deletedNames = deleted
            .filter(row => {
                return row.action === 'deleted' && !row.request_key
            })
            .map(row => {
                return row.name
            })
        assert.deepEqual(
            deletedNames,
            name === 'delete' ? ['Mixed'] : ['file-20', 'Mixed']
        )

        const { json } = await locked('get', '/api/activity')
        const names = json.items.map(item => {
            return item.name
        })
        assert.equal(names.includes('file-21'), false)
        assert.equal(names.includes('entry-100'), false)
        assert.equal(names.includes('entry-101'), false)
        assert.equal(names.includes('entry-102'), true)
        assert.equal(json.hiddenOmitted, true)
    })
}
