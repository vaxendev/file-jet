import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadSource } from './helpers/source-module.mjs'

const page = fullPath => {
    return {
        fullPath,
        path: fullPath.split('?')[0]
    }
}
const settled = () => {
    return new Promise(resolve => {
        setImmediate(resolve)
    })
}
const refusal = () => {
    return Object.assign(new Error('Unlock Hidden to access this item.'), {
        statusCode: 423,
        data: {
            data: {
                hiddenLocked: true
            }
        }
    })
}

// Runs the plugin and the composables against a server that only knows locked and unlocked.
function setup(path = '/files') {
    const state = new Map()
    const watchers = []
    const timers = []
    const listeners = {}
    const requests = []
    const server = {
        unlocked: false,
        failure: null,
        hold: null
    }
    const router = {
        currentRoute: {
            value: page(path)
        },
        afterEach: callback => {
            router.left = callback
        }
    }
    const app = {}
    const globals = {
        useNuxtApp: () => {
            return app
        },
        useRouter: () => {
            return router
        },
        useState: (key, initial) => {
            if (!state.has(key)) {
                state.set(key, {
                    value: initial()
                })
            }
            return state.get(key)
        },
        computed: read => {
            return {
                get value() {
                    return read()
                }
            }
        },
        watch: (source, callback) => {
            watchers.push(callback)
        },
        ref: value => {
            return {
                value
            }
        },
        localize: text => {
            return text
        },
        resolveApiError: error => {
            return error.message
        },
        defineNuxtPlugin: plugin => {
            return plugin
        },
        setTimeout: (run, delay) => {
            timers.push({
                run,
                delay
            })
            return timers.length
        },
        clearTimeout: () => {},
        window: {
            location: {
                reload: () => {
                    requests.push('reload')
                }
            },
            addEventListener: (name, callback) => {
                listeners[name] = callback
            }
        },
        fetch: async (url, { method }) => {
            requests.push(`page ${method}`)
            server.unlocked = false
        }
    }
    const stubs = {
        ofetch: {
            $fetch: async (url, { method = 'GET' }) => {
                requests.push(method)
                await server.hold
                if (server.failure) {
                    throw server.failure
                }
                if (method !== 'GET') {
                    server.unlocked = method === 'POST'
                }
                return {
                    configured: true,
                    expiresAt: server.unlocked ? Date.now() + 60000 : null
                }
            }
        }
    }
    const unlockSource = loadSource('app/composables/ui/useHiddenUnlock.ts', {
        globals
    })
    Object.assign(globals, unlockSource)
    const plugin = loadSource('app/plugins/hidden-access.client.ts', {
        globals,
        stubs
    }).default()
    app.$hiddenAccess = plugin.provide.hiddenAccess

    return {
        access: app.$hiddenAccess,
        hidden: unlockSource.useHiddenUnlock(),
        globals,
        listeners,
        requests,
        server,
        state,
        timers,
        watchers,
        async unlock() {
            return app.$hiddenAccess.unlock({
                setup: false,
                password: 'secret'
            })
        },
        go(path) {
            const from = router.currentRoute.value
            const to = page(path)
            router.currentRoute.value = to
            router.left(to, from)
        }
    }
}

test('leaving the page an unlock was made in locks again and empties the cached trash', async () => {
    const context = setup('/trash')
    const trash = context.state.get('user-trash')

    await context.unlock()
    assert.equal(context.hidden.unlocked.value, true)
    trash.value = [{}]

    context.go('/trash?sort=name')
    await context.access.ready()
    assert.equal(context.server.unlocked, true)

    context.go('/activity')
    assert.equal(context.hidden.unlocked.value, false)
    assert.deepEqual(trash.value, [])
    await context.access.ready()
    assert.equal(context.server.unlocked, false)
})

test('a page waits for the lock of the page before it', async () => {
    const context = setup('/trash')
    await context.unlock()

    let release
    context.server.hold = new Promise(resolve => {
        release = resolve
    })
    context.go('/quarantine')

    let ready = false
    const waiting = context.access.ready().then(() => {
        ready = true
    })
    await settled()
    assert.equal(ready, false)

    release()
    await waiting
    assert.equal(context.server.unlocked, false)
    assert.deepEqual(context.requests, ['POST', 'DELETE'])
})

test('leaving the page while the unlock is still on its way locks as well', async () => {
    const context = setup('/trash')
    const unlocking = context.unlock()

    context.go('/files')
    await unlocking
    await context.access.ready()

    assert.equal(context.hidden.unlocked.value, false)
    assert.equal(context.server.unlocked, false)
})

