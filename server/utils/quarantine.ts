import type { H3Event } from 'h3'
import type { Prisma } from '~~/src/generated/prisma/client'
import { prisma } from './prisma'
import { isHiddenLocked, requireHiddenUnlock } from './hiddenAccess'
import { findHiddenItems, type HiddenItems } from './hiddenItems'
import { manifestFolderPaths, mergedFolderLookup, mergesIntoHiddenFolder } from './uploadFolder'
import { throwError } from './error'
import { isUuid } from './validation'
import type { UploadManifest } from '~~/shared/utils/resumableUpload'
import type { QuarantineEntry, QuarantinePage } from '~~/shared/types/quarantine'

export function quarantineKey(id: string | undefined, userId: string) {
    if (!id || id.length > 1024 || !/^[\w-]+$/.test(id)) {
        throwError(400, 'Invalid quarantine item.')
    }
    const key = Buffer.from(id, 'base64url').toString('utf8')
    if (Buffer.from(key).toString('base64url') !== id || !key.startsWith(userId + '/')) {
        throwError(404, 'Quarantine item not found.')
    }
    return key
}
export function stagedReference(userId: string, key: string) {
    const match = new RegExp(`^${userId}/([0-9a-f-]{36})-(\\d+)$`, 'i').exec(key)
    if (!match) {
        return null
    }

    const [, id = '', rawIndex] = match
    const index = Number(rawIndex)

    if (!isUuid(id) || !Number.isSafeInteger(index)) {
        return null
    }

    return {
        id,
        index
    }
}
export async function ownedQuarantineRecord(userId: string, id: string | undefined) {
    const storage_key = quarantineKey(id, userId)
    const record = await prisma.file_scans.findFirst({
        where: {
            storage_key,
            user_id: userId
        }
    })
    if (!record) {
        throwError(404, 'Quarantine item not found.')
    }
    return record
}

function hiddenItemIds({ files, trash }: HiddenItems) {
    return [
        ...files.map(file => {
            return file.id
        }),
        ...trash.map(item => {
            return item.item_id
        })
    ]
}

async function hiddenStorageKeys(userId: string, hidden: HiddenItems) {
    const versions = await prisma.file_versions.findMany({
        where: {
            user_id: userId,
            file_id: {
                in: hiddenItemIds(hidden)
            }
        },
        select: {
            storage_key: true
        }
    })
    return new Set(
        [...hidden.files, ...hidden.trash, ...versions].map(item => {
            return item.storage_key
        })
    )
}

async function hiddenUploadIds(userId: string, hidden: HiddenItems, uploadIds: string[]) {
    const uploads = await prisma.upload_sessions.findMany({
        where: {
            user_id: userId,
            id: {
                in: uploadIds
            }
        },
        select: {
            id: true,
            manifest: true,
            result: true
        }
    })
    const hiddenFolders = new Set(
        hidden.folders.map(folder => {
            return folder.id
        })
    )
    const hiddenTargets = new Set([...hiddenFolders, ...hiddenItemIds(hidden)])
    const findMergedFolder = mergedFolderLookup(userId, 'insensitive', prisma)
    const hiddenUploads = new Set<string>()
    for (const upload of uploads) {
        const manifest = upload.manifest as unknown as UploadManifest
        const { kind, folderId, replaceFileId } = manifest
        // The destination of an inbox upload is chosen when it is approved.
        if (upload.result || kind === 'inbox') {
            continue
        }
        const hasHiddenTarget = [folderId, replaceFileId].some(id => {
            return id && hiddenTargets.has(id.toLowerCase())
        })
        if (
            hasHiddenTarget ||
            (kind === 'folders' &&
                (await mergesIntoHiddenFolder(
                    folderId,
                    manifestFolderPaths(manifest),
                    hiddenFolders,
                    findMergedFolder
                )))
        ) {
            hiddenUploads.add(upload.id)
        }
    }
    return hiddenUploads
}

async function hiddenRecordKeys(userId: string, where: Prisma.file_scansWhereInput) {
    const hidden = await findHiddenItems(userId)
    if (!hidden.folders.length && !hidden.files.length && !hidden.trash.length) {
        return []
    }
    const records = await prisma.file_scans.findMany({
        where: {
            ...where,
            user_id: userId
        },
        select: {
            storage_key: true
        }
    })
    const uploadIds = records.flatMap(record => {
        return stagedReference(userId, record.storage_key)?.id ?? []
    })
    const [hiddenKeys, hiddenUploads] = await Promise.all([
        hiddenStorageKeys(userId, hidden),
        hiddenUploadIds(userId, hidden, uploadIds)
    ])
    return records
        .map(record => {
            return record.storage_key
        })
        .filter(key => {
            const uploadId = stagedReference(userId, key)?.id
            return hiddenKeys.has(key) || (uploadId !== undefined && hiddenUploads.has(uploadId))
        })
}

export async function isHiddenRecord(userId: string, storageKey: string) {
    const hiddenKeys = await hiddenRecordKeys(userId, {
        storage_key: storageKey
    })
    return hiddenKeys.length > 0
}

