import { prisma } from '~~/server/utils/prisma'
import { inboxOwner, fileRequestView } from '~~/server/utils/inbox'
import { isHiddenLocked } from '~~/server/utils/hiddenAccess'
import { findHiddenFolders, libraryFolderScopes } from '~~/server/utils/hiddenItems'

export default defineEventHandler(async event => {
    const userId = inboxOwner(event)
    const [requests, { folders, hiddenFolders }] = await Promise.all([
        prisma.file_requests.findMany({
            where: {
                user_id: userId
            },
            orderBy: {
                created_at: 'desc'
            },
            include: {
                _count: {
                    select: {
                        uploads: {
                            where: {
                                status: 'pending'
                            }
                        }
                    }
                }
            }
        }),
        libraryFolderScopes(userId)
    ])
    const names = new Map(
        folders.map(folder => {
            return [folder.id, folder.name]
        })
    )
    // A destination that is not in the library may be hidden in the trash.
    const mayHideFolder = requests.some(({ folder_id }) => {
        return folder_id !== null && (hiddenFolders.has(folder_id) || !names.has(folder_id))
    })
    const lockedFolders =
        mayHideFolder && (await isHiddenLocked(event, userId))
            ? await findHiddenFolders(userId)
            : []
    const lockedFolderIds = new Set(
        lockedFolders.map(folder => {
            return folder.id
        })
    )
    const isLockedFolder = (folderId: string | null) => {
        return folderId !== null && lockedFolderIds.has(folderId)
    }
    return {
        hiddenOmitted: requests.some(item => {
            return isLockedFolder(item.folder_id)
        }),
        requests: requests.map(item => {
            return fileRequestView(
                event,
                item,
                item.folder_id ? names.get(item.folder_id) : undefined,
                item._count.uploads,
                isLockedFolder(item.folder_id)
            )
        })
    }
})
