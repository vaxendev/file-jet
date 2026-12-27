import { throwError } from './error'
import { getQuery, type H3Event } from 'h3'
import type { Prisma } from '~~/src/generated/prisma/client'
import { prisma } from './prisma'
import { isHiddenLocked, protectHiddenRows, requireHiddenUnlock } from './hiddenAccess'
import { libraryFolderScopes } from './hiddenItems'
import { isUuid } from './validation'
import { escapeLikePattern } from './likePattern'
import type { UploadManifest } from '~~/shared/utils/resumableUpload'

export async function getUploadFolder(event: H3Event, userId: string) {
    const id = getQuery(event).folderId

    if (id === undefined) {
        return null
    }

    if (typeof id !== 'string' || !isUuid(id)) {
        throwError(400, 'Invalid destination folder.')
    }

    const folder = await prisma.folders.findFirst({
        where: {
            id,
            user_id: userId
        },
        select: {
            id: true
        }
    })

    if (!folder) {
        throwError(404, 'Destination folder not found.')
    }

    await protectHiddenRows(event, userId, [
        {
            folderId: folder.id
        }
    ])

    return folder.id
}

type NameMode = 'default' | 'insensitive'

export function manifestFolderPaths(manifest: UploadManifest) {
    return manifest.files.map(file => {
        return file.path.split('/').slice(0, -1)
    })
}

// Remembers each answer, so that uploads into the same folders share the queries.
export function mergedFolderLookup(userId: string, mode: NameMode, db: Prisma.TransactionClient) {
    const foundIds = new Map<string, string | null>()

    return async (parentId: string | null, name: string) => {
        const key = `${parentId}/${name}`
        const knownId = foundIds.get(key)
        if (knownId !== undefined) {
            return knownId
        }
        const folder = await db.folders.findFirst({
            where: {
                user_id: userId,
                parent_folder_id: parentId,
                name: {
                    equals: mode === 'insensitive' ? escapeLikePattern(name) : name,
                    mode
                }
            },
            orderBy: {
                id: 'asc'
            },
            select: {
                id: true
            }
        })
        const folderId = folder?.id ?? null
        foundIds.set(key, folderId)
        return folderId
    }
}

// Uploading a folder reuses the folders that already have the same names.
export async function mergesIntoHiddenFolder(
    rootId: string | null,
    paths: string[][],
    hiddenFolders: Set<string>,
    findMergedFolder: ReturnType<typeof mergedFolderLookup>
) {
    if (!hiddenFolders.size) {
        return false
    }
    for (const names of paths) {
        let parentId = rootId
        for (const name of names) {
            const folderId = await findMergedFolder(parentId, name)
            if (folderId === null) {
                break
            }
            if (hiddenFolders.has(folderId)) {
                return true
            }
            parentId = folderId
        }
    }
    return false
}

export async function protectMergedFolders(
    event: H3Event,
    userId: string,
    rootId: string | null,
    paths: string[][],
    mode: NameMode,
    db: Prisma.TransactionClient
) {
    if (!(await isHiddenLocked(event, userId, db))) {
        return
    }
    const { hiddenFolders } = await libraryFolderScopes(userId, db)
    const findMergedFolder = mergedFolderLookup(userId, mode, db)
    if (await mergesIntoHiddenFolder(rootId, paths, hiddenFolders, findMergedFolder)) {
        await requireHiddenUnlock(event, userId, db)
    }
}