test('a lock asked for between two waiting requests still follows the unlock', async () => {
    const context = setup('/trash')
    let release
    context.server.hold = new Promise(resolve => {
        release = resolve
    })
    const checking = context.access.status()
    await settled()
    const unlocking = context.unlock()

    context.go('/files')
    release()
    await Promise.all([checking, unlocking])
    await context.access.ready()

    assert.equal(context.server.unlocked, false)
})

test('an unlock without an answer is removed before the next list', async () => {
    const context = setup('/trash')
    await context.access.ready()
    context.server.failure = new Error('timeout')
    await assert.rejects(context.unlock())

    context.server.failure = null
    context.server.unlocked = true
    await context.access.ready()

    assert.equal(context.server.unlocked, false)
})

test('an unlock in Hidden lasts for its item pages and ends outside of them', async () => {
    const context = setup('/settings/hidden')
    await context.access.status()
    await context.unlock()

    context.go('/files/1?from=/settings/hidden')
    await context.access.ready()
    assert.equal(context.server.unlocked, true)

    context.go('/files')
    await context.access.ready()
    assert.equal(context.server.unlocked, false)
})

test('an unlock from the page before does not carry over into Hidden', async () => {
    const context = setup('/trash')
    await context.unlock()

    context.go('/settings/hidden')

    assert.equal((await context.access.status()).expiresAt, null)
})

test('the first list of a page load removes an old unlock once', async () => {
    const context = setup('/trash')
    context.server.unlocked = true

    await Promise.all([context.access.ready(), context.access.ready()])
    await context.access.ready()

    assert.equal(context.server.unlocked, false)
    assert.deepEqual(context.requests, ['DELETE'])
    assert.equal(context.state.get('hidden-access-version').value, 0)
})

test('a failed lock keeps lists from loading until it succeeds', async () => {
    const context = setup('/trash')
    await context.unlock()
    context.server.failure = new Error('offline')

    await assert.rejects(context.access.lock())
    assert.equal(context.hidden.unlocked.value, false)
    await assert.rejects(context.access.ready())

    context.server.failure = null
    await context.access.ready()
    assert.equal(context.server.unlocked, false)
})

test('the unlock ends by itself when it expires', async () => {
    const context = setup('/activity')
    await context.unlock()

    const [timer] = context.timers
    assert.ok(timer.delay > 0 && timer.delay <= 60000)
    timer.run()

    assert.equal(context.hidden.unlocked.value, false)
    await context.access.ready()
    assert.equal(context.server.unlocked, false)
})

test('closing the page locks, and a restored page loads again', async () => {
    const context = setup('/trash')

    context.listeners.pagehide()
    context.listeners.pageshow({
        persisted: true
    })
    assert.deepEqual(context.requests, [])

    await context.unlock()
    context.listeners.pagehide()
    context.listeners.pageshow({
        persisted: true
    })
    assert.deepEqual(context.requests, ['POST', 'page DELETE', 'reload'])
})

test('a refused action runs once more after the unlock and locks again', async () => {
    const context = setup('/folders')
    let attempts = 0
    const result = context.hidden.withHiddenUnlock(async () => {
        attempts++
        if (!context.server.unlocked) {
            throw refusal()
        }
        return 'done'
    }, 'delete')

    await settled()
    assert.equal(context.hidden.unlockRequest.value.action, 'delete')
    await context.unlock()
    context.hidden.resolveUnlock(true)

    assert.equal(await result, 'done')
    assert.equal(attempts, 2)
    assert.equal(context.server.unlocked, false)
    assert.equal(context.hidden.unlocked.value, false)
})

test('a second refusal is reported and still locks', async () => {
    const context = setup('/folders')
    let attempts = 0
    const result = context.hidden.withHiddenUnlock(async () => {
        attempts++
        throw refusal()
    }, 'delete')

    await settled()
    await context.unlock()
    context.hidden.resolveUnlock(true)

    await assert.rejects(result, {
        statusCode: 423
    })
    assert.equal(attempts, 2)
    assert.equal(context.server.unlocked, false)
})

test('other errors do not ask for the unlock', async () => {
    const { hidden } = setup('/folders')

    for (const statusCode of [404, 423]) {
        await assert.rejects(
            hidden.withHiddenUnlock(async () => {
                throw Object.assign(new Error('refused'), {
                    statusCode
                })
            }, 'delete')
        )
        assert.equal(hidden.unlockRequest.value, null)
    }
})

