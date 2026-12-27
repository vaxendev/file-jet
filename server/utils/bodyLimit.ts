import type { IncomingMessage } from 'node:http'
import type { H3Event } from 'h3'
import { throwError } from './error'

const KIB = 1024
const MIB = 1024 * KIB
const DEFAULT_LIMIT = 64 * KIB
const DISCARD_TIME = 30 * 1000

// h3's internal cache key: its readers take the body from here instead of reading the request.
const h3RawBody = Symbol.for('h3RawBody')

interface Route {
    method: string
    path: RegExp
}

const routeLimits = [
    {
        method: 'POST',
        path: /^\/api\/auth\/login$/,
        limit: 8 * KIB
    },
    {
        method: 'PATCH',
        path: /^\/api\/users\/@me(\/password)?$/,
        limit: 8 * KIB
    },
    {
        method: 'PATCH',
        path: /^\/api\/(files|folders)\/[^/]+$/,
        limit: 8 * KIB
    },
    {
        method: 'POST',
        path: /^\/api\/notes(\/offline-sync)?$/,
        limit: 16 * MIB
    },
    {
        method: 'PATCH',
        path: /^\/api\/notes\/[^/]+$/,
        limit: 16 * MIB
    },
    {
        method: 'POST',
        path: /^\/api\/notes\/upload$/,
        limit: 51 * MIB
    },
    {
        method: 'POST',
        path: /^\/api\/files$/,
        limit: 100 * MIB
    }
]

// These routes read the request stream themselves and stop at their own limit.
const selfLimitedRoutes = [
    {
        method: 'POST',
        path: /^\/api\/uploads$/
    },
    {
        method: 'PUT',
        path: /^\/api\/uploads\/[^/]+\/[^/]+$/
    },
    {
        method: 'POST',
        path: /^\/api\/requests\/[^/]+\/upload$/
    }
]

export function requestBodyLimit(method: string, path: string, contentType = ''): number | null {
    // The router also drops the query string and one trailing slash, and is case-sensitive.
    const pathname = path.replace(/\?[^]*$/, '').replace(/\/$/, '')
    const matches = (route: Route) => {
        return route.method === method && route.path.test(pathname)
    }

    if (selfLimitedRoutes.some(matches)) {
        return null
    }

    if (method === 'POST' && pathname === '/api/folders') {
        return contentType.startsWith('multipart/form-data') ? 100 * MIB : 8 * KIB
    }

    return routeLimits.find(matches)?.limit ?? DEFAULT_LIMIT
}

function hasBody(request: IncomingMessage) {
    const { 'content-length': length, 'transfer-encoding': encoding } = request.headers

    return Number(length) > 0 || /\bchunked\b/i.test(encoding ?? '')
}

function refuseBody({ req: request, res: response }: H3Event['node']): never {
    // Closing at once resets the connection before a sending client has read the answer.
    response.setHeader('Connection', 'keep-alive')

    const timer = setTimeout(() => {
        request.destroy()
    }, DISCARD_TIME)
    timer.unref()

    request.once('close', () => {
        clearTimeout(timer)
    })
    request.resume()

    throwError(413, 'Request body is too large.')
}

async function readLimitedBody(node: H3Event['node'], limit: number) {
    const request = node.req

    if (Number(request.headers['content-length']) > limit) {
        refuseBody(node)
    }

    const chunks: Buffer[] = []
    const received = request.iterator({
        destroyOnReturn: false
    })
    let size = 0

    for await (const chunk of received) {
        size += chunk.length

        if (size > limit) {
            break
        }

        chunks.push(chunk)
    }

    if (size > limit) {
        refuseBody(node)
    }

    return Buffer.concat(chunks)
}

export function limitRequestBody(event: H3Event) {
    const request = event.node.req

    if ('__unenv__' in request || !hasBody(request)) {
        return
    }

    const limit = requestBodyLimit(event.method, event.path, request.headers['content-type'])

    if (limit === null) {
        return
    }

    let body: Promise<Buffer> | undefined

    Object.defineProperty(request, h3RawBody, {
        get() {
            body ??= readLimitedBody(event.node, limit)
            return body
        }
    })
}
