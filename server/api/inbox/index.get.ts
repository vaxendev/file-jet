import { prisma } from '~~/server/utils/prisma'
import { inboxOwner, fileRequestView } from '~~/server/utils/inbox'
import { isHiddenLocked } from '~~/server/utils/hiddenAccess'
import { libraryFolderScopes } from '~~/server/utils/hiddenItems'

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
    const hasHiddenFolder = requests.some(item => {
        return item.folder_id !== null && hiddenFolders.has(item.folder_id)
    })
    const hiddenOmitted = hasHiddenFolder && (await isHiddenLocked(event, userId))
    return {
        hiddenOmitted,
        requests: requests.map(item => {
            return fileRequestView(
                event,
                item,
                item.folder_id ? names.get(item.folder_id) : undefined,
                item._count.uploads,
                hiddenOmitted && item.folder_id !== null && hiddenFolders.has(item.folder_id)
            )
        })
    }
})
