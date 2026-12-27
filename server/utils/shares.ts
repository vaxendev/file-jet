import { throwError } from './error'
import { getHeader, getRequestURL, getRouterParam, setHeader, type H3Event } from 'h3'
import { prisma } from './prisma'
import { isUuid } from './validation'
import { assertShareAccess, assertShareNotExpired } from './shareSecurity'
import { shareLimitReached, type ShareDownloadLimit } from './shareLimits'
import { protectHiddenRows } from './hiddenAccess'
import { ownedLibraryVisibility, requireVisibleShareTarget } from './hiddenItems'

export function shareState(
    event: H3Event,
    share:
        | ({
              token: string
              password_hash: string | null
              expires_at: Date | null
          } & ShareDownloadLimit)
        | null
) {
    return {
        url: share ? `${getRequestURL(event).origin}/shared/${share.token}` : null,
        hasPassword: !!share?.password_hash,
        expiresAt: share?.expires_at?.toISOString() ?? null,
        isExpired: !!share?.expires_at && share.expires_at.getTime() <= Date.now(),
        maxDownloads: share?.max_downloads ?? null,
        downloadCount: share?.download_count ?? 0,
        isLimitReached: share ? shareLimitReached(share) : false
    }
}

export function assertShareOrigin(event: H3Event) {
    const origin = getHeader(event, 'origin')

    if (origin && origin !== getRequestURL(event).origin) {
        throwError(403, 'Invalid request origin.')
    }
}

export async function getPublicShare(event: H3Event, requirePassword = true) {
    setHeader(event, 'Cache-Control', 'no-store')
    const token = getRouterParam(event, 'token')

    if (!token || !isUuid(token)) {
        throwError(404, 'Shared item not found.')
    }

    const share = await prisma.shared_items.findUnique({
        where: {
            token
        },
        include: {
            users: {
                select: {
                    username: true
                }
            }
        }
    })

    if (!share) {
        throwError(404, 'Shared item not found.')
    }
    await requireVisibleShareTarget(share.user_id, share.item_id, share.item_type)

    if (requirePassword) {
        assertShareAccess(event, share)
    } else {
        assertShareNotExpired(event, share)
    }

    return share
}

export async function requireOwnedShareItem(
    event: H3Event,
    userId: string,
    itemId: unknown,
    itemType: unknown
) {
    if (
        typeof itemId !== 'string' ||
        !isUuid(itemId) ||
        (itemType !== 'file' && itemType !== 'folder' && itemType !== 'note')
    ) {
        throwError(400, 'Invalid shared item.')
    }

    const item = await ownedLibraryVisibility(userId, itemId, itemType)

    if (!item) {
        throwError(404, 'Item not found.')
    }

    await protectHiddenRows(event, userId, [item])

    return {
        itemId,
        itemType
    }
}
