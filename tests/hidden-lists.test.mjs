import assert from 'node:assert/strict'
import { test } from 'node:test'
import { memoryPrisma, ownerId } from './helpers/memory-prisma.mjs'
import { startRoutes } from './helpers/route-server.mjs'
import { loadSource } from './helpers/source-module.mjs'

function uid(number) {
    return `abcdef00-0000-4000-8000-${String(number).padStart(12, '0')}`
}

function assertLocked(answer, name = 'locked') {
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
        }),
        entry(115, {
            item_type: 'inbox',
            action: 'uploaded',
            name: 'secret.txt'
        }),
        entry(116, {
            item_type: 'inbox',
            action: 'uploaded',
            name: 'plan.txt'
        }),
        entry(117, {
            item_type: 'inbox',
            action: 'uploaded',
            name: 'waiting.txt'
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
    assert.deepEqual(entryNumbers(answer), [117, 114, 113, 112, 111, 110])
    assert.equal(answer.json.hiddenOmitted, true)
    assert.equal(answer.json.nextCursor, null)
    const locations = answer.json.items.map(item => {
        return item.location
    })
    assert.deepEqual(locations, [null, null, 'Visible', null, null, null])
    assert.ok(calls.length <= 9, calls.join())

    calls.length = 0
    const all = await unlocked('get', '/api/activity')
    assert.equal(all.json.items.length, activityRows.activity_entries.length)
    assert.equal(all.json.items[6].location, 'Secret')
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

const quarantineRoutes = [
    'quarantine/index.get.ts',
    'quarantine/[id]/index.delete.ts',
    'quarantine/[id]/scan.post.ts'
]
const scannedKeys = []
const quarantineStubs = {
    'server/utils/fileSecurity.ts': {
        async scanStoredFile(userId, key) {
            scannedKeys.push(key)

            return {
                status: 'infected'
            }
        }
    },
    'server/utils/resumableUpload.ts': {}
}
const recordId = key => {
    return Buffer.from(key).toString('base64url')
}

test('quarantine leaves hidden records out and keeps full pages', async t => {
    const keys = Array.from(
        {
            length: 160
        },
        (value, index) => {
            return `${ownerId}/${String(index).padStart(3, '0')}`
        }
    )
    const isHidden = index => {
        return index % 4 === 0
    }
    const { locked, unlocked, calls } = await startRoutes(t, {
        rows: {
            ...folderRows,
            files: keys.map((storage_key, index) => {
                return {
                    id: uid(200 + index),
                    name: `file-${index}`,
                    original_name: `file-${index}`,
                    folder_id: isHidden(index) ? childFolder : null,
                    storage_key
                }
            }),
            file_scans: keys.map(storage_key => {
                return {
                    storage_key
                }
            })
        },
        routes: quarantineRoutes,
        stubs: quarantineStubs
    })
    const pages = []
    let cursor = ''

    do {
        const { json } = await locked('get', `/api/quarantine?cursor=${cursor}`)
        assert.equal(json.hiddenOmitted, true)
        pages.push(json.items)
        cursor = json.nextCursor
    } while (cursor)

    assert.deepEqual(
        pages.map(page => {
            return page.length
        }),
        [50, 50, 20]
    )
    assert.ok(
        pages.flat().every(item => {
            return !isHidden(Number(item.name.split('-')[1]))
        })
    )
    const clean = await locked('get', '/api/quarantine?status=error')
    assert.equal(clean.json.hiddenOmitted, false)

    calls.length = 0
    const all = await unlocked('get', '/api/quarantine')
    assert.equal(all.json.items[0].name, 'file-0')
    assert.equal(all.json.items.length, 50)
    assert.equal(all.json.hiddenOmitted, false)
    assert.equal(calls.length, 7, calls.join())
})

const quarantineRows = {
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
        }
    ],
    trash: [
        ...folderRows.trash,
        trashedFile(23, {
            folder_id: trashedChild
        })
    ],
    file_versions: [
        {
            file_id: hiddenFile,
            name: 'old secret.txt',
            storage_key: `${ownerId}/old-secret`
        },
        {
            file_id: uid(1023),
            name: 'old trash.txt',
            storage_key: `${ownerId}/old-trash`
        }
    ],
    file_scans: ['secret', 'old-secret', 'file-23', 'old-trash', 'open'].map(name => {
        return {
            storage_key: `${ownerId}/${name}`
        }
    })
}

test('quarantine covers saved versions and the trash, also for actions on a record', async t => {
    const { locked, unlocked } = await startRoutes(t, {
        rows: quarantineRows,
        routes: quarantineRoutes,
        stubs: quarantineStubs
    })
    const names = ({ json }) => {
        return json.items.map(item => {
            return item.name
        })
    }
    assert.deepEqual(names(await locked('get', '/api/quarantine')), ['open.txt'])
    assert.equal(names(await unlocked('get', '/api/quarantine')).length, 5)

    scannedKeys.length = 0

    for (const name of ['secret', 'old-secret', 'file-23', 'old-trash']) {
        const path = `/api/quarantine/${recordId(`${ownerId}/${name}`)}`
        assertLocked(await locked('post', `${path}/scan`), name)
        assertLocked(await locked('delete', path), name)
    }

    assert.deepEqual(scannedKeys, [])
    const openPath = `/api/quarantine/${recordId(`${ownerId}/open`)}`
    const secretPath = `/api/quarantine/${recordId(`${ownerId}/secret`)}`
    const unknownPath = `/api/quarantine/${recordId(`${ownerId}/unknown`)}`
    assert.equal((await locked('post', `${openPath}/scan`)).status, 200)
    assert.equal((await locked('delete', openPath)).status, 404)
    assert.equal((await locked('post', `${unknownPath}/scan`)).status, 404)
    assert.equal((await unlocked('post', `${secretPath}/scan`)).status, 200)
})

