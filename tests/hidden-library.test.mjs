import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readdirSync } from 'node:fs'
import http from 'node:http'
import { test } from 'node:test'
import * as h3 from 'h3'
import { loadSource } from './helpers/source-module.mjs'

process.env.AUTH_SECRET = 'unit-test-secret-that-is-long-enough'

const ownerId = '10000000-0000-4000-8000-000000000001'
const hiddenId = 'abcdef00-0000-4000-8000-000000000002'
const visibleId = 'abcdef00-0000-4000-8000-000000000003'
const nestedId = 'abcdef00-0000-4000-8000-000000000004'
const versionId = 'abcdef00-0000-4000-8000-000000000005'
const hiddenFolderId = 'abcdef00-0000-4000-8000-000000000006'
const itemParams = {
    files: 'fileId',
    folders: 'folderId',
    notes: 'noteId'
}

const routes = readdirSync(new URL('../server/api/', import.meta.url), {
    recursive: true
})
    .map(file => {
        return file.replaceAll('\\', '/')
    })
    .filter(file => {
        return /^(files|folders|notes)\/.*\.ts$/.test(file)
    })
    .map(file => {
        const [, name, method] = /^(.*)\.(\w+)\.ts$/.exec(file)

        return {
            method,
            collection: file.split('/')[0],
            path: `/api/${name.replace(/\/index$/, '').replace(/\[(\w+)\]/g, ':$1')}`
        }
    })
const itemRoutes = routes.filter(route => {
    return route.path.includes(`:${itemParams[route.collection]}`)
})

function itemRows() {
    return {
        async findFirst({ where }) {
            assert.equal(where.user_id, ownerId)
            const id = where.id.toLowerCase()

            if (![hiddenId, visibleId, nestedId].includes(id)) {
                return null
            }

            return {
                id,
                hidden: id === hiddenId,
                folder_id: id === nestedId ? hiddenFolderId : null
            }
        }
    }
}

function serverStubs(isLoggedIn) {
    return {
        h3,
        'server/utils/prisma.ts': {
            prisma: {
                files: itemRows(),
                folders: itemRows(),
                notes: itemRows(),
                users: {
                    async findUnique() {
                        return {
                            hidden_password_hash: 'a-hash'
                        }
                    }
                },
                async $queryRaw(strings, folderIds) {
                    return [
                        {
                            hidden: folderIds.some(id => {
                                return [hiddenId, nestedId, hiddenFolderId].includes(id)
                            })
                        }
                    ]
                }
            }
        },
        'server/utils/auth.ts': {
            SESSION_COOKIE: 'filejet_session',
            getAuthSession() {
                if (!isLoggedIn) {
                    return null
                }

                return {
                    userId: ownerId
                }
            }
        }
    }
}

async function startServer(t, { isLoggedIn = true } = {}) {
    const options = {
        stubs: serverStubs(isLoggedIn),
        globals: {
            createError: h3.createError,
            defineEventHandler: h3.defineEventHandler
        }
    }
    const middleware = loadSource('server/middleware/hidden-library.ts', options).default
    const { unlockHidden } = loadSource('server/utils/hiddenAccess.ts', options)
    const router = h3.createRouter({
        preemptive: true
    })

    for (const { method, collection, path } of routes) {
        router[method](
            path,
            h3.eventHandler(event => {
                const id = h3.getRouterParam(event, itemParams[collection]) ?? null
                h3.setResponseHeader(event, 'x-item-id', encodeURIComponent(id))

                return {
                    route: `${method} ${path}`,
                    id
                }
            })
        )
    }

    router.get(
        '/unlock',
        h3.eventHandler(event => {
            unlockHidden(event, 'a-hash')

            return {}
        })
    )
    router.use(
        '/**',
        h3.eventHandler(() => {
            return {
                route: 'page',
                id: null
            }
        })
    )

    const app = h3.createApp({
        onError(error, event) {
            h3.setResponseStatus(event, error.statusCode)

            return h3.send(
                event,
                JSON.stringify({
                    message: error.message,
                    data: error.data
                })
            )
        }
    })
    app.use('/', middleware)
    app.use('/', router.handler)
    const server = http.createServer(h3.toNodeListener(app))
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => {
        server.closeAllConnections()
        server.close()
    })

    return server.address().port
}

