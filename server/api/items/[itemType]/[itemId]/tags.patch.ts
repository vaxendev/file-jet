import { prisma } from '~~/server/utils/prisma'
import { inboxOwner, inboxParam } from '~~/server/utils/inbox'
import { lockStorageUser } from '~~/server/utils/storage'
import { assertShareOrigin } from '~~/server/utils/shares'
import { readShareBody } from '~~/server/utils/shareBody'
import { protectHiddenRows } from '~~/server/utils/hiddenAccess'
import { ownedLibraryVisibility } from '~~/server/utils/hiddenItems'
import { throwError } from '~~/server/utils/error'
import { parseTags } from '~~/shared/utils/tags'
export default defineEventHandler(async event => {
    assertShareOrigin(event)
    const userId = inboxOwner(event)
    const id = inboxParam(event, 'itemId')
    const type = getRouterParam(event, 'itemType')

    if (type !== 'file' && type !== 'folder' && type !== 'note') {
        throwError(400, 'Invalid item type.')
    }
    enforceRateLimit(event, `tags:${userId}`, 60, 60000)
    let tags: string[]
    try {
        tags = parseTags((await readShareBody(event)).tags)
    } catch (error) {
        throwError(400, (error as Error).message)
    }
    await prisma.$transaction(async tx => {
        await lockStorageUser(tx, userId)
        const item = await ownedLibraryVisibility(userId, id, type, tx)
        if (!item) {
            throwError(404, 'Item not found.')
        }
        await protectHiddenRows(event, userId, [item], tx)
        const where = {
            id,
            user_id: userId
        }
        const data = {
            tags
        }

        let result
        if (type === 'file') {
            result = await tx.files.updateMany({
                where,
                data
            })
        } else if (type === 'folder') {
            result = await tx.folders.updateMany({
                where,
                data
            })
        } else {
            result = await tx.notes.updateMany({
                where,
                data
            })
        }
        if (result.count !== 1) {
            throwError(404, 'Item not found.')
        }
    })
    return {
        tags
    }
})