const inboxRoutes = [
    'inbox/index.get.ts',
    'inbox/index.post.ts',
    'inbox/[id].get.ts',
    'inbox/[id].patch.ts',
    'inbox/[id]/uploads/[uploadId]/approve.post.ts',
    'inbox/[id]/uploads/bulk-approve.post.ts',
    'requests/[token]/index.get.ts'
]
const secretRequest = uid(41)
const publicToken = uid(42)
const pendingUploads = [uid(50), uid(51)]
const inboxStubs = {
    'server/utils/fileSecurity.ts': {
        async scanInboxFiles() {},
        async assertCachedClean() {
            return 'package.json'
        }
    }
}
const inboxRows = {
    ...activityRows,
    file_requests: [
        {
            id: openRequest,
            folder_id: visibleFolder,
            token: uid(43)
        },
        {
            id: secretRequest,
            folder_id: childFolder,
            token: publicToken
        }
    ],
    request_uploads: [
        ...activityRows.request_uploads,
        {
            request_id: openRequest,
            file_id: openFile,
            name: 'open.txt',
            status: 'approved'
        },
        {
            request_id: openRequest,
            name: 'secret.txt',
            size: 99n,
            status: 'approved'
        }
    ]
}

function inboxSettings(folderId) {
    return {
        title: 'Papers',
        description: '',
        folderId,
        expiresAt: null,
        maxFileSize: 1000,
        maxFiles: 10
    }
}

test('an inbox leaves approved hidden files out and names no hidden destination', async t => {
    const { locked, unlocked } = await startRoutes(t, {
        rows: inboxRows,
        routes: inboxRoutes,
        stubs: inboxStubs
    })
    const names = ({ json }) => {
        return json.uploads
            .map(upload => {
                return `${upload.name}:${upload.size}`
            })
            .sort()
    }
    const open = await locked('get', `/api/inbox/${openRequest}`)
    assert.deepEqual(names(open), ['open.txt:1', 'secret.txt:99', 'waiting.txt:1'])
    assert.equal(open.json.hiddenOmitted, true)
    assert.equal(open.json.request.folderName, 'Visible')
    assert.equal(open.json.request.folderHidden, false)
    assert.equal(open.json.request.pendingCount, 1)

    const secret = await locked('get', `/api/inbox/${secretRequest}`)
    assert.equal(secret.json.request.folderId, childFolder)
    assert.equal(secret.json.request.folderName, null)
    assert.equal(secret.json.request.folderHidden, true)
    assert.equal(secret.json.hiddenOmitted, true)

    const list = await locked('get', '/api/inbox')
    assert.equal(list.json.hiddenOmitted, true)
    const folders = ({ json }) => {
        return Object.fromEntries(
            json.requests.map(request => {
                return [request.id, [request.folderId, request.folderName, request.folderHidden]]
            })
        )
    }
    assert.deepEqual(folders(list), {
        [openRequest]: [visibleFolder, 'Visible', false],
        [secretRequest]: [childFolder, null, true]
    })

    const allOpen = await unlocked('get', `/api/inbox/${openRequest}`)
    assert.equal(allOpen.json.uploads.length, 6)
    assert.equal(allOpen.json.hiddenOmitted, false)
    const allSecret = await unlocked('get', `/api/inbox/${secretRequest}`)
    assert.equal(allSecret.json.request.folderName, 'Child')
    assert.equal(allSecret.json.request.folderHidden, false)
    const allList = await unlocked('get', '/api/inbox')
    assert.equal(allList.json.hiddenOmitted, false)
    assert.deepEqual(folders(allList)[secretRequest], [childFolder, 'Child', false])
})

test('an inbox list without a hidden destination asks nothing about the lock', async t => {
    const { locked, calls } = await startRoutes(t, {
        rows: {
            file_requests: [
                {
                    id: openRequest,
                    token: uid(43)
                }
            ]
        },
        routes: inboxRoutes,
        stubs: inboxStubs
    })
    const { json } = await locked('get', '/api/inbox')
    assert.equal(json.hiddenOmitted, false)
    assert.equal(json.requests[0].folderName, 'Files (root)')
    assert.deepEqual(calls.sort(), ['file_requests.findMany', 'folders.findMany'])
})

