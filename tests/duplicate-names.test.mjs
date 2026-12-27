import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startUploads } from './helpers/resumable-uploads.mjs'
import { startRoutes } from './helpers/route-server.mjs'

const parentId = 'abcdef00-0000-4000-8000-000000000001'
const renamedId = 'abcdef00-0000-4000-8000-000000000002'

const uploadStubs = {
    'server/utils/fileSecurity.ts': {
        async scanUploadParts() {
            return new Map()
        }
    },
    'server/utils/files.ts': {
        getFileParts(parts) {
            return parts.filter(part => {
                return part.filename
            })
        },
        getTotalUploadSize() {
            return 1n
        },
        async saveFileToStorage() {
            return {
                storageKey: 'unit-test/part'
            }
        }
    }
}

async function sendForm(server, url, path) {
    const form = new FormData()
    form.append('files', new Blob(['a']), path.split('/').at(-1))
    form.append('paths', path)
    const request = new Request('http://localhost', {
        method: 'post',
        body: form
    })
    const body = Buffer.from(await request.arrayBuffer()).toString('latin1')

    return server.locked('post', url, body, {
        'content-type': request.headers.get('content-type')
    })
}

async function completeUpload(t, kind, rows, path) {
    const { locked, sessions, complete } = await startUploads(t, kind, rows, [[path]])

    return complete(locked, sessions[0])
}

function existingFile(name, folder_id = null) {
    return {
        files: [
            {
                name,
                original_name: name,
                folder_id
            }
        ]
    }
}

const parentFolder = {
    id: parentId,
    name: 'Parent'
}

const actions = {
    async 'creating a folder'(t, existing, name) {
        const { locked } = await startRoutes(t, {
            rows: {
                folders: [
                    {
                        name: existing
                    }
                ]
            },
            routes: ['folders/index.post.ts'],
            stubs: uploadStubs
        })

        return locked('post', '/api/folders', {
            name
        })
    },
    async 'renaming a folder'(t, existing, name) {
        const { locked } = await startRoutes(t, {
            rows: {
                folders: [
                    {
                        name: existing
                    },
                    {
                        id: renamedId,
                        name: 'Old'
                    }
                ]
            },
            routes: ['folders/[folderId].patch.ts']
        })

        return locked('patch', `/api/folders/${renamedId}`, {
            newName: name
        })
    },
    async 'uploading a file'(t, existing, name) {
        const server = await startRoutes(t, {
            rows: existingFile(existing),
            routes: ['files/index.post.ts'],
            stubs: uploadStubs
        })

        return sendForm(server, '/api/files', name)
    },
    async 'uploading a folder with a file'(t, existing, name) {
        const server = await startRoutes(t, {
            rows: {
                folders: [parentFolder],
                ...existingFile(existing, parentId)
            },
            routes: ['folders/index.post.ts'],
            stubs: uploadStubs
        })

        return sendForm(server, '/api/folders', `Parent/${name}`)
    },
    'completing a file upload'(t, existing, name) {
        return completeUpload(t, 'files', existingFile(existing), name)
    },
    'completing a folder upload with a file'(t, existing, name) {
        const rows = {
            folders: [parentFolder],
            ...existingFile(existing, parentId)
        }

        return completeUpload(t, 'folders', rows, `Parent/${name}`)
    },
    'completing a note upload'(t, existing, name) {
        const rows = {
            notes: [
                {
                    title: existing.replace(/\.txt$/, '')
                }
            ]
        }

        return completeUpload(t, 'notes', rows, name)
    }
}

for (const [action, run] of Object.entries(actions)) {
    test(`${action}: other characters are another name`, async t => {
        for (const [existing, name] of [
            ['x-y.txt', 'x_y.txt'],
            ['100 items.txt', '100%.txt']
        ]) {
            const { status, json } = await run(t, existing, name)
            assert.ok([200, 201].includes(status), `${name}: ${status} ${json.message}`)
        }
    })

    test(`${action}: another letter case is the same name`, async t => {
        const { status, json } = await run(t, 'X_Y.txt', 'x_y.txt')
        assert.equal(status, 409)
        assert.match(json.message, /already exists/)
    })
}