export async function protectQuarantineRecord(event: H3Event, userId: string, storageKey: string) {
    if (!(await isHiddenLocked(event, userId))) {
        return
    }
    if (await isHiddenRecord(userId, storageKey)) {
        await requireHiddenUnlock(event, userId)
    }
}

export async function listQuarantine(
    event: H3Event,
    userId: string,
    status: 'infected' | 'error',
    cursor?: string
): Promise<QuarantinePage> {
    const after = cursor ? quarantineKey(cursor, userId) : undefined
    const hiddenKeys = (await isHiddenLocked(event, userId))
        ? await hiddenRecordKeys(userId, {
              status
          })
        : []
    const records = await prisma.file_scans.findMany({
        where: {
            user_id: userId,
            status,
            storage_key: {
                gt: after,
                notIn: hiddenKeys
            }
        },
        orderBy: {
            storage_key: 'asc'
        },
        take: 51
    })
    const page = records.slice(0, 50)
    const keys = page.map(record => {
        return record.storage_key
    })

    const sessionIds = page.flatMap(record => {
        const ref = stagedReference(userId, record.storage_key)
        return ref ? [ref.id] : []
    })
    const [files, versions, incoming, trash, sessions] = await Promise.all([
        prisma.files.findMany({
            where: {
                user_id: userId,
                storage_key: {
                    in: keys
                }
            }
        }),
        prisma.file_versions.findMany({
            where: {
                user_id: userId,
                storage_key: {
                    in: keys
                }
            }
        }),
        prisma.request_uploads.findMany({
            where: {
                request: {
                    user_id: userId
                },
                status: 'pending',
                storage_key: {
                    in: keys
                }
            },
            include: {
                request: {
                    select: {
                        title: true
                    }
                }
            }
        }),
        prisma.trash.findMany({
            where: {
                user_id: userId,
                item_type: 'file',
                storage_key: {
                    in: keys
                }
            }
        }),
        prisma.upload_sessions.findMany({
            where: {
                user_id: userId,
                id: {
                    in: sessionIds
                }
            }
        })
    ])
    const items: QuarantineEntry[] = []
    for (const record of page) {
        const id = Buffer.from(record.storage_key).toString('base64url')
        const base = {
            id,
            status: record.status as 'infected' | 'error',
            threat: record.threat,
            message: record.message,
            checkedAt: record.checked_at?.toISOString() ?? null
        }
        const file = files.find(row => {
            return row.storage_key === record.storage_key
        })
        const version = versions.find(row => {
            return row.storage_key === record.storage_key
        })
        const inbox = incoming.find(row => {
            return row.storage_key === record.storage_key
        })
        const deleted = trash.find(row => {
            return row.storage_key === record.storage_key
        })
        if (file) {
            items.push({
                ...base,
                name: file.original_name,
                kind: 'file',
                location: 'Files',
                size: file.size.toString(),
                href: `/files/${file.id}`,
                deleteUrl: `/api/files/${file.id}`,
                deleteLabel: 'Move to trash'
            })
        } else if (version) {
            items.push({
                ...base,
                name: version.name,
                kind: 'version',
                location: `Saved version v${version.revision}`,
                size: version.size.toString(),
                href: files.some(row => {
                    return row.id === version.file_id
                })
                    ? `/files/${version.file_id}`
                    : null,
                deleteUrl: `/api/files/${version.file_id}/versions/${version.id}`,
                deleteLabel: 'Delete version'
            })
        } else if (inbox) {
            items.push({
                ...base,
                name: inbox.name,
                kind: 'inbox',
                location: `Inbox · ${inbox.request.title}`,
                size: inbox.size.toString(),
                href: `/inbox/${inbox.request_id}`,
                deleteUrl: `/api/inbox/${inbox.request_id}/uploads/${inbox.id}/reject`,
                deleteLabel: 'Reject file'
            })
        } else if (deleted) {
            items.push({
                ...base,
                name: deleted.original_name ?? deleted.name ?? 'Deleted file',
                kind: 'trash',
                location: 'Trash',
                size: (deleted.size ?? 0n).toString(),
                href: '/trash',
                deleteUrl: `/api/trash/${deleted.id}`,
                deleteLabel: 'Delete permanently'
            })
        } else {
            const ref = stagedReference(userId, record.storage_key)
            const session = sessions.find(row => {
                return row.id === ref?.id && !row.result
            })

            const manifest = session?.manifest as unknown as UploadManifest | undefined
            const part = ref && manifest?.files[ref.index]
            if (part) {
                items.push({
                    ...base,
                    name: part.name,
                    kind: 'upload',
                    location: 'Blocked unfinished upload',
                    size: String(part.size),
                    href: null,
                    deleteUrl: `/api/quarantine/${id}`,
                    deleteLabel: 'Discard upload'
                })
            }
        }
    }
    const last = page.at(-1)

    return {
        hiddenOmitted: hiddenKeys.length > 0,
        items,
        nextCursor:
            records.length > 50 && last ? Buffer.from(last.storage_key).toString('base64url') : null
    }
}