test('an action in Hidden keeps the unlock of these pages', async () => {
    const context = setup('/folders/1?from=/hidden')
    const result = context.hidden.withHiddenUnlock(async () => {
        if (!context.server.unlocked) {
            throw refusal()
        }
        return 'done'
    }, 'trash')

    await settled()
    await context.unlock()
    context.hidden.resolveUnlock(true)
    await result

    assert.equal(context.server.unlocked, true)
})

function folderActions(context, $fetch) {
    const notified = []
    let synced = 0
    const { useFolderActions } = loadSource('app/composables/actions/useFolderActions.ts', {
        stubs: {
            '~/utils/resumableUpload': {}
        },
        globals: {
            ...context.globals,
            $fetch,
            reactive: value => {
                return value
            },
            useUser: () => {
                return {
                    syncTrash: async () => {
                        synced++
                    }
                }
            },
            useTrashActions: () => {
                return {
                    notifyTrashed: result => {
                        notified.push(result)
                    }
                }
            }
        }
    })

    return {
        actions: useFolderActions(),
        notified,
        syncCount: () => {
            return synced
        }
    }
}

test('cancelling the unlock leaves a folder deletion undone without an error', async () => {
    const context = setup('/folders')
    const { actions, notified, syncCount } = folderActions(context, async () => {
        throw refusal()
    })

    const single = actions.deleteFolder('1')
    await settled()
    assert.equal(context.hidden.unlockRequest.value.action, 'trash')
    context.hidden.resolveUnlock(false)
    assert.equal(await single, null)

    const bulk = actions.deleteFolders(['1', '2'])
    await settled()
    context.hidden.resolveUnlock(false)
    assert.deepEqual(await bulk, {
        success: false,
        deletedIds: [],
        failedIds: [],
        trashIds: [],
        cancelled: true
    })

    assert.deepEqual(notified, [])
    assert.equal(syncCount(), 0)
    assert.equal(actions.isDeleting.value, false)
})

test('a folder with hidden contents is deleted after the unlock', async () => {
    const context = setup('/folders')
    const moved = {
        success: true,
        deletedIds: ['1'],
        failedIds: [],
        trashIds: ['2']
    }
    const { actions, notified, syncCount } = folderActions(context, async () => {
        if (!context.server.unlocked) {
            throw refusal()
        }
        return moved
    })

    const deletion = actions.deleteFolder('1')
    await settled()
    await context.unlock()
    context.hidden.resolveUnlock(true)

    assert.deepEqual(await deletion, moved)
    assert.deepEqual(notified, [moved])
    assert.equal(syncCount(), 1)
    assert.equal(context.server.unlocked, false)
})

test('undo asks for the unlock and stays available when it is cancelled', async () => {
    const context = setup('/folders')
    const toasts = []
    let restored = 0
    const { useTrashActions } = loadSource('app/composables/actions/useTrashActions.ts', {
        globals: {
            ...context.globals,
            $fetch: async () => {
                if (!context.server.unlocked) {
                    throw refusal()
                }
                restored++
            },
            useUser: () => {
                return {
                    syncTrash: async () => {}
                }
            },
            useToast: () => {
                return {
                    openToast: (...toast) => {
                        toasts.push(toast)
                    }
                }
            }
        }
    })
    useTrashActions().notifyTrashed(
        {
            success: true,
            deletedIds: ['1'],
            trashIds: ['2', '3']
        },
        'folder'
    )
    const { run } = toasts[0][2].action

    const cancelled = run()
    await settled()
    assert.equal(context.hidden.unlockRequest.value.action, 'restore')
    context.hidden.resolveUnlock(false)
    assert.equal(await cancelled, false)
    assert.equal(toasts.length, 1)

    const undone = run()
    await settled()
    await context.unlock()
    context.hidden.resolveUnlock(true)
    await undone
    assert.equal(restored, 1)
    assert.equal(toasts.length, 2)
    assert.equal(context.server.unlocked, false)
})

function trashLoader(context, cookie, respond) {
    const requests = []
    const { useUser } = loadSource('app/composables/useUser.ts', {
        globals: {
            ...context.globals,
            useRequestHeaders: () => {
                return {
                    cookie
                }
            },
            useRequestFetch: () => {
                return async (url, options) => {
                    requests.push(options)
                    return respond()
                }
            }
        }
    })

    return {
        user: useUser(),
        requests
    }
}