test('a hidden destination of an inbox needs the unlock when it is chosen', async t => {
    const { locked, unlocked, writes, tables } = await startRoutes(t, {
        rows: inboxRows,
        routes: inboxRoutes,
        stubs: inboxStubs
    })
    const openPath = `/api/inbox/${openRequest}`
    const secretPath = `/api/inbox/${secretRequest}`

    for (const folderId of [hiddenFolder, childFolder]) {
        assertLocked(await locked('post', '/api/inbox', inboxSettings(folderId)))
        assertLocked(await locked('patch', openPath, inboxSettings(folderId)))
    }

    assertLocked(await locked('patch', secretPath, inboxSettings(hiddenFolder)))
    assert.deepEqual(writes, [])

    for (const folderId of [uid(96), trashedHidden]) {
        assert.equal((await locked('post', '/api/inbox', inboxSettings(folderId))).status, 404)
        assert.equal((await locked('patch', openPath, inboxSettings(folderId))).status, 404)
    }

    assert.equal((await locked('patch', secretPath, inboxSettings(childFolder))).status, 200)
    assert.equal(
        (
            await locked('patch', secretPath, {
                isOpen: false
            })
        ).status,
        200
    )
    assert.equal(
        tables.file_requests.find(row => {
            return row.id === secretRequest
        }).folder_id,
        childFolder
    )
    assert.equal((await locked('post', '/api/inbox', inboxSettings(null))).status, 201)
    assert.equal((await unlocked('post', '/api/inbox', inboxSettings(hiddenFolder))).status, 201)
    assert.equal((await unlocked('patch', openPath, inboxSettings(hiddenFolder))).status, 200)
})

test('approving into a hidden folder needs the unlock', async t => {
    const { statSync } = await import('node:fs')
    const size = BigInt(statSync('package.json').size)
    const { locked, unlocked, writes } = await startRoutes(t, {
        rows: {
            ...inboxRows,
            request_uploads: pendingUploads.map((id, index) => {
                return {
                    id,
                    request_id: openRequest,
                    name: `sent-${index}.txt`,
                    storage_key: `${ownerId}/sent-${index}`,
                    size
                }
            })
        },
        routes: inboxRoutes,
        stubs: inboxStubs
    })
    const single = `/api/inbox/${openRequest}/uploads/${pendingUploads[0]}/approve`
    const bulk = `/api/inbox/${openRequest}/uploads/bulk-approve`

    for (const folderId of [hiddenFolder, childFolder]) {
        assertLocked(
            await locked('post', single, {
                folderId
            })
        )
        assertLocked(
            await locked('post', bulk, {
                folderId,
                uploadIds: pendingUploads
            })
        )
    }

    assert.deepEqual(writes, [])
    const unknown = await locked('post', single, {
        folderId: uid(96)
    })
    assert.equal(unknown.status, 404)
    const approved = await unlocked('post', single, {
        folderId: hiddenFolder
    })
    assert.equal(approved.status, 200)
    const visible = await locked('post', bulk, {
        folderId: visibleFolder,
        uploadIds: [pendingUploads[1]]
    })
    assert.equal(visible.status, 200)
})

test('a public request page answers the same for a hidden destination', async t => {
    const { locked, calls } = await startRoutes(t, {
        rows: inboxRows,
        routes: inboxRoutes,
        stubs: inboxStubs
    })
    const [open, secret] = await Promise.all(
        [uid(43), publicToken].map(token => {
            return locked('get', `/api/requests/${token}`)
        })
    )
    assert.equal(secret.status, 200)
    assert.deepEqual(secret.json, open.json)
    assert.deepEqual(calls, ['file_requests.findUnique', 'file_requests.findUnique'])
})

const parentFolder = uid(60)
const folderRoutes = ['folders/[folderId].delete.ts', 'folders/bulk-delete.post.ts']
const folderDeletes = {
    single: send => {
        return send('delete', `/api/folders/${parentFolder}`)
    },
    bulk: send => {
        return send('post', '/api/folders/bulk-delete', {
            ids: [visibleFolder, parentFolder]
        })
    }
}
const deepFolder = {
    id: uid(61),
    name: 'Deep',
    parent_folder_id: parentFolder
}
const parentRow = {
    id: parentFolder,
    name: 'Parent'
}
const hiddenContents = {
    folder: {
        folders: [
            ...folderRows.folders,
            parentRow,
            {
                ...deepFolder,
                hidden: true
            }
        ]
    },
    file: {
        folders: [...folderRows.folders, parentRow, deepFolder],
        files: [
            {
                id: hiddenFile,
                name: 'secret.txt',
                original_name: 'secret.txt',
                storage_key: `${ownerId}/secret`,
                folder_id: deepFolder.id,
                hidden: true
            }
        ]
    },
    note: {
        folders: [...folderRows.folders, parentRow, deepFolder],
        notes: [
            {
                id: nestedNote,
                title: 'Secret',
                folder_id: deepFolder.id,
                hidden: true
            }
        ]
    }
}

for (const [name, run] of Object.entries(folderDeletes)) {
    test(`${name} folder deletion: hidden content needs the unlock`, async t => {
        for (const [type, rows] of Object.entries(hiddenContents)) {
            const { locked, unlocked, writes, tables } = await startRoutes(t, {
                rows,
                routes: folderRoutes
            })
            assertLocked(await run(locked), type)
            assert.deepEqual(writes, [])
            assert.equal((await run(unlocked)).status, 200, type)
            assert.ok(
                tables.trash.some(row => {
                    return row.hidden
                })
            )
        }
    })

    test(`${name} folder deletion: visible content is deleted as before`, async t => {
        const { locked } = await startRoutes(t, {
            rows: {
                folders: hiddenContents.file.folders
            },
            routes: folderRoutes
        })
        assert.equal((await run(locked)).status, 200)
    })
}

