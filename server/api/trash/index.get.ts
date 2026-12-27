import { prisma } from '~~/server/utils/prisma'
import { getAuthSession } from '~~/server/utils/auth'
import { throwError } from '~~/server/utils/error'
import { isHiddenLocked } from '~~/server/utils/hiddenAccess'
import { hiddenTrashRows } from '~~/server/utils/hiddenItems'

export default defineEventHandler(async event => {
    try {
        const session = getAuthSession(event)

        if (!session) {
            throwError(401, 'You need to be logged in.')
        }

        const items = await prisma.trash.findMany({
            where: {
                user_id: session.userId
            },
            orderBy: {
                deleted_at: 'desc'
            }
        })

        setHeader(event, 'Cache-Control', 'no-store')

        const hiddenRows = (await isHiddenLocked(event, session.userId))
            ? await hiddenTrashRows(session.userId, items)
            : []
        const hiddenRowIds = new Set(
            hiddenRows.map(item => {
                return item.id
            })
        )
        const listedItems = items.filter(item => {
            return !hiddenRowIds.has(item.id)
        })

        return {
            hiddenOmitted: hiddenRows.length > 0,
            items: listedItems.map(({ content, storage_key, ...item }) => {
                return {
                    ...item,
                    size: item.size?.toString() ?? null
                }
            })
        }
    } catch (err: any) {
        if (err.statusCode) {
            throw err
        }

        throwError(500, 'Failed to fetch trash items.')
    }
})
