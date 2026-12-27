import { throwError } from './error'
import { getQuery, type H3Event } from 'h3'
import type { Prisma } from '~~/src/generated/prisma/client'
import { prisma } from './prisma'
import { isHiddenLocked, protectHiddenRows, requireHiddenUnlock } from './hiddenAccess'
import { libraryFolderScopes } from './hiddenItems'
import { isUuid } from './validation'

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

// Uploading a folder reuses the folders that already have the same names.
export async function protectMergedFolders(
    event: H3Event,
    userId: string,
    rootId: string | null,
    paths: string[][],
    mode: 'default' | 'insensitive',
    db: Prisma.TransactionClient
) {
    if (!(await isHiddenLocked(event, userId, db))) {
        return
    }
    const { hiddenFolders } = await libraryFolderScopes(userId, db)
    if (!hiddenFolders.size) {
        return
    }
    const foundIds = new Map<string, string | null>()
    for (const names of paths) {
        let parentId = rootId
        let path = ''
        for (const name of names) {
            path += `/${name}`
            let folderId = foundIds.get(path)
            if (folderId === undefined) {
                const folder: {
                    id: string
                } | null = await db.folders.findFirst({
                    where: {
                        user_id: userId,
                        parent_folder_id: parentId,
                        name: {
                            equals: name,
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
                folderId = folder?.id ?? null
                foundIds.set(path, folderId)
            }
            if (folderId === null) {
                break
            }
            if (hiddenFolders.has(folderId)) {
                await requireHiddenUnlock(event, userId, db)
            }
            parentId = folderId
        }
    }
}