test('removing share links in bulk needs the unlock for hidden items', async t => {
    const shares = [
        [uid(70), 'file', openFile],
        [uid(71), 'file', hiddenFile],
        [uid(72), 'note', nestedNote],
        [uid(73), 'folder', childFolder],
        [uid(74), 'folder', visibleFolder],
        [uid(75), 'file', uid(95)]
    ].map(([id, item_type, item_id]) => {
        return {
            id,
            item_type,
            item_id
        }
    })
    const { locked, unlocked, writes, calls } = await startRoutes(t, {
        rows: {
            ...activityRows,
            shared_items: shares
        },
        routes: ['shared/bulk-delete.post.ts']
    })
    const remove = (send, ids) => {
        return send('post', '/api/shared/bulk-delete', {
            shareIds: ids
        })
    }

    for (const id of [uid(71), uid(72), uid(73)]) {
        assertLocked(await remove(locked, [uid(70), id]), id)
    }

    assert.deepEqual(writes, [])
    assert.equal((await remove(locked, [uid(70), uid(94)])).status, 404)
    calls.length = 0
    const open = await remove(locked, [uid(70), uid(74), uid(75)])
    assert.deepEqual(open.json.deletedIds.sort(), [uid(70), uid(74), uid(75)])
    assert.ok(calls.length <= 7, calls.join())
    calls.length = 0
    assert.equal((await remove(unlocked, [uid(71), uid(72), uid(73)])).json.deletedCount, 3)
    assert.deepEqual(calls, [
        'shared_items.findMany',
        'users.findUnique',
        'shared_items.deleteMany'
    ])
})

const uploadPaths = {
    'a hidden folder': ['Open/a.txt', 'Secret/b.txt'],
    'a folder below a hidden folder': ['Other/a.txt', 'Visible/Inside/b.txt']
}
const mergeRows = {
    folders: [
        ...folderRows.folders,
        {
            id: uid(62),
            name: 'Inside',
            parent_folder_id: visibleFolder,
            hidden: true
        }
    ]
}

test('uploading a folder over a hidden folder needs the unlock', async t => {
    const savedParts = []
    const { locked, unlocked, writes } = await startRoutes(t, {
        rows: mergeRows,
        routes: ['folders/index.post.ts'],
        stubs: {
            'server/utils/fileSecurity.ts': {
                async scanUploadParts() {
                    return new Map()
                }
            },
            'server/utils/files.ts': {
                getFileParts(parts) {
                    return parts.filter(part => {
                        return part.filename
                    })
                },
                getTotalUploadSize() {
                    return 1n
                },
                async saveFileToStorage() {
                    savedParts.push('part')

                    return {
                        storageKey: `unit-test/${savedParts.length}`
                    }
                }
            }
        }
    })
    const upload = (send, paths) => {
        const form = new FormData()

        for (const path of paths) {
            form.append('files', new Blob(['a']), path.split('/').at(-1))
            form.append('paths', path)
        }

        const request = new Request('http://localhost', {
            method: 'post',
            body: form
        })

        return request.arrayBuffer().then(body => {
            return send('post', '/api/folders', Buffer.from(body).toString('latin1'), {
                'content-type': request.headers.get('content-type')
            })
        })
    }

    for (const [name, paths] of Object.entries(uploadPaths)) {
        assertLocked(await upload(locked, paths), name)
        assert.deepEqual(writes, [], name)
        assert.deepEqual(savedParts, [], name)
    }

    const visible = await upload(locked, ['Visible/a.txt', 'New/Secret/b.txt'])
    assert.equal(visible.status, 201)
    assert.equal(visible.json.foldersCreated, 2)
    const merged = await upload(unlocked, uploadPaths['a hidden folder'])
    assert.equal(merged.status, 201)
    assert.equal(merged.json.foldersCreated, 1)
})

async function startFolderUploads(t, rows, uploads) {
    const { createHash } = await import('node:crypto')
    const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const folder = mkdtempSync(join(tmpdir(), 'filejet-upload-'))
    t.after(() => {
        rmSync(folder, {
            recursive: true
        })
    })
    const storagePath = key => {
        return join(folder, key)
    }
    const key = `${uid(80)}${uid(81)}`
    const sessions = uploads.map((paths, index) => {
        return uid(82 + index)
    })
    const context = await startRoutes(t, {
        withActivity: true,
        rows: {
            ...rows,
            upload_sessions: uploads.map((paths, index) => {
                return {
                    id: sessions[index],
                    access_hash: createHash('sha256').update(key).digest('hex'),
                    manifest: {
                        kind: 'folders',
                        folderId: null,
                        files: paths.map(path => {
                            return {
                                path,
                                name: path.split('/').at(-1),
                                type: 'text/plain',
                                size: 1,
                                hashes: []
                            }
                        })
                    },
                    offsets: paths.map(() => {
                        return 1
                    }),
                    total_size: BigInt(paths.length),
                    created_at: new Date(0),
                    expires_at: new Date(Date.now() + 60000)
                }
            })
        },
        routes: ['uploads/[id]/complete.post.ts'],
        stubs: {
            'server/utils/files.ts': {
                storagePath
            },
            'server/utils/clamav.ts': {},
            'server/utils/fileSecurity.ts': {
                async scanStoredFile() {},
                requireCleanScan() {}
            }
        }
    })

    for (const [index, paths] of uploads.entries()) {
        const parts = storagePath(`.uploads/${sessions[index]}`)
        mkdirSync(parts, {
            recursive: true
        })

        for (const part of paths.keys()) {
            writeFileSync(join(parts, String(part)), 'a')
        }
    }

    return {
        ...context,
        sessions,
        complete(send, id) {
            return send('post', `/api/uploads/${id}/complete`, undefined, {
                'upload-key': key
            })
        }
    }
}

