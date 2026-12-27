import { randomUUID } from 'node:crypto'
import type { Prisma } from '~~/src/generated/prisma/client'
import { prisma } from './prisma'
import { findHiddenItems } from './hiddenItems'
import { findHiddenInboxUploads } from './inbox'

// Nothing else remembers that a permanently deleted item was hidden.
// The rest of the key keeps the original upload key unique.
const hiddenPrefix = 'hidden:'

export const hiddenEntryKey = () => {
    return hiddenPrefix + randomUUID()
}

// Approving may add a number to the name, the history has the name that was sent.
function sentNames(name: string) {
    return [name, name.replace(/ \(\d+\)(\.[^.]*)?$/, '$1')]
}

export async function visibleHistory(userId: string) {
    const hidden = await findHiddenItems(userId)
    const uploads = await findHiddenInboxUploads(userId, hidden)
    const itemIds = [
        ...[...hidden.folders, ...hidden.files, ...hidden.notes].map(item => {
            return item.id
        }),
        ...hidden.trash.map(item => {
            return item.item_id
        })
    ]
    const inboxEntries = uploads.map(upload => {
        return {
            item_type: 'inbox',
            item_id: upload.request_id,
            name: {
                in: sentNames(upload.name)
            }
        }
    })
    const inboxNames = uploads.flatMap(upload => {
        return sentNames(upload.name)
    })
    const filters: Prisma.activity_entriesWhereInput[] = [
        {
            OR: [
                {
                    request_key: null
                },
                {
                    NOT: {
                        request_key: {
                            startsWith: hiddenPrefix
                        }
                    }
                }
            ]
        },
        {
            OR: [
                // Older entries of received files do not name their inbox.
                {
                    item_id: null,
                    NOT: {
                        item_type: 'inbox',
                        action: 'uploaded',
                        name: {
                            in: inboxNames
                        }
                    }
                },
                {
                    item_id: {
                        notIn: itemIds
                    },
                    ...(inboxEntries.length
                        ? {
                              NOT: {
                                  OR: inboxEntries
                              }
                          }
                        : {})
                }
            ]
        }
    ]
    // The answer covers the whole history, so that a search cannot probe for hidden names.
    const omittedEntry = await prisma.activity_entries.findFirst({
        where: {
            user_id: userId,
            NOT: {
                AND: filters
            }
        },
        select: {
            id: true
        }
    })
    return {
        filters,
        hiddenOmitted: omittedEntry !== null,
        folderNames: new Set(
            hidden.folders.map(folder => {
                return folder.name
            })
        )
    }
}

// Rows that lose their hidden folder for good cannot be recognised by it any more.
export async function keepDeletedRowsHidden(
    userId: string,
    deletedRows: {
        item_type: string
        item_id: string
    }[],
    db: Prisma.TransactionClient
) {
    if (!deletedRows.length) {
        return
    }
    const folderIds = deletedRows
        .filter(row => {
            return row.item_type === 'folder'
        })
        .map(row => {
            return row.item_id
        })
    if (folderIds.length) {
        await db.trash.updateMany({
            where: {
                user_id: userId,
                hidden: false,
                OR: [
                    {
                        folder_id: {
                            in: folderIds
                        }
                    },
                    {
                        parent_folder_id: {
                            in: folderIds
                        }
                    }
                ]
            },
            data: {
                hidden: true
            }
        })
    }
    const itemIds = deletedRows.map(row => {
        return row.item_id
    })
    await db.$executeRaw`
        UPDATE activity_entries
        SET request_key = 'hidden:' || COALESCE(request_key, id::text)
        WHERE user_id = ${userId}::uuid
            AND item_id = ANY(${itemIds}::uuid[])
            AND (request_key IS NULL OR request_key NOT LIKE 'hidden:%')
    `
}
