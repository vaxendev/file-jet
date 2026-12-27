import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { loadSource } from './helpers/source-module.mjs'

function scroller(height, top = 0) {
    let position = top
    return {
        height,
        get scrollTop() {
            return position
        },
        set scrollTop(value) {
            position = Math.min(Math.max(value, 0), this.height)
        }
    }
}

function settle() {
    return new Promise(resolve => {
        setImmediate(resolve)
    })
}

function startApp() {
    const guards = []
    const hooks = {}
    const listeners = {}
    const entries = ['/files']
    const page = {
        scrollers: [scroller(1000)],
        leaving: false
    }
    let index = 0
    let changed
    const window = {
        history: {
            state: {
                position: 0
            }
        },
        addEventListener(name, listener) {
            listeners[name] = listener
        }
    }
    const router = {
        after() {},
        beforeResolve(guard) {
            guards.push(guard)
        },
        afterEach(guard) {
            router.after = guard
        }
    }
    class MutationObserver {
        constructor(callback) {
            this.callback = callback
        }
        observe() {
            changed = this.callback
        }
        disconnect() {
            changed = undefined
        }
    }
    const { default: install } = loadSource('app/plugins/scroll-restore.client.ts', {
        globals: {
            defineNuxtPlugin(setup) {
                return setup
            },
            useRouter() {
                return router
            },
            window,
            document: {
                body: {},
                querySelectorAll() {
                    return page.scrollers
                },
                querySelector() {
                    return page.leaving ? {} : null
                }
            },
            MutationObserver,
            setTimeout() {
                return 1
            },
            clearTimeout() {}
        }
    })
    install({
        hook(name, handler) {
            hooks[name] = handler
        }
    })

    function navigate(target, move, failure) {
        const from = {
            path: entries[index]
        }
        const to = {
            path: target
        }
        for (const guard of guards) {
            guard(to, from)
        }
        move()
        router.after(to, from, failure)
    }
    function goTo(position) {
        window.history.state = {
            position
        }
    }

    return {
        page,
        push(path) {
            navigate(path, () => {
                entries.splice(index + 1, Infinity, path)
                index++
                goTo(index)
            })
        },
        replace(path) {
            navigate(path, () => {
                entries[index] = path
                goTo(index)
            })
        },
        go(delta) {
            goTo(index + delta)
            navigate(entries[index + delta], () => {
                index += delta
            })
        },
        fail(path) {
            navigate(path, () => {}, new Error('aborted'))
        },
        async show(...scrollers) {
            hooks['page:start']?.()
            page.scrollers = scrollers
            await hooks['page:finish']?.()
            await settle()
        },
        startPage() {
            return hooks['page:start']?.()
        },
        finishPage() {
            return hooks['page:finish']()
        },
        finishLeaving() {
            return hooks['page:transition:finish']?.()
        },
        grow() {
            changed?.()
        },
        following() {
            return Boolean(changed)
        },
        input(name) {
            listeners[name]?.({})
        }
    }
}

async function openFrom(app, top, path = '/files/1') {
    app.page.scrollers[0].scrollTop = top
    app.push(path)
    await app.show(scroller(1000))
}

test('Back shows the list where it was left, Forward the entry after it', async () => {
    const app = startApp()
    await openFrom(app, 300)
    app.page.scrollers[0].scrollTop = 120

    app.go(-1)
    await app.show(scroller(1000))
    assert.equal(app.page.scrollers[0].scrollTop, 300)
    assert.equal(app.following(), false)

    app.go(1)
    await app.show(scroller(1000))
    assert.equal(app.page.scrollers[0].scrollTop, 120)
})

test('a normal link starts at the top, also in an element that stays', async () => {
    const app = startApp()
    app.page.scrollers[0].scrollTop = 300
    app.push('/notes')
    await app.show(app.page.scrollers[0])

    assert.equal(app.page.scrollers[0].scrollTop, 0)
})

test('two visits of one page keep their own positions', async () => {
    const app = startApp()
    await openFrom(app, 300)
    app.push('/files')
    await app.show(scroller(1000))
    await openFrom(app, 700, '/files/2')

    app.go(-1)
    await app.show(scroller(1000))
    assert.equal(app.page.scrollers[0].scrollTop, 700)

    app.go(-1)
    await app.show(scroller(1000))
    app.go(-1)
    await app.show(scroller(1000))
    assert.equal(app.page.scrollers[0].scrollTop, 300)
})

test('a new navigation discards the forward entries', async () => {
    const app = startApp()
    await openFrom(app, 100, '/folders')
    await openFrom(app, 200, '/notes')
    await openFrom(app, 500, '/trash')
    app.go(-3)
    await app.show(scroller(1000))
    app.push('/folders')
    app.push('/notes')
    await app.show(scroller(1000))

    app.go(-1)
    await app.show(scroller(1000))
    assert.equal(app.page.scrollers[0].scrollTop, 0)
})

test('a replaced entry does not pass its position on', async () => {
    const app = startApp()
    await openFrom(app, 300, '/folders')
    app.page.scrollers[0].scrollTop = 400
    app.replace('/notes')
    await app.show(scroller(1000))
    await openFrom(app, 50, '/notes/1')

    app.go(-1)
    await app.show(scroller(1000))
    assert.equal(app.page.scrollers[0].scrollTop, 50)

    app.go(-1)
    await app.show(scroller(1000))
    assert.equal(app.page.scrollers[0].scrollTop, 300)
})

