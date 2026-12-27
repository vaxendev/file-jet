import assert from 'node:assert/strict'
import http from 'node:http'
import { test } from 'node:test'
import { listen } from './helpers/listen.mjs'

test('a test server skips the ports that fetch refuses', async t => {
    const server = http.createServer((request, response) => {
        response.end('ok')
    })
    const address = server.address.bind(server)
    const reportedPorts = [6000, 10080]
    t.mock.method(server, 'address', () => {
        return {
            ...address(),
            port: reportedPorts.shift() ?? address().port
        }
    })
    t.after(() => {
        server.closeAllConnections()
        server.close()
    })

    await listen(server)
    const { port } = server.address()
    assert.equal(port, address().port)

    const response = await fetch(`http://127.0.0.1:${port}`)
    assert.equal(await response.text(), 'ok')
})
