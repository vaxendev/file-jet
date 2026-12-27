import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createMemoryHistory, createRouter } from 'vue-router'
import { loadSource } from './helpers/source-module.mjs'

const folder = '/folders/a?from=/folders'

async function openPage(current, state) {
    const router = createRouter({
        history: createMemoryHistory(),
        routes: [
            {
                path: '/:page(.*)*',
                component: {}
            }
        ]
    })
    await router.push(current)
    const moves = []
    const listeners = {}
    const timers = []
    const navigation = loadSource('app/composables/ui/useBackNavigation.ts', {
        globals: {
            useRouter() {
                return {
                    currentRoute: router.currentRoute,
                    resolve: router.resolve,
                    back() {
                        moves.push('back')
                    },
                    async push(path) {
                        moves.push(path)
                    }
                }
            },
            setTimeout(callback) {
                timers.push(callback)
            },
            window: {
                history: {
                    state
                },
                addEventListener(name, listener) {
                    listeners[name] = listener
                }
            }
        }
    }).useBackNavigation()

    return {
        ...navigation,
        moves,
        finishBack() {
            listeners.popstate?.()
        },
        passTime() {
            for (const timer of timers.splice(0)) {
                timer()
            }
        }
    }
}

function click(overrides = {}) {
    return {
        button: 0,
        prevented: false,
        preventDefault() {
            this.prevented = true
        },
        ...overrides
    }
}

const cases = [
    ['the list it was opened from', '/files/1', '/files', '/files', ['back']],
    ['the parent folder with its query', '/files/1', folder, folder, ['back']],
    ['a page opened by its address', '/files/1', null, '/files', ['/files']],
    ['a list after another page', '/files/1', '/home', '/files', ['/files']],
    ['a parent link without from', '/folders/b', folder, '/folders/a', ['back']],
    ['a target with from after a page without it', '/files/1', '/folders/a', folder, ['back']],
    ['two different from values', '/files/1', '/folders/a?from=/home', folder, ['back']],
    ['the same query beside from', '/files/1', `${folder}&tab=edit`, '/folders/a?tab=edit', ['back']],
    ['another query beside from', '/files/1', `${folder}&tab=edit`, folder, [folder]],
    ['another hash beside from', '/files/1', `${folder}#files`, folder, [folder]],
    ['another folder with the same from', '/files/1', '/folders/b?from=/folders', folder, [folder]]
]

for (const [name, current, back, target, expected] of cases) {
    test(`the arrow handles ${name}`, async () => {
        const page = await openPage(current, {
            back,
            current
        })
        await page.goBack(target)
        assert.deepEqual(page.moves, expected)

        page.moves.length = 0
        page.finishBack()
        const event = click()
        page.followBack(event, target)
        assert.equal(event.prevented, expected[0] === 'back')
        assert.deepEqual(page.moves, expected[0] === 'back' ? ['back'] : [])
    })
}

test('a missing history state navigates to the target', async () => {
    const page = await openPage('/files/1', null)
    await page.goBack('/files')
    assert.deepEqual(page.moves, ['/files'])
})

test('a second click does nothing while the first one is still leaving the page', async () => {
    const page = await openPage('/notes/1', {
        back: '/home',
        current: '/notes'
    })
    await page.goBack('/notes')
    const event = click()
    page.followBack(event, '/notes')

    assert.equal(event.prevented, true)
    assert.deepEqual(page.moves, [])
})

test('two clicks at once go back a single step', async () => {
    const page = await openPage('/files/1', {
        back: '/files',
        current: '/files/1'
    })
    page.followBack(click(), '/files')
    await page.goBack('/files')
    assert.deepEqual(page.moves, ['back'])

    page.finishBack()
    await page.goBack('/files')
    assert.deepEqual(page.moves, ['back', 'back'])
})

test('the arrow works again after a Back that led nowhere', async () => {
    const page = await openPage('/files/1', {
        back: '/files',
        current: '/files/1'
    })
    await page.goBack('/files')
    page.passTime()
    await page.goBack('/files')

    assert.deepEqual(page.moves, ['back', 'back'])
})

for (const change of [
    {
        ctrlKey: true
    },
    {
        metaKey: true
    },
    {
        shiftKey: true
    },
    {
        altKey: true
    },
    {
        button: 1
    }
]) {
    test(`a link click with ${JSON.stringify(change)} stays with the browser`, async () => {
        const page = await openPage('/files/1', {
            back: '/files',
            current: '/files/1'
        })
        const event = click(change)
        page.followBack(event, '/files')

        assert.equal(event.prevented, false)
        assert.deepEqual(page.moves, [])
    })
}

function readApp(file) {
    return readFileSync(new URL(`../app/${encodeURI(file)}`, import.meta.url), 'utf8')
}

test('every arrow uses the shared rule', () => {
    const links = {
        'components/layout/HeaderBar.vue': 1,
        'components/admin/AdminNavigation.vue': 1,
        'pages/(user)/folders/[folderId].vue': 2,
        'pages/(user)/notes/[noteId].vue': 1,
        'pages/(user)/inbox/[id].vue': 1,
        'pages/(user)/settings/hidden.vue': 1,
        'pages/admin/users/[id].vue': 1,
        'pages/admin/users/new.vue': 1
    }

    for (const [file, count] of Object.entries(links)) {
        assert.equal(readApp(file).match(/@click\.capture="followBack\(/g)?.length ?? 0, count, file)
    }
    for (const page of ['files/[id]', 'folders/[folderId]', 'notes/[noteId]']) {
        const source = readApp(`pages/(user)/${page}.vue`)
        assert.match(source, /@back="goBack\(returnPage\.path\)"/, page)
        assert.match(source, /await router\.push\(returnPage\.value\.path\)/, page)
    }
})
