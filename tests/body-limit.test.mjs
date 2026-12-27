import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { readdirSync, readFileSync } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import { test } from 'node:test'
import * as h3 from 'h3'
import { listen } from './helpers/listen.mjs'
import { loadSource } from './helpers/source-module.mjs'

const KIB = 1024
const MIB = 1024 * KIB
const ownerId = '10000000-0000-4000-8000-000000000001'
const itemId = '20000000-0000-4000-8000-000000000002'
const tooLarge = 'Request body is too large.'
const serverFolder = new URL('../server/', import.meta.url)

const { requestBodyLimit } = loadSource('server/utils/bodyLimit.ts', {
    stubs: {
        h3
    }
})
const { readShareBody } = loadSource('server/utils/shareBody.ts', {
    stubs: {
        h3
    }
})

function requestHooks() {
    const hooks = []
    const plugin = loadSource('server/plugins/00.body-limit.ts', {
        stubs: {
            h3
        },
        globals: {
            defineNitroPlugin: setup => {
                return setup
            }
        }
    }).default

    plugin({
        hooks: {
            hook(name, handler) {
                if (name === 'request') {
                    hooks.push(handler)
                }
            }
        }
    })

    return hooks
}

async function startServer(t, handler, laterHooks = []) {
    const hooks = [...requestHooks(), ...laterHooks]
    const app = h3.createApp({
        async onRequest(event) {
            for (const hook of hooks) {
                await hook(event)
            }
        },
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
    app.use(h3.eventHandler(handler))

    const server = http.createServer(h3.toNodeListener(app))
    await listen(server)
    t.after(() => {
        server.closeAllConnections()
        server.close()
    })

    return server.address().port
}

function openRequest(port, path, options = {}) {
    const request = http.request({
        host: '127.0.0.1',
        port,
        path,
        method: 'POST',
        agent: false,
        signal: AbortSignal.timeout(5000),
        ...options
    })
    const response = new Promise((resolve, reject) => {
        request.on('error', reject)
        request.on('response', async message => {
            const chunks = []

            for await (const chunk of message) {
                chunks.push(chunk)
            }

            const text = Buffer.concat(chunks).toString('utf8')
            resolve({
                status: message.statusCode,
                json: text ? JSON.parse(text) : null
            })
        })
    })

    return {
        request,
        response
    }
}

function send(port, path, body, { chunked = false, headers = {}, method = 'POST' } = {}) {
    const lengthHeader = chunked
        ? {
              'transfer-encoding': 'chunked'
          }
        : {
              'content-length': Buffer.byteLength(body)
          }
    const { request, response } = openRequest(port, path, {
        method,
        headers: {
            'content-type': 'application/json',
            ...lengthHeader,
            ...headers
        }
    })
    request.end(body)

    return response
}

function jsonOfSize(size) {
    const empty = JSON.stringify({
        text: ''
    })

    return JSON.stringify({
        text: 'x'.repeat(size - empty.length)
    })
}

async function readSize(event) {
    const body = await h3.readRawBody(event, false)

    return {
        size: body?.length ?? null
    }
}

function assertTooLarge(result) {
    assert.equal(result.status, 413)
    assert.equal(result.json.message, tooLarge)
    assert.ok(result.json.data.i18n.key)
}

function settledWithin(promise, milliseconds) {
    return Promise.race([
        promise.then(
            () => {
                return 'resolved'
            },
            () => {
                return 'rejected'
            }
        ),
        new Promise(resolve => {
            setTimeout(resolve, milliseconds, 'pending')
        })
    ])
}

test('h3 still takes an already read body from the symbol that the limit relies on', async () => {
    const symbol = Symbol.for('h3RawBody')
    const createEvent = () => {
        return new h3.H3Event(
            {
                method: 'POST',
                url: '/',
                headers: {},
                [symbol]: Promise.resolve(Buffer.from('preset'))
            },
            {}
        )
    }
    const message =
        "h3 no longer reads Symbol.for('h3RawBody'): the limit in server/utils/bodyLimit.ts has no effect"

    assert.equal(await h3.readRawBody(createEvent()), 'preset', message)
    assert.equal(
        await new Response(h3.getRequestWebStream(createEvent())).text(),
        'preset',
        message
    )
})

test('a body of exactly the limit passes and one more byte is refused', async t => {
    const port = await startServer(t, readSize)
    const limits = [
        ['/api/auth/login', 8 * KIB],
        ['/api/unknown', 64 * KIB],
        ['/api/notes', 16 * MIB]
    ]

    for (const [path, limit] of limits) {
        for (const chunked of [false, true]) {
            const accepted = await send(port, path, Buffer.alloc(limit), {
                chunked
            })
            assert.deepEqual(accepted, {
                status: 200,
                json: {
                    size: limit
                }
            })
            assertTooLarge(
                await send(port, path, Buffer.alloc(limit + 1), {
                    chunked
                })
            )
        }
    }
})

test('a declared size above the limit is refused before any byte arrives', async t => {
    const port = await startServer(t, readSize)
    const { request, response } = openRequest(port, '/api/auth/login', {
        headers: {
            'content-length': 10 * MIB
        }
    })
    request.flushHeaders()

    assertTooLarge(await response)
    request.destroy()
})

test('a chunked body is refused at the limit although it has not ended', async t => {
    const port = await startServer(t, readSize)
    const { request, response } = openRequest(port, '/api/auth/login')
    request.write(Buffer.alloc(8 * KIB + 1))

    assertTooLarge(await response)
    request.destroy()
})

test('a body larger than its declared size is cut at the declared size', async t => {
    const socket = new net.Socket()
    socket.on('error', () => {})
    const received = new Promise(resolve => {
        void startServer(t, async event => {
            resolve(await readSize(event))
            return {}
        }).then(port => {
            socket.connect(port, '127.0.0.1')
            socket.write(
                'POST /api/auth/login HTTP/1.1\r\nHost: localhost\r\nContent-Length: 5\r\n\r\n'
            )
            socket.write(Buffer.alloc(100 * KIB, 'x'))
        })
    })

    assert.deepEqual(await received, {
        size: 5
    })
    socket.destroy()
})

test('a client that uploads a far too large body receives the answer', async t => {
    const port = await startServer(t, readSize)

    for (let attempt = 0; attempt < 5; attempt++) {
        for (const chunked of [false, true]) {
            assertTooLarge(
                await send(port, '/api/auth/login', Buffer.alloc(20 * MIB), {
                    chunked
                })
            )
        }
    }

    const next = await send(port, '/api/auth/login', '{}')
    assert.equal(next.status, 200)
})

test('a client that keeps sending after the refusal is disconnected', async t => {
    t.mock.timers.enable({
        apis: ['setTimeout']
    })
    const port = await startServer(t, readSize)
    const socket = net.connect(port, '127.0.0.1')
    socket.on('error', () => {})
    const closed = new Promise(resolve => {
        socket.on('close', resolve)
    })
    const chunk = `4000\r\n${'x'.repeat(16 * KIB)}\r\n`
    socket.write(
        'POST /api/auth/login HTTP/1.1\r\nHost: localhost\r\nTransfer-Encoding: chunked\r\n\r\n'
    )
    socket.write(chunk)
    const [answer] = await once(socket, 'data')
    assert.match(answer.toString('utf8'), /^HTTP\/1\.1 413/)

    const sending = setInterval(() => {
        socket.write(chunk)
    }, 10)
    t.after(() => {
        clearInterval(sending)
        socket.destroy()
    })
    await once(AbortSignal.timeout(200), 'abort')
    assert.equal(socket.destroyed, false)

    t.mock.timers.tick(30 * 1000)
    await Promise.race([closed, once(AbortSignal.timeout(2000), 'abort')])
    assert.equal(socket.destroyed, true)
})

test('nothing is read when the handler does not ask for the body', async t => {
    const port = await startServer(t, async event => {
        await new Promise(resolve => {
            setTimeout(resolve, 30)
        })
        const request = event.node.req

        return {
            limited: Symbol.for('h3RawBody') in request,
            didRead: request.readableDidRead,
            listeners: request.listenerCount('data') + request.listenerCount('readable')
        }
    })
    const result = await send(port, '/api/auth/login', jsonOfSize(8 * KIB))

    assert.deepEqual(result.json, {
        limited: true,
        didRead: false,
        listeners: 0
    })
})

const readers = {
    'readBody twice': [h3.readBody, h3.readBody],
    'readBody then readShareBody': [h3.readBody, readShareBody],
    'readShareBody then readBody': [readShareBody, h3.readBody],
    'readRawBody then a web request': [
        async event => {
            return JSON.parse(await h3.readRawBody(event))
        },
        event => {
            return h3.toWebRequest(event).json()
        }
    ]
}

for (const [name, [first, second]] of Object.entries(readers)) {
    test(`${name} gives both the same body`, async t => {
        const port = await startServer(t, async event => {
            return [await first(event), await second(event)]
        })
        const body = {
            text: 'şifre'
        }
        const { request, response } = openRequest(port, '/api/inbox', {
            headers: {
                'content-type': 'application/json',
                'transfer-encoding': 'chunked'
            }
        })
        request.end(JSON.stringify(body))

        assert.equal(await settledWithin(response, 2000), 'resolved')
        assert.deepEqual((await response).json, [body, body])
    })

    test(`${name} refuses a too large body for both`, async t => {
        const statuses = []
        const port = await startServer(t, async event => {
            for (const read of [first, second]) {
                try {
                    await read(event)
                    statuses.push(200)
                } catch (error) {
                    statuses.push(error.statusCode)
                }
            }

            return {}
        })
        const response = send(port, '/api/inbox', jsonOfSize(64 * KIB + 1), {
            chunked: true
        })

        assert.equal(await settledWithin(response, 2000), 'resolved')
        assert.deepEqual(statuses, [413, 413])
    })
}

test('readShareBody keeps its own smaller and larger limits', async t => {
    const port = await startServer(t, async event => {
        await readShareBody(event, event.path.includes('bulk') ? 65536 : undefined)

        return {}
    })

    assert.equal((await send(port, '/api/shared', jsonOfSize(8 * KIB))).status, 200)
    assertTooLarge(await send(port, '/api/shared', jsonOfSize(8 * KIB + 1)))
    const bulkPath = '/api/inbox/1/uploads/bulk-approve'
    assert.equal((await send(port, bulkPath, jsonOfSize(64 * KIB))).status, 200)
    assertTooLarge(await send(port, bulkPath, jsonOfSize(64 * KIB + 1)))
})

test('multipart bodies are parsed through the limit', async t => {
    const port = await startServer(t, async event => {
        const parts = await h3.readMultipartFormData(event)
        const form = await h3.readFormData(event)

        return {
            name: parts[0].filename,
            size: parts[0].data.length,
            formSize: form.get('files').size
        }
    })
    const multipart = size => {
        return Buffer.concat([
            Buffer.from(
                '--cut\r\nContent-Disposition: form-data; name="files"; filename="a.txt"\r\n' +
                    'Content-Type: text/plain\r\n\r\n'
            ),
            Buffer.alloc(size, 'x'),
            Buffer.from('\r\n--cut--\r\n')
        ])
    }
    const headers = {
        'content-type': 'multipart/form-data; boundary=cut'
    }
    const accepted = await send(port, '/api/folders', multipart(200 * KIB), {
        headers
    })

    assert.deepEqual(accepted.json, {
        name: 'a.txt',
        size: 200 * KIB,
        formSize: 200 * KIB
    })
    assertTooLarge(
        await send(port, '/api/other', multipart(64 * KIB), {
            headers
        })
    )
})

test('requests without a body behave as h3 behaves without the limit', async t => {
    const port = await startServer(t, async event => {
        const body = await h3.readBody(event)
        const text = await new Response(h3.getRequestWebStream(event)).text()

        return {
            type: typeof body,
            text
        }
    })

    for (const method of ['POST', 'DELETE']) {
        for (const headers of [
            {},
            {
                'content-length': 0
            }
        ]) {
            const { request, response } = openRequest(port, '/api/auth/logout', {
                method,
                headers
            })
            request.useChunkedEncodingByDefault = false
            request.end()

            assert.deepEqual(await response, {
                status: 200,
                json: {
                    type: 'undefined',
                    text: ''
                }
            })
        }
    }
})

test('internal calls keep the body that they pass along', () => {
    const [hook] = requestHooks()
    const request = {
        __unenv__: {},
        method: 'POST',
        url: '/api/auth/login',
        headers: {
            'content-length': '2'
        },
        body: '{}'
    }
    hook?.(new h3.H3Event(request, {}))

    assert.ok(hook)
    assert.equal(Symbol.for('h3RawBody') in request, false)
})

const uploadRoutes = [
    ['POST', '/api/uploads'],
    ['PUT', `/api/uploads/${itemId}/0`],
    ['POST', `/api/requests/${itemId}/upload?lang=tr`]
]

test('h3 readers get no more than the default limit on routes with their own reader', async t => {
    const port = await startServer(t, readSize)

    for (const [method, path] of uploadRoutes) {
        const options = {
            method
        }
        assert.equal((await send(port, path, Buffer.alloc(64 * KIB), options)).status, 200)
        assertTooLarge(await send(port, path, Buffer.alloc(64 * KIB + 1), options))
    }
})

const { boundedUploadBody } = loadSource('server/utils/resumableUpload.ts', {
    stubs: {
        h3,
        'server/utils/prisma.ts': {},
        'server/utils/auth.ts': {},
        'server/utils/files.ts': {},
        'server/utils/fileVersions.ts': {},
        'server/utils/fileSecurity.ts': {},
        'server/utils/clamav.ts': {},
        'server/utils/hiddenAccess.ts': {},
        'server/utils/hiddenItems.ts': {}
    }
})
const { readInboxUpload } = loadSource('server/utils/inboxMultipart.ts', {
    stubs: {
        h3
    }
})

function inboxForm(size) {
    return Buffer.concat([
        Buffer.from(
            '--cut\r\nContent-Disposition: form-data; name="files"; filename="a.bin"\r\n' +
                'Content-Type: application/octet-stream\r\n\r\n'
        ),
        // Random bytes can spell the boundary, which ends the part early.
        Buffer.alloc(size, 'x'),
        Buffer.from('\r\n--cut--\r\n')
    ])
}

const inboxLimit = 6 * 100 * KIB + 65536
const boundedReaders = {
    boundedUploadBody: {
        path: `/api/uploads/${itemId}/0`,
        limit: MIB,
        contentType: 'application/octet-stream',
        message: 'Upload part is too large.',
        bodyOfSize: randomBytes,
        read(event) {
            return boundedUploadBody(event, MIB)
        }
    },
    readInboxUpload: {
        path: `/api/requests/${itemId}/upload`,
        limit: inboxLimit,
        contentType: 'multipart/form-data; boundary=cut',
        message: 'Upload is too large.',
        bodyOfSize(size) {
            return inboxForm(size - inboxForm(0).length)
        },
        async read(event) {
            const { parts } = await readInboxUpload(event, 100 * KIB)

            return parts[0].data
        }
    },
    readShareBody: {
        path: '/api/shared',
        limit: 8 * KIB,
        contentType: 'application/json',
        message: tooLarge,
        bodyOfSize: jsonOfSize,
        read: readShareBody
    }
}

function uncaughtErrors(t) {
    const errors = []
    const keep = error => {
        errors.push(error)
    }
    const others = process.listeners('uncaughtException')
    process.removeAllListeners('uncaughtException')
    process.on('uncaughtException', keep)
    t.after(() => {
        process.off('uncaughtException', keep)

        for (const listener of others) {
            process.on('uncaughtException', listener)
        }
    })

    return errors
}

for (const [name, reader] of Object.entries(boundedReaders)) {
    const headers = {
        'content-type': reader.contentType
    }

    test(`${name} refuses one byte too many without an uncaught error`, async t => {
        const errors = uncaughtErrors(t)
        const port = await startServer(t, async event => {
            await reader.read(event)

            return {}
        })

        for (const chunked of [false, true]) {
            const options = {
                chunked,
                headers
            }
            const accepted = await send(
                port,
                reader.path,
                reader.bodyOfSize(reader.limit),
                options
            )
            assert.equal(accepted.status, 200)

            for (const size of [reader.limit + 1, 20 * MIB]) {
                const refused = await send(port, reader.path, reader.bodyOfSize(size), options)
                assert.equal(refused.status, 413)
                assert.equal(refused.json.message, reader.message)
                assert.ok(refused.json.data.i18n.key)
            }
        }

        assert.deepEqual(errors, [])
    })
}

test('an upload chunk arrives byte for byte', async t => {
    let received
    const port = await startServer(t, async event => {
        received = await boundedUploadBody(event, MIB)

        return {}
    })

    for (const size of [0, 1, 300 * KIB, MIB]) {
        for (const chunked of [false, true]) {
            const chunk = randomBytes(size)
            await send(port, boundedReaders.boundedUploadBody.path, chunk, {
                chunked,
                method: 'PUT'
            })
            assert.ok(Buffer.isBuffer(received))
            assert.ok(received.equals(chunk))
        }
    }
})

test('routes with their own reader keep to it', () => {
    const routes = {
        'api/uploads/index.post.ts': /\bboundedUploadBody\(event, 1024 \* 1024\)/,
        'api/uploads/[id]/[index].put.ts': /\bboundedUploadBody\(event, UPLOAD_CHUNK_SIZE\)/,
        'api/requests/[token]/upload.post.ts': /\breadInboxUpload\(event, /
    }

    for (const [file, reading] of Object.entries(routes)) {
        const source = sourceOf(file)
        assert.match(source, reading)
        assert.doesNotMatch(
            source,
            /\bread(?:Validated|Raw|Share)?Body\b|\bread(?:Multipart)?FormData\b/
        )
    }
})

test('login counts the attempt before it reads the body and answers a too large one', async t => {
    let allowed = 1
    let didRead = null
    const login = loadSource('server/api/auth/login.post.ts', {
        stubs: {
            h3,
            argon2: {},
            'server/utils/prisma.ts': {},
            'server/utils/auth.ts': {},
            'server/utils/rateLimit.ts': {
                enforceRateLimit(event) {
                    didRead = event.node.req.readableDidRead

                    if (allowed-- < 1) {
                        throw h3.createError({
                            statusCode: 429
                        })
                    }
                }
            }
        },
        globals: {
            defineEventHandler: h3.defineEventHandler,
            readBody: h3.readBody
        }
    }).default
    const port = await startServer(t, login)
    const body = jsonOfSize(8 * KIB + 1)

    assertTooLarge(await send(port, '/api/auth/login', body))
    assert.equal(didRead, false)
    assert.equal((await send(port, '/api/auth/login', body)).status, 429)
    assert.equal(didRead, false)
})

test('each route has the intended limit', () => {
    const multipart = 'multipart/form-data; boundary=x'
    const limits = [
        ['POST', '/api/auth/login', 8 * KIB],
        ['POST', '/api/auth/login', 8 * KIB, multipart],
        ['PATCH', '/api/users/@me', 8 * KIB],
        ['PATCH', '/api/users/@me/password', 8 * KIB],
        ['PATCH', '/api/files/an-id', 8 * KIB],
        ['PATCH', '/api/folders/an-id', 8 * KIB],
        ['POST', '/api/folders', 8 * KIB, 'application/json'],
        ['POST', '/api/folders', 100 * MIB, multipart],
        ['POST', '/api/files', 100 * MIB, multipart],
        ['POST', '/api/notes', 16 * MIB],
        ['PATCH', '/api/notes/an-id', 16 * MIB],
        ['POST', '/api/notes/offline-sync', 16 * MIB],
        ['POST', '/api/notes/upload', 51 * MIB, multipart],
        ['POST', '/api/uploads', 64 * KIB],
        ['PUT', '/api/uploads/an-id/0', 64 * KIB],
        ['POST', '/api/requests/a-token/upload', 64 * KIB],
        ['POST', '/api/uploads/an-id/complete', 64 * KIB],
        ['POST', '/api/items/move', 64 * KIB],
        ['DELETE', '/api/uploads/an-id', 64 * KIB],
        ['PUT', '/', 64 * KIB]
    ]

    for (const [method, path, limit, contentType] of limits) {
        assert.equal(requestBodyLimit(method, path, contentType), limit, `${method} ${path}`)
    }
})

test('unusual spellings of a path get no more than the router gives them', async t => {
    const router = h3.createRouter()
    router.post(
        '/api/notes',
        h3.eventHandler(() => {
            return 'notes'
        })
    )
    router.use(
        '/**',
        h3.eventHandler(() => {
            return 'other'
        })
    )
    const port = await startServer(t, async event => {
        const route = await router.handler(event)
        const { size } = await readSize(event)

        return {
            route,
            size
        }
    })
    const spellings = [
        ['/api/notes', true],
        ['/api/notes/', true],
        ['/api/notes?a=/b', true],
        ['/api/notes/?a', true],
        ['/api/%6Eotes', true],
        ['/api/notes%3F', true],
        ['/api/notes//', false],
        ['//api/notes', false],
        ['/api//notes', false],
        ['/API/notes', false],
        ['/api/Notes', false],
        ['/api/notes%2F', false],
        ['/api/notes%20', false],
        ['/api/notes%0A', false],
        ['/api/notes;', false],
        ['/api/notes#', false],
        ['/api\\notes', false],
        ['/api/x/../notes', false],
        ['/api/%256Eotes', false],
        ['/api/auth/login?/api/notes', false],
        ['/api/auth/login#/api/notes', false]
    ]

    for (const [path, isLarge] of spellings) {
        const result = await send(port, path, Buffer.alloc(64 * KIB + 1))
        assert.equal(result.status, isLarge ? 200 : 413, path)

        if (isLarge) {
            assert.equal(result.json.route, 'notes', path)
        }
    }
})

async function startActivityServer(t) {
    const captures = []
    const bodySizes = []
    const rows = {
        findMany: async ({ where }) => {
            return where.id.in.map(id => {
                return {
                    id,
                    item_id: id,
                    item_type: 'file',
                    name: 'Item',
                    original_name: 'Item',
                    title: 'Item',
                    content: ''
                }
            })
        }
    }
    const { captureActivity } = loadSource('server/utils/activity.ts', {
        stubs: {
            h3: {
                ...h3,
                async readBody(event) {
                    const raw = await h3.readRawBody(event, false)
                    bodySizes.push(raw?.length ?? 0)

                    return h3.readBody(event)
                }
            },
            'server/utils/prisma.ts': {
                prisma: {
                    files: rows,
                    folders: rows,
                    notes: rows,
                    trash: rows,
                    file_requests: rows
                }
            },
            'server/utils/auth.ts': {
                getAuthSession: () => {
                    return {
                        userId: ownerId
                    }
                }
            },
            'server/utils/quarantine.ts': {}
        }
    })
    const port = await startServer(
        t,
        () => {
            return {}
        },
        [
            async event => {
                await captureActivity(event).then(
                    capture => {
                        captures.push(capture)
                    },
                    error => {
                        captures.push(error.statusCode)
                    }
                )
            }
        ]
    )

    return {
        port,
        captures,
        bodySizes
    }
}

test('no spelling of a path lets the activity hook read more than the default limit', async t => {
    const { port, bodySizes } = await startActivityServer(t)
    const routes = [
        ['PUT', `/api/uploads/${itemId}/0`],
        ['POST', '/api/uploads'],
        ['POST', `/api/requests/${itemId}/upload`],
        ['POST', '/api/requests/x/upload'],
        ['PATCH', '/api/notes/x'],
        ['POST', '/api/notes/upload'],
        ['POST', '/api/files']
    ]
    const targets = [
        ['items', 'move'],
        ['trash', 'bulk-delete'],
        ['trash', 'bulk-restore'],
        ['files', 'bulk-delete'],
        ['folders', 'bulk-delete'],
        ['inbox']
    ]
    const separators = ['/', '\\', '%2f', '%5c']
    const parents = ['..', '%2e%2e', '.%2E']
    const paths = []

    for (const target of targets) {
        for (const separator of separators) {
            for (const parent of parents) {
                const up = [parent, parent, parent].join(separator)
                const route = target.join(separator)

                for (const depth of [2, 3]) {
                    const climb = up.split(separator).slice(0, depth).join(separator)

                    for (const end of ['#/upload', '#/0', '#', ';/upload', '?/upload']) {
                        paths.push(`/api/requests/x${separator}${climb}${separator}${route}${end}`)
                        paths.push(`/api/uploads/x${separator}${climb}${separator}${route}${end}`)
                        paths.push(`/api/notes/x${separator}${climb}${separator}${route}${end}`)
                    }
                }
            }
        }

        const plain = target.join('/')
        paths.push(
            `//api/${plain}`,
            `/api//${plain}`,
            `/\\api/${plain}`,
            `/api/./${plain}`,
            `/api/${plain}/`,
            `/api/${plain};a`,
            `/api/${plain}#/upload`,
            `/%61pi/${plain}`
        )
    }

    for (const [method, route] of routes) {
        paths.push(`${route}#`, `${route}\\`, `${route}/..`)
    }

    const body = jsonOfSize(64 * KIB + 1)

    for (const path of paths) {
        for (const method of ['POST', 'PATCH']) {
            bodySizes.length = 0
            // Most of these bodies are never read: closing after the answer would reset the sender.
            await send(port, path, body, {
                method,
                headers: {
                    connection: 'keep-alive'
                }
            })
            assert.deepEqual(bodySizes, [], `${method} ${path}`)
        }
    }
})

test('the activity hook records normal requests under the same path as before', async t => {
    const { port, captures, bodySizes } = await startActivityServer(t)
    const cases = [
        ['POST', '/api/items/move?view=list', '/api/items/move', 'moved'],
        ['POST', '/api/trash/bulk-delete/', '/api/trash/bulk-delete', 'deleted'],
        ['POST', '/api/files/bulk-delete', '/api/files/bulk-delete', 'trashed'],
        ['PATCH', `/api/files/${itemId}`, `/api/files/${itemId}`, 'renamed'],
        ['DELETE', `/api/notes/${itemId}?a=/b`, `/api/notes/${itemId}`, 'trashed']
    ]
    const body = JSON.stringify({
        ids: [itemId],
        itemIds: [itemId],
        items: [
            {
                id: itemId,
                type: 'file'
            }
        ]
    })

    for (const [method, url, path, action] of cases) {
        await send(port, url, body, {
            method
        })
        const capture = captures.at(-1)
        assert.equal(capture.path, path)
        assert.equal(capture.action, action)
        assert.equal(capture.owner, ownerId)
        assert.deepEqual(
            capture.targets.map(target => {
                return target.id
            }),
            [itemId]
        )
    }
    assert.equal(bodySizes.length, 3)
})

for (const [name, read] of Object.entries({
    readBody: h3.readBody,
    readShareBody,
    boundedUploadBody: boundedReaders.boundedUploadBody.read,
    readInboxUpload: boundedReaders.readInboxUpload.read
})) {
    for (const startsLate of [false, true]) {
        const moment = startsLate ? 'before' : 'while'

        test(`${name} ends when the client leaves ${moment} the body is read`, async t => {
            let reading
            const started = new Promise(resolve => {
                reading = resolve
            })
            const port = await startServer(t, async event => {
                if (startsLate) {
                    await once(event.node.res, 'close')
                }

                const body = read(event)
                body.catch(() => {})
                reading({
                    body
                })
                await body.catch(() => {})

                return {}
            })
            const { request, response } = openRequest(port, '/api/shared', {
                headers: {
                    'content-type':
                        name === 'readInboxUpload'
                            ? boundedReaders.readInboxUpload.contentType
                            : 'application/json',
                    'content-length': 1000
                }
            })
            response.catch(() => {})
            request.write('{"text":')
            setTimeout(() => {
                request.destroy()
            }, 50)
            const { body } = await started

            assert.equal(await settledWithin(body, 2000), 'rejected')
        })
    }
}

const serverFiles = readdirSync(serverFolder, {
    recursive: true
})
    .map(file => {
        return file.replaceAll('\\', '/')
    })
    .filter(file => {
        return /\.(ts|js|mjs)$/.test(file)
    })

function sourceOf(file) {
    const path = file.split('/').map(encodeURIComponent).join('/')
    return readFileSync(new URL(path, serverFolder), 'utf8')
}

test('the limit is prepared before any other plugin sees the request', () => {
    const plugins = serverFiles
        .filter(file => {
            return file.startsWith('plugins/')
        })
        .sort((first, second) => {
            return first.localeCompare(second)
        })

    assert.equal(plugins[0], 'plugins/00.body-limit.ts')
})

test('only readers with a limit of their own touch the request stream', () => {
    const allowed = [
        'utils/bodyLimit.ts',
        'utils/shareBody.ts'
    ]
    const request = String.raw`\b(?:req|request|incoming)\b\)?`
    const streamReads = new RegExp(
        [
            String.raw`\b(?:getRequestWebStream|toWebRequest)\b`,
            String.raw`\bevent\s*\.\s*(?:web|_requestBody)\b`,
            String.raw`\b(?:const|let|var)\s+\w+(?:\s*:[^=;]+)?\s*=\s*event\.node\.req\s*(?:$|[;,\n])`,
            String.raw`\breq\s*(?::\s*\w+)?\s*\}\s*=\s*event\.node\b`,
            String.raw`${request}\s*[!?]?\.\s*(?:on|once|addListener|pipe|read|iterator|resume)\s*\(`,
            String.raw`\bfor\s+await\s*\([^)]*\bof\s+[^)]*${request}`,
            String.raw`\bpipeline\s*\(\s*[^,]*${request}`,
            String.raw`\bReadable\s*\.\s*toWeb\s*\(\s*[^,)]*${request}`
        ].join('|')
    )
    const readingFiles = serverFiles.filter(file => {
        return streamReads.test(sourceOf(file))
    })
    const samples = [
        "event.node.req.on('data', keep)",
        'for await (const chunk of event.node.req) {',
        'event.node.req.pipe(target)',
        'await pipeline(event.node.req, target)',
        'const stream = getRequestWebStream(event)',
        'const source = event.node.req\n',
        'const { req: source } = event.node',
        'const body = event.web?.request?.body'
    ]

    for (const sample of samples) {
        assert.match(sample, streamReads)
    }
    assert.deepEqual(readingFiles.sort(), allowed)
})
