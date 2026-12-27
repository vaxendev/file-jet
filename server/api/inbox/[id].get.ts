import { prisma } from '~~/server/utils/prisma'
import {
    inboxOwner,
    inboxParam,
    fileRequestView,
    hiddenInboxUploads
} from '~~/server/utils/inbox'
import { isHiddenLocked } from '~~/server/utils/hiddenAccess'
import { findHiddenItems } from '~~/server/utils/hiddenItems'
import { throwError } from '~~/server/utils/error'

export default defineEventHandler(async event => {
    const userId = inboxOwner(event)
    const id = inboxParam(event, 'id')
    const request = await prisma.file_requests.findFirst({
        where: {
            id,
            user_id: userId
        }
    })
    if (!request) {
        throwError(404, 'Inbox not found.')
    }
    const [uploads, folder] = await Promise.all([
        prisma.request_uploads.findMany({
            where: {
                request_id: id,
                request: {
                    user_id: userId
                }
            },
            orderBy: [
                {
                    created_at: 'desc'
                },
                {
                    id: 'desc'
                }
            ],
            take: 1000
        }),
        request.folder_id
            ? prisma.folders.findFirst({
                  where: {
                      id: request.folder_id,
                      user_id: userId
                  },
                  select: {
                      name: true
                  }
              })
            : Promise.resolve(null)
    ])
    const hidden = (await isHiddenLocked(event, userId)) ? await findHiddenItems(userId) : null
    const folderHidden =
        hidden?.folders.some(item => {
            return item.id === request.folder_id
        }) ?? false
    const approvedUploads = uploads.filter(item => {
        return item.status === 'approved'
    })
    const hiddenUploads = new Set(hidden ? hiddenInboxUploads(approvedUploads, hidden) : [])
    const listedUploads = uploads.filter(item => {
        return !hiddenUploads.has(item)
    })
    return {
        hiddenOmitted: folderHidden || hiddenUploads.size > 0,
        request: fileRequestView(
            event,
            request,
            folder?.name,
            uploads.filter(item => {
                return item.status === 'pending'
            }).length,
            folderHidden
        ),
        uploads: listedUploads.map(item => {
            return {
                id: item.id,
                requestId: id,
                requestTitle: request.title,
                fileId: item.file_id,
                name: item.name,
                senderName: item.sender_name,
                senderNote: item.sender_note,
                size: item.size.toString(),
                createdAt: item.created_at.toISOString(),
                status: item.status,
                reviewedAt: item.reviewed_at?.toISOString() ?? null,
                mimeType: item.mime_type
            }
        })
    }
})