test('trash rendered by the server never uses the unlock of an earlier page', async () => {
    const context = setup('/trash')
    const { user, requests } = trashLoader(
        context,
        'session=a; filejet_hidden=123.abc; theme=dark',
        () => {
            return {
                items: [],
                hiddenOmitted: true
            }
        }
    )

    await user.fetchTrash()

    assert.equal(requests[0].headers.cookie, 'session=a; theme=dark')
    assert.equal(user.trashHiddenOmitted.value, true)
})

test('a trash answer from before a lock is dropped, and a missing marker counts as false', async () => {
    const context = setup('/trash')
    await context.unlock()
    let answer
    const { user } = trashLoader(context, undefined, () => {
        return new Promise(resolve => {
            answer = resolve
        })
    })

    const loading = user.fetchTrash()
    await settled()
    const locking = context.access.lock()
    answer({
        items: ['hidden']
    })
    await Promise.all([loading, locking])
    assert.deepEqual(user.trash.value, [])

    const again = user.fetchTrash()
    await settled()
    answer({
        items: ['visible']
    })
    await again
    assert.deepEqual(user.trash.value, ['visible'])
    assert.equal(user.trashHiddenOmitted.value, false)
})

test('a wrong password keeps the unlock closed and reports the reason', async () => {
    const context = setup('/trash')
    const { useHiddenPassword } = loadSource('app/composables/ui/useHiddenPassword.ts', {
        globals: context.globals
    })
    const form = useHiddenPassword()
    let conflicts = 0
    const conflict = () => {
        conflicts++
    }

    form.password.value = 'wrong'
    context.server.failure = Object.assign(new Error('Incorrect Hidden password.'), {
        statusCode: 401
    })
    assert.equal(await form.unlock(false, conflict), null)
    assert.equal(form.error.value, 'Incorrect Hidden password.')
    assert.equal(form.password.value, 'wrong')
    assert.equal(form.submitting.value, false)
    assert.equal(conflicts, 0)

    context.server.failure = Object.assign(new Error('Set a Hidden password first.'), {
        statusCode: 409
    })
    await form.unlock(false, conflict)
    assert.equal(conflicts, 1)

    context.server.failure = null
    assert.ok((await form.unlock(false, conflict)).expiresAt)
    assert.equal(form.password.value, '')
    assert.equal(form.error.value, '')
})

async function destinationOptions(context, inbox, selectedId) {
    const { useInboxFolders } = loadSource('app/composables/ui/useInboxFolders.ts', {
        globals: {
            ...context.globals,
            $fetch: async () => {
                return {
                    folders: [
                        {
                            id: 'a',
                            name: 'Reports'
                        }
                    ]
                }
            }
        }
    })
    const { folderOptions, loadFolders } = useInboxFolders(
        {
            value: selectedId
        },
        () => {
            return inbox
        }
    )
    assert.deepEqual(folderOptions.value, [])
    await loadFolders()

    return folderOptions.value.slice(1)
}

test('an unlisted destination stays selectable under a name that is true', async () => {
    const context = setup('/inbox')
    const inbox = {
        folderId: 'b',
        folderName: null,
        folderHidden: true
    }
    const labels = [
        [inbox, 'Hidden folder'],
        [
            {
                ...inbox,
                folderName: 'Private',
                folderHidden: false
            },
            'Private'
        ],
        [
            {
                ...inbox,
                folderName: 'Unavailable folder',
                folderHidden: false
            },
            'Unavailable folder'
        ]
    ]

    for (const [current, label] of labels) {
        for (const selectedId of ['a', 'b']) {
            assert.deepEqual(await destinationOptions(context, current, selectedId), [
                {
                    id: 'b',
                    label
                }
            ])
        }
    }

    // A draft can point to a folder that was deleted since.
    assert.deepEqual(await destinationOptions(context, null, 'c'), [
        {
            id: 'c',
            label: 'Unavailable folder'
        }
    ])
    assert.deepEqual(await destinationOptions(context, null, ''), [])
})

