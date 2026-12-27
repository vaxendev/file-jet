import { getAuthSession } from '~~/server/utils/auth'
import { protectHiddenRows } from '~~/server/utils/hiddenAccess'
import { ownedLibraryVisibility } from '~~/server/utils/hiddenItems'
import { requestPath } from '~~/server/utils/requestPath'
import { isUuid } from '~~/server/utils/validation'

export default defineEventHandler(async event => {
    const match = /^\/api\/(files|folders|notes)\/([^/]*)(?:\/([^/]*))?/i.exec(requestPath(event))
    if (!match) {
        return
    }
    // files/[fileId]/[fileId].delete.ts takes its id from the second segment.
    const [, collectionName = '', firstSegment = '', secondSegment = ''] = match
    const ids = [firstSegment, secondSegment].filter(isUuid)
    if (!ids.length) {
        return
    }
    const session = getAuthSession(event)
    if (!session) {
        return
    }
    const collection = collectionName.toLowerCase()
    let type: 'file' | 'folder' | 'note'
    if (collection === 'files') {
        type = 'file'
    } else if (collection === 'folders') {
        type = 'folder'
    } else {
        type = 'note'
    }
    for (const id of ids) {
        const item = await ownedLibraryVisibility(session.userId, id, type)
        if (item) {
            await protectHiddenRows(event, session.userId, [item])
        }
    }
})
