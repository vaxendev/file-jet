import { getRouterParam, getRequestURL, setHeader, type H3Event } from 'h3'
import { prisma } from './prisma'
import { getAuthSession } from './auth'
import { throwError } from './error'
import { isUuid } from './validation'
import { assertRequestOpen } from './inboxValidation'
import type { HiddenItems } from './hiddenItems'
import type { file_requests, Prisma } from '~~/src/generated/prisma/client'
import type { FileRequestItem } from '~~/shared/types/inbox'

export function inboxOwner(event: H3Event) {
    setHeader(event, 'Cache-Control', 'no-store')
    const session = getAuthSession(event)
    if (!session) {
        throwError(401, 'You need to be logged in.')
    }
    return session.userId
}

export function inboxParam(event: H3Event, name: string) {
    const value = getRouterParam(event, name)
    if (!value || !isUuid(value)) {
        throwError(404, 'File request not found.')
    }
    return value
}

export async function publicFileRequest(event: H3Event) {
    setHeader(event, 'Cache-Control', 'no-store')
    setHeader(event, 'X-Robots-Tag', 'noindex, nofollow')
    const request = await prisma.file_requests.findUnique({
        where: {
            token: inboxParam(event, 'token')
        }
    })
    if (!request) {
        throwError(404, 'File request not found.')
    }
    assertRequestOpen(request)
    return request
}

type HiddenFiles = Pick<HiddenItems, 'files' | 'trash'>

interface ApprovedUpload {
    file_id: string | null
    name: string
    size: bigint
}

export function hiddenInboxUploads<Upload extends ApprovedUpload>(
    uploads: Upload[],
    hidden: HiddenFiles
) {
    const fileIds = new Set(
        hidden.files.map(file => {
            return file.id
        })
    )
    // Moving a file to the trash cuts the link, only its name and size are left.
    const contents = new Set(
        [...hidden.files, ...hidden.trash].map(file => {
            return `${file.size}/${file.original_name}`
        })
    )
    return uploads.filter(upload => {
        return upload.file_id
            ? fileIds.has(upload.file_id)
            : contents.has(`${upload.size}/${upload.name}`)
    })
}

export async function findHiddenInboxUploads(
    userId: string,
    hidden: HiddenFiles,
    db: Prisma.TransactionClient = prisma
) {
    if (!hidden.files.length && !hidden.trash.length) {
        return []
    }
    const uploads = await db.request_uploads.findMany({
        where: {
            request: {
                user_id: userId
            },
            status: 'approved',
            OR: [
                {
                    file_id: null
                },
                {
                    file_id: {
                        in: hidden.files.map(file => {
                            return file.id
                        })
                    }
                }
            ]
        },
        select: {
            request_id: true,
            file_id: true,
            name: true,
            size: true
        }
    })
    return hiddenInboxUploads(uploads, hidden)
}

export function fileRequestUrl(event: H3Event, token: string) {
    return `${getRequestURL(event).origin}/request/${token}`
}

export function fileRequestView(
    event: H3Event,
    item: file_requests,
    folderName?: string,
    pendingCount = 0,
    folderHidden = false
): FileRequestItem {
    let shownFolderName: string | null = 'Files (root)'

    if (folderHidden) {
        shownFolderName = null
    } else if (item.folder_id) {
        shownFolderName = folderName ?? 'Unavailable folder'
    }

    return {
        id: item.id,
        title: item.title,
        description: item.description,
        folderId: item.folder_id,
        folderName: shownFolderName,
        folderHidden,
        url: fileRequestUrl(event, item.token),
        isOpen: item.is_open,
        isAvailable: true,
        expiresAt: item.expires_at?.toISOString() ?? null,
        maxFileSize: item.max_file_size,
        maxFiles: item.max_files,
        receivedCount: item.received_count,
        createdAt: item.created_at.toISOString(),
        pendingCount
    }
}