// A trash on the server. Batches that hold a guarded id are refused while Hidden is locked.
function trashRun(items, guarded, action = 'delete') {
    const context = setup('/trash')
    const stored = new Set([
        ...items.map(item => {
            return item.id
        }),
        'not-confirmed'
    ])
    const sent = []
    const refused = []
    const dialogs = []
    const { useTrashBatches } = loadSource('app/composables/actions/useTrashBatches.ts', {
        globals: {
            ...context.globals,
            useToast: () => {
                return {
                    openToast: () => {}
                }
            },
            $fetch: async (url, { body }) => {
                const ids = body?.itemIds ?? [url.split('/').at(-1)]
                if (
                    !context.server.unlocked &&
                    ids.some(id => {
                        return guarded.includes(id)
                    })
                ) {
                    refused.push(ids)
                    throw refusal()
                }
                sent.push(ids)
                for (const id of ids) {
                    stored.delete(id)
                }
                return {
                    success: true
                }
            }
        }
    })
    const result = useTrashBatches().runTrashBatches(items, action, async () => {
        return new Set(stored)
    })

    return {
        context,
        result,
        sent,
        refused,
        stored,
        dialogs,
        async answer(unlocks) {
            await settled()
            dialogs.push(context.hidden.unlockRequest.value?.action)
            if (unlocks) {
                await context.unlock()
            }
            context.hidden.resolveUnlock(unlocks)
        }
    }
}

const trashItems = (type, count) => {
    return Array.from(
        {
            length: count
        },
        (_, index) => {
            return {
                id: `${type}-${index}`,
                item_type: type
            }
        }
    )
}

test('emptying the trash sends folders first, so cancelling at once deletes nothing', async () => {
    const run = trashRun([...trashItems('file', 60), ...trashItems('folder', 2)], ['folder-1'])

    await run.answer(false)

    assert.deepEqual(await run.result, {
        completed: false,
        doneCount: 0
    })
    assert.deepEqual(run.sent, [])
    assert.deepEqual(run.refused[0].slice(0, 3), ['folder-0', 'folder-1', 'file-0'])
    assert.deepEqual(run.dialogs, ['delete'])
})

test('one unlock lasts for all batches of a run and ends with it', async () => {
    const items = [...trashItems('file', 20), ...trashItems('folder', 120)]
    const run = trashRun(items, ['folder-0', 'folder-60', 'folder-110'])

    await run.answer(true)

    assert.deepEqual(await run.result, {
        completed: true,
        doneCount: 140
    })
    assert.equal(run.refused.length, 1)
    assert.equal(
        run.context.requests.filter(request => {
            return request === 'POST'
        }).length,
        1
    )
    assert.equal(run.context.server.unlocked, false)
    assert.deepEqual(
        run.sent.map(ids => {
            return ids.length
        }),
        [50, 50, 40]
    )
    assert.deepEqual([...run.stored], ['not-confirmed'])
})

test('a refusal in a later batch continues there after the unlock', async () => {
    const run = trashRun(trashItems('folder', 120), ['folder-60', 'folder-110'])

    await run.answer(true)

    assert.equal((await run.result).completed, true)
    assert.equal(run.refused.length, 1)
    assert.deepEqual(run.sent[1], run.refused[0])
    assert.equal(run.sent.flat().length, 120)
    assert.equal(new Set(run.sent.flat()).size, 120)
})

test('cancelling in a later batch reports what was done and stops', async () => {
    const run = trashRun(trashItems('folder', 120), ['folder-60'])

    await run.answer(false)

    assert.deepEqual(await run.result, {
        completed: false,
        doneCount: 50
    })
    assert.equal(run.sent.length, 1)
    assert.equal(run.stored.size, 71)
})

test('a run never sends items outside the confirmed list or items that are gone', async () => {
    const items = [...trashItems('folder', 50), ...trashItems('note', 3)]
    const run = trashRun(items, [])
    // Deleting a folder also removes what was inside it.
    run.stored.delete('note-1')

    assert.deepEqual(await run.result, {
        completed: true,
        doneCount: 53
    })
    assert.deepEqual(run.sent[1], ['note-0', 'note-2'])
    assert.ok(!run.sent.flat().includes('not-confirmed'))
    assert.deepEqual(run.dialogs, [])
})

test('a lock during a run stops it instead of counting missing items as done', async () => {
    const context = setup('/trash')
    await context.unlock()
    const { useTrashBatches } = loadSource('app/composables/actions/useTrashBatches.ts', {
        globals: {
            ...context.globals,
            useToast: () => {
                return {}
            },
            $fetch: async () => {
                return {
                    success: true
                }
            }
        }
    })

    await assert.rejects(
        useTrashBatches().runTrashBatches(trashItems('folder', 60), 'delete', async () => {
            await context.access.lock()
            return new Set()
        }),
        /could not be refreshed/
    )
})

test('restoring keeps the order of folders and asks with its own text', async () => {
    const [parent, child] = trashItems('folder', 2)
    const run = trashRun([...trashItems('file', 1), parent, child], ['folder-1'], 'restore')

    await run.answer(true)

    assert.equal((await run.result).completed, true)
    assert.deepEqual(run.dialogs, ['restore'])
    assert.deepEqual(run.sent, [['folder-0', 'folder-1', 'file-0']])
})

