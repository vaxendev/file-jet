import { once } from 'node:events'
import http from 'node:http'
import * as h3 from 'h3'
import { memoryPrisma, ownerId } from './memory-prisma.mjs'
import { loadSource } from './source-module.mjs'

process.env.AUTH_SECRET = 'unit-test-secret-that-is-long-enough'

// Runs real route files on a local port. Only the session, the database, the rate limit
// and the virus scanner are replaced.
export async function startRoutes(t, { rows, routes, withActivity = false, stubs = {} }) {
    const database = memoryPrisma(rows)
    const enforceRateLimit = () => {}
    const { default: ignored, ...helpers } = h3
    const options = {
        stubs: {
            h3,
            'server/utils/prisma.ts': {
                prisma: database.prisma
            },
            'server/utils/auth.ts': {
                SESSION_COOKIE: 'filejet_session',
                getAuthSession() {
                    return {
                        userId: ownerId
                    }
                }
            },
            'server/utils/rateLimit.ts': {
                enforceRateLimit
            },
            ...stubs
        },
        globals: {
            ...helpers,
            enforceRateLimit,
            defineNitroPlugin(plugin) {
                return plugin
            }
        }
    }
    const router = h3.createRouter({
        preemptive: true
    })

    for (const file of routes) {
        const [, name, method] = /^(.*)\.(\w+)\.ts$/.exec(file)
        const path = `/api/${name.replace(/\/index$/, '').replace(/\[(\w+)\]/g, ':$1')}`
        router[method](path, loadSource(`server/api/${file}`, options).default)
    }

    const { unlockHidden } = loadSource('server/utils/hiddenAccess.ts', options)
    router.get(
        '/unlock',
        h3.eventHandler(event => {
            unlockHidden(event, 'a-hash')

            return {}
        })
    )
    const hooks = {}

    if (withActivity) {
        loadSource('server/plugins/activity.ts', options).default({
            hooks: {
                hook(name, run) {
                    hooks[name] = run
                }
            }
        })
    }

    const app = h3.createApp({
        onRequest: hooks.request,
        onBeforeResponse: hooks.beforeResponse,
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
    app.use('/', router.handler)
    const server = http.createServer(h3.toNodeListener(app))
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => {
        server.closeAllConnections()
        server.close()
    })

    const request = async (method, path, body, headers = {}) => {
        const isJson = typeof body === 'object'
        const sentHeaders = new Headers(headers)

        if (isJson) {
            sentHeaders.set('content-type', 'application/json')
        }

        const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
            method: method.toUpperCase(),
            headers: sentHeaders,
            body: isJson ? JSON.stringify(body) : body
        })
        const text = await response.text()

        return {
            status: response.status,
            headers: response.headers,
            json: text ? JSON.parse(text) : null
        }
    }
    const { headers } = await request('get', '/unlock')
    const cookie = headers.get('set-cookie').split(';')[0]
    database.calls.length = 0

    return {
        ...database,
        options,
        locked: request,
        unlocked(method, path, body, extra) {
            return request(method, path, body, {
                ...extra,
                cookie
            })
        }
    }
}