test('a refused folder upload can be completed after the unlock', async t => {
    // The resumable route matches names without regard to case.
    const uploads = Object.values(uploadPaths).map(paths => {
        return paths.map(path => {
            return path.toLowerCase()
        })
    })
    const { locked, unlocked, writes, tables, sessions, complete } = await startFolderUploads(
        t,
        mergeRows,
        uploads
    )

    for (const id of sessions) {
        const session = () => {
            return tables.upload_sessions.find(row => {
                return row.id === id
            })
        }
        writes.length = 0
        assertLocked(await complete(locked, id), id)
        assertLocked(await complete(locked, id), id)
        assert.deepEqual(writes, [])
        assert.equal(session().result, null)

        const done = await complete(unlocked, id)
        assert.equal(done.status, 200)
        assert.equal(done.json.filesUploaded, 2)
        assert.deepEqual(session().result, done.json)
        const entryCount = tables.activity_entries.length

        assert.deepEqual((await complete(locked, id)).json, done.json)
        assert.equal(tables.activity_entries.length, entryCount)
    }

    assert.equal(tables.files.length, 4)
    assert.equal(tables.activity_entries.length, 4)
})

test('a folder upload merges only into folders with the same characters', async t => {
    const { locked, tables, sessions, complete } = await startFolderUploads(
        t,
        {
            folders: [
                {
                    id: uid(1),
                    name: 'a-b'
                },
                {
                    id: uid(2),
                    name: 'Parent'
                },
                {
                    id: uid(3),
                    name: 'c-d',
                    parent_folder_id: uid(2)
                },
                {
                    id: uid(4),
                    name: '100 percent'
                },
                {
                    id: uid(5),
                    name: 'x_y'
                }
            ]
        },
        [['a_b/1.txt', 'Parent/c_d/2.txt', '100%/3.txt', 'X_Y/4.txt'], ['A_B/5.txt']]
    )
    const first = await complete(locked, sessions[0])
    assert.equal(first.status, 200)
    assert.equal(first.json.foldersCreated, 3)
    const second = await complete(locked, sessions[1])
    assert.equal(second.status, 200)
    assert.equal(second.json.foldersCreated, 0)

    const places = tables.files.map(file => {
        const parent = tables.folders.find(row => {
            return row.id === file.folder_id
        })

        return [file.name, parent.name, parent.parent_folder_id]
    })
    assert.deepEqual(places, [
        ['1.txt', 'a_b', null],
        ['2.txt', 'c_d', uid(2)],
        ['3.txt', '100%', null],
        ['4.txt', 'x_y', null],
        ['5.txt', 'a_b', null]
    ])
})

test('only a hidden folder with the same characters asks a folder upload for the unlock', async t => {
    for (const [name, isLocked] of [
        ['a-b', false],
        ['a_b', true]
    ]) {
        const { locked, sessions, complete } = await startFolderUploads(
            t,
            {
                folders: [
                    {
                        id: hiddenFolder,
                        name,
                        hidden: true
                    }
                ]
            },
            [['A_B/1.txt']]
        )
        const answer = await complete(locked, sessions[0])

        if (isLocked) {
            assertLocked(answer, name)
        } else {
            assert.equal(answer.status, 200, name)
            assert.equal(answer.json.foldersCreated, 1, name)
        }
    }
})

test('the history of a received file is left out once the approved file is hidden', async t => {
    const { createHash } = await import('node:crypto')
    const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const folder = mkdtempSync(join(tmpdir(), 'filejet-inbox-'))
    t.after(() => {
        rmSync(folder, {
            recursive: true
        })
    })
    const storagePath = key => {
        return join(folder, key)
    }
    const id = uid(90)
    const key = `${uid(80)}${uid(81)}`
    const { locked, unlocked, tables } = await startRoutes(t, {
        withActivity: true,
        rows: {
            file_requests: [
                {
                    id: openRequest,
                    token: publicToken
                }
            ],
            upload_sessions: [
                {
                    id,
                    request_id: openRequest,
                    access_hash: createHash('sha256').update(key).digest('hex'),
                    manifest: {
                        kind: 'inbox',
                        folderId: null,
                        requestToken: publicToken,
                        senderName: 'Sender',
                        senderNote: '',
                        files: [
                            {
                                path: 'salary.pdf',
                                name: 'salary.pdf',
                                type: 'application/pdf',
                                size: 1,
                                hashes: []
                            }
                        ]
                    },
                    offsets: [1],
                    total_size: 1n,
                    created_at: new Date(0),
                    expires_at: new Date(Date.now() + 60000)
                }
            ]
        },
        routes: [
            'uploads/[id]/complete.post.ts',
            'inbox/[id]/uploads/[uploadId]/approve.post.ts',
            'activity/index.get.ts'
        ],
        stubs: {
            'server/utils/files.ts': {
                storagePath
            },
            'server/utils/clamav.ts': {},
            'server/utils/fileSecurity.ts': {
                async scanStoredFile() {},
                requireCleanScan() {},
                async scanInboxFiles() {},
                async assertCachedClean(userId, storageKey) {
                    return storagePath(storageKey)
                }
            }
        }
    })
    mkdirSync(storagePath(`.uploads/${id}`), {
        recursive: true
    })
    writeFileSync(storagePath(`.uploads/${id}/0`), 'a')
    const received = await locked('post', `/api/uploads/${id}/complete`, undefined, {
        'upload-key': key
    })
    assert.equal(received.status, 200)
    const [upload] = tables.request_uploads
    const approved = await locked(
        'post',
        `/api/inbox/${openRequest}/uploads/${upload.id}/approve`,
        {
            folderId: null
        }
    )
    assert.equal(approved.status, 200)
    const actions = answer => {
        return answer.json.items
            .map(item => {
                return `${item.action} ${item.name} ${item.itemId}`
            })
            .sort()
    }
    const all = [`approved salary.pdf ${openRequest}`, `uploaded salary.pdf ${openRequest}`]
    assert.deepEqual(actions(await locked('get', '/api/activity')), all)

    tables.files[0].hidden = true
    const answer = await locked('get', '/api/activity')
    assert.deepEqual(actions(answer), [])
    assert.equal(answer.json.hiddenOmitted, true)
    assert.deepEqual(actions(await unlocked('get', '/api/activity')), all)
})