// Elements that follow the browser where it matters: a disabled control takes no focus, and a
// closed dialog keeps the focus of its button until the browser clears it.
function focusPage() {
    const observers = new Set()
    const body = {}
    const page = {
        body,
        activeElement: body,
        querySelectorAll: () => {
            return areas.filter(area => {
                return area.type === 'dialog' && area.open
            })
        }
    }
    const areas = []
    const addArea = type => {
        const area = {
            type,
            open: true,
            items: [],
            querySelector: () => {
                return area.items.find(item => {
                    return !item.disabled
                })
            }
        }
        areas.push(area)
        return area
    }
    const { createFocusReturn } = loadSource('app/utils/focusReturn.ts', {
        globals: {
            MutationObserver: class {
                constructor(run) {
                    this.run = run
                }
                observe() {
                    observers.add(this)
                }
                disconnect() {
                    observers.delete(this)
                }
            }
        }
    })
    let unlockDialog = null
    const focusReturn = createFocusReturn(page, () => {
        return unlockDialog
    })
    const add = area => {
        const control = {
            disabled: false,
            isConnected: true,
            matches: () => {
                return control.disabled
            },
            closest: selector => {
                if (selector === 'dialog:not([open])') {
                    return area.type === 'dialog' && !area.open ? area : null
                }
                if (selector.startsWith('main')) {
                    return area.type === 'menu' ? null : area
                }
                return control
            },
            focus: () => {
                if (!control.disabled) {
                    page.activeElement = control
                }
            }
        }
        area.items.push(control)
        return control
    }

    const context = {
        page,
        focusReturn,
        observers,
        addArea,
        add,
        use(control) {
            focusReturn.remember({
                target: control
            })
            control.focus()
        },
        clickBeside(area) {
            focusReturn.remember({
                target: {
                    closest: selector => {
                        return selector.startsWith('main') && area.type !== 'menu' ? area : null
                    }
                }
            })
            page.activeElement = body
        },
        enable(control) {
            control.disabled = false
            for (const observer of [...observers]) {
                observer.run()
            }
        },
        // The unlock dialog closes while its button still has the focus.
        closeUnlock() {
            unlockDialog = addArea('dialog')
            context.use(add(unlockDialog))
            unlockDialog.open = false
            focusReturn.restore()
        }
    }

    return context
}

test('the focus returns to the opener of a menu or confirm dialog when the run ends', () => {
    const { page, observers, addArea, add, use, enable, closeUnlock } = focusPage()
    const opener = add(addArea('main'))
    use(opener)
    use(add(addArea('menu')))
    opener.disabled = true

    closeUnlock()
    assert.notEqual(page.activeElement, opener)
    enable(opener)
    assert.equal(page.activeElement, opener)
    assert.equal(observers.size, 0)
})

test('an opener that is still enabled gets the focus at once', () => {
    const { page, addArea, add, use, closeUnlock } = focusPage()
    const opener = add(addArea('main'))
    use(opener)

    closeUnlock()
    assert.equal(page.activeElement, opener)
})

test('a click elsewhere during the run keeps the focus where the user put it', () => {
    for (const type of ['main', 'menu']) {
        const { page, observers, addArea, add, use, clickBeside, enable, closeUnlock } =
            focusPage()
        const opener = add(addArea('main'))
        use(opener)
        opener.disabled = true
        closeUnlock()

        clickBeside(addArea(type))
        enable(opener)
        assert.equal(page.activeElement, page.body)
        assert.equal(observers.size, 0)
    }
})

test('the focus returns to the button of a form that is still open', () => {
    const { page, addArea, add, use, enable, closeUnlock } = focusPage()
    use(add(addArea('main')))
    const save = add(addArea('dialog'))
    use(save)
    save.disabled = true

    closeUnlock()
    enable(save)
    assert.equal(page.activeElement, save)
})

test('without its opener the focus goes to the open form or stays', () => {
    const { page, addArea, add, use, closeUnlock } = focusPage()
    const opener = add(addArea('main'))
    use(opener)
    opener.isConnected = false

    closeUnlock()
    const before = page.activeElement
    assert.ok(before.closest('dialog:not([open])'))

    const form = addArea('dialog')
    add(form).disabled = true
    const cancel = add(form)
    closeUnlock()
    assert.equal(page.activeElement, cancel)
})