async function send(port, method, path, headers = {}) {
    const request = http.request({
        host: '127.0.0.1',
        port,
        path,
        method: method.toUpperCase(),
        headers,
        agent: false,
        signal: AbortSignal.timeout(5000)
    })
    request.end()
    const [response] = await once(request, 'response')
    const chunks = []

    for await (const chunk of response) {
        chunks.push(chunk)
    }

    const text = Buffer.concat(chunks).toString('utf8')

    return {
        status: response.statusCode,
        headers: response.headers,
        json: text ? JSON.parse(text) : null
    }
}

async function unlockCookie(port) {
    const { headers } = await send(port, 'get', '/unlock')

    return {
        cookie: headers['set-cookie'][0].split(';')[0]
    }
}

function pathOf(route, id) {
    return route.path.replace(':versionId', versionId).replaceAll(/:\w+/g, id)
}

function percentEncode(text) {
    return [...text]
        .map(character => {
            return `%${character.charCodeAt(0).toString(16)}`
        })
        .join('')
}

function spellings(route, id) {
    const path = pathOf(route, id)
    const [, , collection, , ...rest] = path.split('/')
    const base = `/api/${collection}`
    const tail = rest.length ? `/${rest.join('/')}` : ''
    const separators = ['/', '\\', '%2F', '%2f', '%5C', '%5c']
    const paths = [
        path,
        `${path}/`,
        `${path}//`,
        `${path}?`,
        `${path}?view=/a`,
        `${path}/?view=a`,
        `${path}??`,
        path.toUpperCase(),
        path.replaceAll(id, id.toUpperCase()),
        path.replaceAll(id, `${id.slice(0, 4).toUpperCase()}${id.slice(4)}`),
        path.replaceAll(id, percentEncode(id)),
        path.replaceAll(id, `${percentEncode(id[0])}${id.slice(1)}`),
        path.replaceAll(id, `%25${percentEncode(id[0]).slice(1)}${id.slice(1)}`),
        path.replace(collection, `${percentEncode(collection[0])}${collection.slice(1)}`),
        path.replace(collection, percentEncode(collection)),
        path.replace('/api', '/%61pi'),
        `/${path}`,
        `/\\${path.slice(1)}`,
        path.replace('/api/', '/api//'),
        `/.${path}`,
        `/x/..${path}`,
        `/x/%2e%2e${path}`,
        `/api/x/../${collection}/${id}${tail}`
    ]

    for (const ending of ['%3F', '%3f', '%3Fa=b', '%23', '#', '#a', ';x', '%3Bx', '%20', '%00']) {
        paths.push(`${path}${ending}`, `${base}/${id}${ending}${tail}`)
    }

    for (const ending of ['%0A', '%', '%ZZ', '%25', '%253F', '%3F%ZZ', '%3F%0A', '/%3F', '%2F%3F']) {
        paths.push(`${path}${ending}`, `${base}/${id}${ending}${tail}`)
    }

    for (const separator of separators) {
        paths.push(
            path.replaceAll('/', separator).replace(separator, '/'),
            `${path}${separator}`,
            `${base}${separator}${id}${tail}`,
            `${base}/${separator}${id}${tail}`,
            `${base}/${id}${separator}${tail.slice(1)}`,
            `${path}${separator}..`,
            `${path}${separator}%2e%2e`,
            `${path}${separator}.`,
            `${base}/${visibleId}${separator}..${separator}${id}${tail}`,
            `${base}/${id}${separator}..${separator}${visibleId}${tail}`
        )
    }

    for (const first of ['', 'x', '.', '..', '%3A', ':fileId', '%ZZ', visibleId, versionId]) {
        paths.push(`${base}/${first}/${id}`, `${base}/${first}/${id}%3F`, `${base}/${first}/${id}/`)
    }

    return paths
}

