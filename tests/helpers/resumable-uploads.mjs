import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startRoutes } from './route-server.mjs'

// Prepares complete uploads whose parts wait in a temporary folder.
export async function startUploads(t, kind, rows, uploads) {
    const folder = mkdtempSync(join(tmpdir(), 'filejet-upload-'))
    t.after(() => {
        rmSync(folder, {
            recursive: true
        })
    })
    const storagePath = key => {
        return join(folder, key)
    }
    const key = randomUUID() + randomUUID()
    const sessions = uploads.map(() => {
        return randomUUID()
    })
    const context = await startRoutes(t, {
        withActivity: true,
        rows: {
            ...rows,
            upload_sessions: uploads.map((paths, index) => {
                return {
                    id: sessions[index],
                    access_hash: createHash('sha256').update(key).digest('hex'),
                    manifest: {
                        kind,
                        folderId: null,
                        files: paths.map(path => {
                            return {
                                path,
                                name: path.split('/').at(-1),
                                type: 'text/plain',
                                size: 1,
                                hashes: []
                            }
                        })
                    },
                    offsets: paths.map(() => {
                        return 1
                    }),
                    total_size: BigInt(paths.length),
                    created_at: new Date(0),
                    expires_at: new Date(Date.now() + 60000)
                }
            })
        },
        routes: ['uploads/[id]/complete.post.ts'],
        stubs: {
            'server/utils/files.ts': {
                storagePath
            },
            'server/utils/clamav.ts': {
                async scanClamPath() {}
            },
            'server/utils/fileSecurity.ts': {
                async scanStoredFile() {},
                requireCleanScan() {}
            }
        }
    })

    for (const [index, paths] of uploads.entries()) {
        const parts = storagePath(`.uploads/${sessions[index]}`)
        mkdirSync(parts, {
            recursive: true
        })

        for (const part of paths.keys()) {
            writeFileSync(join(parts, String(part)), 'a')
        }
    }

    return {
        ...context,
        sessions,
        complete(send, id) {
            return send('post', `/api/uploads/${id}/complete`, undefined, {
                'upload-key': key
            })
        }
    }
}

export function startFolderUploads(t, rows, uploads) {
    return startUploads(t, 'folders', rows, uploads)
}