test('deleting trash that points to no other folder does not read the folders', async t => {
    for (const name of ['delete', 'bulk delete']) {
        const { locked, unlocked, calls } = await startRoutes(t, {
            rows: trashRows,
            routes: trashRoutes
        })
        assert.equal((await trashActions[name](unlocked, 25)).status, 200)
        assert.equal(calls.includes('folders.findMany'), false, name)
        calls.length = 0
        const last = await locked('delete', `/api/trash/${uid(24)}`)
        assert.equal(last.status, 200)
        assert.equal(calls.includes('folders.findMany'), true, name)
    }
})

test('a bulk deletion in the trash is repeated after a transaction conflict', async t => {
    for (const [conflicts, status] of [
        [2, 200],
        [3, 409]
    ]) {
        const { locked, prisma, tables } = await startRoutes(t, {
            rows: {
                trash: [trashedFile(20)]
            },
            routes: trashRoutes
        })
        const { $transaction } = prisma
        let attempts = 0
        prisma.$transaction = async work => {
            attempts++

            if (attempts <= conflicts) {
                throw Object.assign(new Error('conflict'), {
                    code: 'P2034'
                })
            }

            return $transaction(work)
        }
        const answer = await locked('post', '/api/trash/bulk-delete', {
            itemIds: [uid(20)]
        })
        assert.equal(answer.status, status)
        assert.equal(attempts, 3)
        assert.equal(tables.trash.length, status === 200 ? 0 : 1)
    }
})

test('the inbox list and an inbox agree on a hidden destination in the trash', async t => {
    const { locked, unlocked } = await startRoutes(t, {
        rows: {
            ...folderRows,
            file_requests: [
                {
                    id: openRequest,
                    folder_id: uid(96),
                    token: uid(43)
                },
                {
                    id: secretRequest,
                    folder_id: trashedChild,
                    token: publicToken
                }
            ]
        },
        routes: inboxRoutes,
        stubs: inboxStubs
    })
    const expected = {
        [openRequest]: ['Unavailable folder', false],
        [secretRequest]: [null, true]
    }
    const list = await locked('get', '/api/inbox')
    assert.equal(list.json.hiddenOmitted, true)

    for (const request of list.json.requests) {
        const detail = await locked('get', `/api/inbox/${request.id}`)
        assert.deepEqual(detail.json.request, request)
        assert.deepEqual([request.folderName, request.folderHidden], expected[request.id])
    }

    const all = await unlocked('get', '/api/inbox')
    assert.equal(all.json.hiddenOmitted, false)

    for (const request of all.json.requests) {
        assert.equal(request.folderHidden, false)
    }
})

for (const name of ['delete', 'bulk delete']) {
    test(`trash ${name}: the history of a received hidden file stays hidden`, async t => {
        const inboxEntry = (number, values) => {
            return entry(number, {
                item_id: openRequest,
                item_type: 'inbox',
                action: 'uploaded',
                name: 'plan.txt',
                ...values
            })
        }
        const { locked, unlocked, tables } = await startRoutes(t, {
            withActivity: true,
            rows: {
                file_requests: [
                    {
                        id: openRequest
                    }
                ],
                trash: [
                    trashedFile(20),
                    trashedFile(21, {
                        hidden: true,
                        original_name: 'plan (2).txt'
                    }),
                    trashedFile(24, {
                        original_name: 'open.txt'
                    })
                ],
                request_uploads: ['plan (2).txt', 'open.txt'].map(fileName => {
                    return {
                        request_id: openRequest,
                        name: fileName,
                        status: 'approved'
                    }
                }),
                activity_entries: [
                    inboxEntry(100),
                    inboxEntry(101, {
                        action: 'approved',
                        request_key: 'upload:a:0'
                    }),
                    inboxEntry(102, {
                        item_id: null
                    }),
                    inboxEntry(103, {
                        name: 'open.txt'
                    }),
                    inboxEntry(104, {
                        item_id: secretRequest
                    }),
                    inboxEntry(105, {
                        user_id: uid(99)
                    }),
                    inboxEntry(106, {
                        action: 'created',
                        item_id: null
                    })
                ]
            },
            routes: activityRoutes
        })
        const visible = [106, 104, 103]
        assert.deepEqual(entryNumbers(await locked('get', '/api/activity')), visible)
        assert.equal((await trashActions[name](unlocked, 21)).status, 200)
        assert.equal((await trashActions.delete(unlocked, 24)).status, 200)

        const answer = await locked('get', '/api/activity')
        const older = entryNumbers(answer).filter((number, index) => {
            return answer.json.items[index].action !== 'deleted'
        })
        assert.deepEqual(older, visible)
        assert.equal(answer.json.hiddenOmitted, true)
        const marked = tables.activity_entries
            .filter(row => {
                return row.request_key?.startsWith('hidden:') && row.action !== 'deleted'
            })
            .map(row => {
                return row.id
            })
        assert.deepEqual(marked, [uid(100), uid(101), uid(102)])
        assert.equal(tables.request_uploads[0].name, 'plan (2).txt')
    })
}