const invalidHosts = ['[', 'a b', 'a:b', 'a%', '<>', ':99999999']

test('every item route asks for the unlock of a hidden item', async t => {
    const port = await startServer(t)
    assert.ok(itemRoutes.length >= 20)

    for (const route of itemRoutes) {
        for (const id of [hiddenId, nestedId]) {
            const { status, headers, json } = await send(port, route.method, pathOf(route, id))
            const name = `${route.method} ${route.path}`
            assert.equal(status, 423, name)

            if (route.method !== 'head') {
                assert.equal(json.message, 'Unlock Hidden to access this item.', name)
                assert.equal(json.data.hiddenLocked, true, name)
            }

            assert.equal(headers['cache-control'], 'private, no-store', name)
        }
    }
})

test('the unlock is asked for wherever the router ends the path', async t => {
    const port = await startServer(t)

    for (const route of itemRoutes) {
        const path = `${pathOf(route, hiddenId)}%3F`
        assert.equal((await send(port, route.method, path)).status, 423, `${route.method} ${path}`)
    }
})

test('the host header does not decide whether the unlock is asked for', async t => {
    const port = await startServer(t)

    for (const route of itemRoutes) {
        for (const host of invalidHosts) {
            const result = await send(port, route.method, pathOf(route, hiddenId), {
                host
            })
            assert.equal(result.status, 423, `${route.method} ${route.path} ${host}`)
        }
    }
})

test('an id that the route takes from the second segment asks for the unlock', async t => {
    const port = await startServer(t)

    for (const first of ['', 'x', visibleId, versionId]) {
        const path = `/api/files/${first}/${hiddenId}`
        assert.equal((await send(port, 'delete', path)).status, 423, path)
    }
})

test('no spelling of a path hands a hidden id to a route before the unlock', async t => {
    const port = await startServer(t)
    const unlocked = await unlockCookie(port)
    const methods = ['get', 'head', 'post', 'put', 'patch', 'delete']
    const paths = new Set(
        itemRoutes.flatMap(route => {
            return spellings(route, hiddenId)
        })
    )
    const passed = []
    let reachedCount = 0

    for (const path of paths) {
        for (const method of methods) {
            const withUnlock = await send(port, method, path, unlocked)
            assert.notEqual(withUnlock.status, 423, `${method} ${path}`)

            // HEAD answers have no body, so the id that the route received is in a header.
            const reached = withUnlock.headers['x-item-id']?.toLowerCase() === hiddenId

            if (!reached) {
                continue
            }

            reachedCount++
            const { status } = await send(port, method, path)

            if (status !== 423) {
                passed.push(`${status} ${method} ${path}`)
            }
        }
    }

    assert.ok(reachedCount > itemRoutes.length)
    assert.deepEqual(passed, [])
})

test('visible items, unlocked sessions and other routes pass as before', async t => {
    const port = await startServer(t)
    const unlocked = await unlockCookie(port)

    for (const route of itemRoutes) {
        const name = `${route.method} ${route.path}`

        for (const [id, headers] of [
            [visibleId, {}],
            [versionId, {}],
            [hiddenId, unlocked],
            [nestedId, unlocked]
        ]) {
            const result = await send(port, route.method, pathOf(route, id), headers)
            assert.equal(result.status, 200, name)

            if (route.method !== 'head') {
                assert.deepEqual(
                    result.json,
                    {
                        route: name,
                        id
                    },
                    name
                )
            }
        }
    }

    for (const route of routes) {
        if (!itemRoutes.includes(route)) {
            assert.equal((await send(port, route.method, route.path)).status, 200, route.path)
        }
    }
})

test('a request without a session is left to the route', async t => {
    const port = await startServer(t, {
        isLoggedIn: false
    })

    for (const route of itemRoutes) {
        const result = await send(port, route.method, pathOf(route, hiddenId))
        assert.equal(result.status, 200, route.path)
    }
})