test('a list that loads later is followed until it is tall enough', async () => {
    const app = startApp()
    await openFrom(app, 600)
    app.go(-1)
    const list = scroller(0)
    await app.show(list)
    assert.equal(list.scrollTop, 0)

    list.height = 400
    app.grow()
    assert.equal(list.scrollTop, 400)

    list.height = 1000
    app.grow()
    assert.equal(list.scrollTop, 600)
    assert.equal(app.following(), false)
})

test('a list element that appears later is waited for', async () => {
    const app = startApp()
    app.page.scrollers = [scroller(0), scroller(1000, 250)]
    app.push('/files/1')
    await app.show(scroller(0))

    app.go(-1)
    await app.show(scroller(0))
    app.page.scrollers = [scroller(0), scroller(1000)]
    app.grow()
    assert.equal(app.page.scrollers[1].scrollTop, 250)
})

for (const name of ['wheel', 'keydown', 'pointerdown']) {
    test(`${name} ends the restore at once`, async () => {
        const app = startApp()
        await openFrom(app, 600)
        app.go(-1)
        const list = scroller(200)
        await app.show(list)
        app.input(name)
        list.height = 1000
        app.grow()

        assert.equal(app.following(), false)
        assert.equal(list.scrollTop, 200)
    })
}

test('leaving during the restore ends it and keeps the wanted position', async () => {
    const app = startApp()
    await openFrom(app, 600)
    app.go(-1)
    await app.show(scroller(0))
    app.go(1)
    assert.equal(app.following(), false)
    await app.show(scroller(1000))

    app.go(-1)
    await app.show(scroller(1000))
    assert.equal(app.page.scrollers[0].scrollTop, 600)
})

test('an entry left before its page was shown does not take the position of the old page', async () => {
    const app = startApp()
    await openFrom(app, 300)
    app.push('/notes')
    app.page.scrollers = [scroller(1000, 450)]
    app.go(-1)
    await app.show(scroller(1000))
    app.go(1)
    await app.show(scroller(1000))

    assert.equal(app.page.scrollers[0].scrollTop, 0)
})

test('the old page is not touched while it fades out', async () => {
    const app = startApp()
    await openFrom(app, 300)
    const old = app.page.scrollers[0]
    app.go(-1)
    app.page.leaving = true
    await app.show(old)
    assert.equal(old.scrollTop, 0)

    app.page.leaving = false
    app.page.scrollers = [scroller(1000)]
    await app.finishLeaving()
    assert.equal(app.page.scrollers[0].scrollTop, 300)
})

test('the end of an older page does not restore the one that is still loading', async () => {
    const app = startApp()
    await openFrom(app, 300)
    const old = app.page.scrollers[0]
    app.push('/notes')
    app.go(-1)
    app.go(-1)
    app.page.leaving = true
    await app.finishPage()
    app.startPage()
    app.page.leaving = false
    await app.finishLeaving()
    assert.equal(old.scrollTop, 0)

    await app.show(scroller(1000))
    assert.equal(app.page.scrollers[0].scrollTop, 300)
})

test('a missing element that was at the top is not waited for', async () => {
    const app = startApp()
    app.page.scrollers = [scroller(1000, 300), scroller(1000)]
    app.push('/files/1')
    await app.show(scroller(1000))
    app.go(-1)
    await app.show(scroller(1000))

    assert.equal(app.page.scrollers[0].scrollTop, 300)
    assert.equal(app.following(), false)
})

test('a scroll by the page itself is not undone while a list is loading', async () => {
    const app = startApp()
    app.page.scrollers = [scroller(1000, 300), scroller(1000), scroller(1000, 600)]
    app.push('/files/1')
    await app.show(scroller(1000))
    app.go(-1)
    const [first, second, list] = [scroller(1000), scroller(1000), scroller(400)]
    await app.show(first, second, list)
    first.scrollTop = 100
    second.scrollTop = 50
    app.grow()
    assert.deepEqual([first.scrollTop, second.scrollTop, list.scrollTop], [100, 50, 400])

    list.scrollTop = 200
    list.height = 1000
    app.grow()
    assert.equal(list.scrollTop, 200)
    assert.equal(app.following(), false)
})

test('a changed query and a failed navigation leave the page alone', async () => {
    const app = startApp()
    app.page.scrollers[0].scrollTop = 300
    app.push('/files')
    app.fail('/notes')
    await app.show(app.page.scrollers[0])
    assert.equal(app.page.scrollers[0].scrollTop, 300)

    await openFrom(app, 350)
    app.go(-1)
    await app.show(scroller(1000))
    assert.equal(app.page.scrollers[0].scrollTop, 350)
})

test('every scrolling list and layout is marked', () => {
    const marked = {
        'layouts/user.vue': 1,
        'layouts/admin.vue': 1,
        'components/ui/DataView.vue': 1,
        'components/ui/FolderBrowser.vue': 1,
        'pages/(user)/activity.vue': 1,
        'pages/(user)/favorites/index.vue': 1,
        'pages/(user)/files/index.vue': 1,
        'pages/(user)/folders/index.vue': 1,
        'pages/(user)/folders/[folderId].vue': 1,
        'pages/(user)/home/index.vue': 2,
        'pages/(user)/inbox/index.vue': 1,
        'pages/(user)/inbox/[id].vue': 1,
        'pages/(user)/notes/index.vue': 1,
        'pages/(user)/quarantine.vue': 1,
        'pages/(user)/settings/hidden.vue': 1,
        'pages/(user)/shared/index.vue': 1,
        'pages/(user)/trash.vue': 1
    }

    for (const [file, count] of Object.entries(marked)) {
        const source = readFileSync(new URL(`../app/${encodeURI(file)}`, import.meta.url), 'utf8')
        assert.equal(source.match(/^\s+data-scroll\r?$/gm)?.length ?? 0, count, file)
    }
})
