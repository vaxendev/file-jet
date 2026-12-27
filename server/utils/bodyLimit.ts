import type { IncomingMessage } from 'node:http'
import type { H3Event } from 'h3'
import { throwError } from './error'
import { requestPath } from './requestPath'

const KIB = 1024
const MIB = 1024 * KIB
const DEFAULT_LIMIT = 64 * KIB
const DISCARD_TIME = 30 * 1000

// h3's internal cache key: its readers take the body from here instead of reading the request.
const h3RawBody = Symbol.for('h3RawBody')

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

export function requestBodyLimit(method: string, path: string, contentType = '') {
    if (method === 'POST' && path === '/api/folders') {
        return contentType.startsWith('multipart/form-data') ? 100 * MIB : 8 * KIB
    }

    const route = routeLimits.find(candidate => {
        return candidate.method === method && candidate.path.test(path)
    })

    return route?.limit ?? DEFAULT_LIMIT
}

function hasBody(request: IncomingMessage) {
    const { 'content-length': length, 'transfer-encoding': encoding } = request.headers

    return Number(length) > 0 || /\bchunked\b/i.test(encoding ?? '')
}

function discardBody({ req: request, res: response }: H3Event['node']) {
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
}

export async function readLimitedBody(event: H3Event, limit: number, refuse: () => never) {
    const request = event.node.req

    if (Number(request.headers['content-length']) > limit) {
        discardBody(event.node)
        refuse()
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
        discardBody(event.node)
        refuse()
    }

    return Buffer.concat(chunks)
}

export function limitRequestBody(event: H3Event) {
    const request = event.node.req

    if ('__unenv__' in request || !hasBody(request)) {
        return
    }

    const contentType = request.headers['content-type']
    const limit = requestBodyLimit(event.method, requestPath(event), contentType)
    let body: Promise<Buffer> | undefined

    // Routes with a limit of their own call readLimitedBody, which does not use this property.
    Object.defineProperty(request, h3RawBody, {
        get() {
            body ??= readLimitedBody(event, limit, () => {
                throwError(413, 'Request body is too large.')
            })
            return body
        }
    })
}
