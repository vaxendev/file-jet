import type { H3Event } from 'h3'

// The path that the router matches. getRequestURL resolves "\", ".." and "#" and can differ.
export function requestPath(event: H3Event) {
    return event.path.replace(/\?[^]*$/, '').replace(/\/$/, '')
}