test('an old entry without an item id counts as left out', async t => {
    const { locked } = await startRoutes(t, {
        rows: {
            ...activityRows,
            activity_entries: [
                entry(115, {
                    item_type: 'inbox',
                    action: 'uploaded',
                    name: 'secret.txt'
                })
            ]
        },
        routes: activityRoutes
    })
    const { json } = await locked('get', '/api/activity')
    assert.deepEqual(json.items, [])
    assert.equal(json.hiddenOmitted, true)
})

test('quarantine leaves blocked uploads with a hidden target out until the unlock', async t => {
    const targets = {
        folder: {
            folderId: childFolder
        },
        'trashed folder': {
            folderId: trashedChild
        },
        replacement: {
            replaceFileId: hiddenFile
        },
        'folder in capitals': {
            folderId: hiddenFolder.toUpperCase()
        },
        'visible folder': {
            folderId: visibleFolder
        },
        root: {}
    }
    const names = Object.keys(targets)
    const visibleNames = ['visible folder', 'root']
    const discarded = []
    const { locked, unlocked } = await startRoutes(t, {
        rows: {
            ...folderRows,
            files: [quarantineRows.files[0]],
            upload_sessions: names.map((name, index) => {
                return {
                    id: uid(300 + index),
                    manifest: {
                        kind: 'files',
                        folderId: null,
                        ...targets[name],
                        files: [
                            {
                                name,
                                size: 1
                            }
                        ]
                    }
                }
            }),
            file_scans: names.map((name, index) => {
                return {
                    storage_key: `${ownerId}/${uid(300 + index)}-0`
                }
            })
        },
        routes: quarantineRoutes,
        stubs: {
            ...quarantineStubs,
            'server/utils/resumableUpload.ts': {
                async discardUpload(id) {
                    discarded.push(id)

                    return {
                        success: true
                    }
                }
            }
        }
    })
    const listed = ({ json }) => {
        return json.items.map(item => {
            return item.name
        })
    }
    const list = await locked('get', '/api/quarantine')
    assert.deepEqual(listed(list), visibleNames)
    assert.equal(list.json.hiddenOmitted, true)
    const all = await unlocked('get', '/api/quarantine')
    assert.deepEqual(listed(all), names)
    assert.equal(all.json.hiddenOmitted, false)

    for (const [index, name] of names.entries()) {
        const path = `/api/quarantine/${recordId(`${ownerId}/${uid(300 + index)}-0`)}`

        if (visibleNames.includes(name)) {
            assert.equal((await locked('delete', path)).status, 200, name)
        } else {
            assertLocked(await locked('delete', path), name)
            assertLocked(await locked('post', `${path}/scan`), name)
            assert.equal(discarded.length, 0)
        }
    }

    const hiddenPath = `/api/quarantine/${recordId(`${ownerId}/${uid(300)}-0`)}`
    assert.equal((await unlocked('delete', hiddenPath)).status, 200)
})

function blockedUploads(uploads) {
    return {
        upload_sessions: uploads.map(({ kind = 'folders', folderId = null, paths }, index) => {
            return {
                id: uid(300 + index),
                manifest: {
                    kind,
                    folderId,
                    files: paths.map(path => {
                        return {
                            path,
                            name: path.split('/').at(-1),
                            size: 1
                        }
                    })
                }
            }
        }),
        file_scans: uploads.map((upload, index) => {
            return {
                storage_key: `${ownerId}/${uid(300 + index)}-0`
            }
        })
    }
}

function blockedUploadPath(index) {
    return `/api/quarantine/${recordId(`${ownerId}/${uid(300 + index)}-0`)}`
}

const discardStubs = {
    ...quarantineStubs,
    'server/utils/resumableUpload.ts': {
        async discardUpload() {
            return {
                success: true
            }
        }
    }
}

test('quarantine treats a blocked folder upload like the folders it would merge into', async t => {
    const hiddenUploads = [
        {
            paths: ['SECRET/case.txt']
        },
        {
            paths: ['Secret/Child/New/deep.txt']
        },
        {
            paths: ['visible/inside/nested.txt']
        },
        {
            folderId: visibleFolder,
            paths: ['Inside/below.txt']
        },
        {
            paths: ['Other/first.txt', 'Secret/second.txt']
        }
    ]
    const visibleUploads = [
        {
            paths: ['Visible/open.txt']
        },
        {
            paths: ['New/Secret/new.txt']
        },
        {
            paths: ['Gone secret/trash.txt']
        },
        {
            paths: ['Foreign/foreign.txt']
        },
        {
            paths: ['Open/Secret']
        },
        {
            kind: 'inbox',
            folderId: hiddenFolder,
            paths: ['inbox.txt']
        }
    ]
    const uploads = [...hiddenUploads, ...visibleUploads]
    const { locked, unlocked } = await startRoutes(t, {
        rows: {
            ...mergeRows,
            folders: [
                ...mergeRows.folders,
                {
                    id: uid(63),
                    user_id: uid(99),
                    name: 'Foreign',
                    hidden: true
                }
            ],
            trash: folderRows.trash,
            ...blockedUploads(uploads)
        },
        routes: quarantineRoutes,
        stubs: discardStubs
    })
    const names = rows => {
        return rows.map(({ paths }) => {
            return paths[0].split('/').at(-1)
        })
    }
    const listed = ({ json }) => {
        return json.items.map(item => {
            return item.name
        })
    }
    const list = await locked('get', '/api/quarantine')
    assert.deepEqual(listed(list), names(visibleUploads))
    assert.equal(list.json.hiddenOmitted, true)
    const all = await unlocked('get', '/api/quarantine')
    assert.deepEqual(listed(all), names(uploads))
    assert.equal(all.json.hiddenOmitted, false)

    for (const [index, { paths }] of uploads.entries()) {
        const path = blockedUploadPath(index)

        if (index < hiddenUploads.length) {
            assertLocked(await locked('post', `${path}/scan`), paths[0])
            assertLocked(await locked('delete', path), paths[0])
        } else {
            assert.equal((await locked('post', `${path}/scan`)).status, 200, paths[0])
            assert.equal((await locked('delete', path)).status, 200, paths[0])
        }
    }

    assert.equal((await unlocked('post', `${blockedUploadPath(0)}/scan`)).status, 200)
    assert.equal((await unlocked('delete', blockedUploadPath(0))).status, 200)
})

test('more blocked uploads into the same folders need no more queries', async t => {
    const counts = []

    for (const length of [1, 15]) {
        const uploads = Array.from(
            {
                length
            },
            (value, index) => {
                return {
                    paths: [`Visible/Inside/${index}.txt`]
                }
            }
        )
        const { locked, calls } = await startRoutes(t, {
            rows: {
                ...mergeRows,
                ...blockedUploads(uploads)
            },
            routes: quarantineRoutes,
            stubs: discardStubs
        })
        const { json } = await locked('get', '/api/quarantine')
        assert.deepEqual(json.items, [])
        assert.equal(json.hiddenOmitted, true)
        counts.push(calls.length)
    }

    assert.equal(counts[0], counts[1])
})

test('the history of a hidden blocked upload is left out until the unlock', async t => {
    const { locked, unlocked, tables } = await startRoutes(t, {
        withActivity: true,
        rows: {
            ...mergeRows,
            ...blockedUploads([
                {
                    paths: ['Secret/merged.txt']
                },
                {
                    kind: 'files',
                    folderId: hiddenFolder,
                    paths: ['direct.txt']
                },
                {
                    paths: ['Visible/open.txt']
                }
            ])
        },
        routes: ['activity/index.get.ts', ...quarantineRoutes],
        stubs: discardStubs
    })

    for (const index of [0, 1, 2]) {
        const path = blockedUploadPath(index)
        assert.equal((await unlocked('post', `${path}/scan`)).status, 200)
        assert.equal((await unlocked('post', `${path}/scan`)).status, 200)
        assert.equal((await unlocked('delete', path)).status, 200)
    }

    const names = ({ json }) => {
        return json.items
            .map(item => {
                return item.name
            })
            .sort()
    }
    const answer = await locked('get', '/api/activity')
    assert.deepEqual(names(answer), ['open.txt', 'open.txt', 'open.txt'])
    assert.equal(answer.json.hiddenOmitted, true)
    const all = await unlocked('get', '/api/activity')
    assert.deepEqual(
        names(all),
        ['direct.txt', 'merged.txt', 'open.txt'].flatMap(name => {
            return [name, name, name]
        })
    )
    const keys = tables.activity_entries.flatMap(row => {
        return row.request_key ?? []
    })
    assert.equal(keys.length, 6)
    assert.equal(new Set(keys).size, 6)
})

test('blocked folder uploads look up no folders without a hidden folder', async t => {
    const { locked, calls } = await startRoutes(t, {
        withActivity: true,
        rows: {
            folders: [folderRows.folders[0]],
            files: [quarantineRows.files[0]],
            ...blockedUploads([
                {
                    paths: ['Visible/open.txt', 'Other/second.txt']
                }
            ])
        },
        routes: quarantineRoutes,
        stubs: discardStubs
    })
    const { json } = await locked('get', '/api/quarantine')
    assert.equal(json.items.length, 1)
    assert.equal((await locked('delete', blockedUploadPath(0))).status, 200)
    const lookups = calls.filter(call => {
        return call === 'folders.findFirst'
    })
    assert.equal(lookups.length, 0)
})

test('quarantine compares folder names of blocked uploads character by character', async t => {
    const { locked } = await startRoutes(t, {
        rows: {
            folders: [
                {
                    id: hiddenFolder,
                    name: 'a-b',
                    hidden: true
                },
                {
                    id: uid(6),
                    name: 'c_d',
                    hidden: true
                }
            ],
            ...blockedUploads([
                {
                    paths: ['a_b/open.txt']
                },
                {
                    paths: ['C_D/secret.txt']
                }
            ])
        },
        routes: quarantineRoutes,
        stubs: discardStubs
    })
    const { json } = await locked('get', '/api/quarantine')
    const names = json.items.map(item => {
        return item.name
    })
    assert.deepEqual(names, ['open.txt'])
    assert.equal(json.hiddenOmitted, true)
})
