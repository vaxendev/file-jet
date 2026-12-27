import { randomUUID } from 'node:crypto'
import type { Prisma } from '~~/src/generated/prisma/client'
import { prisma } from './prisma'
import { findHiddenItems, type HiddenItems } from './hiddenItems'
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

function receivedFileEntries(
    uploads: {
        request_id: string
        name: string
    }[]
) {
    return {
        withInbox: uploads.map(upload => {
            return {
                item_type: 'inbox',
                item_id: upload.request_id,
                name: {
                    in: sentNames(upload.name)
                }
            }
        }),
        // Older entries of received files do not name their inbox.
        withoutInbox: {
            item_type: 'inbox',
            item_id: null,
            action: 'uploaded',
            name: {
                in: uploads.flatMap(upload => {
                    return sentNames(upload.name)
                })
            }
        }
    }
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
    const received = receivedFileEntries(uploads)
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
                {
                    item_id: null,
                    NOT: received.withoutInbox
                },
                {
                    item_id: {
                        not: null,
                        notIn: itemIds
                    },
                    ...(received.withInbox.length
                        ? {
                              NOT: {
                                  OR: received.withInbox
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

async function findReceivedFileEntries(
    userId: string,
    deletedRows: HiddenItems['trash'],
    db: Prisma.TransactionClient
) {
    const uploads = await findHiddenInboxUploads(
        userId,
        {
            files: [],
            trash: deletedRows.filter(row => {
                return row.item_type === 'file'
            })
        },
        db
    )
    if (!uploads.length) {
        return []
    }
    const received = receivedFileEntries(uploads)
    return db.activity_entries.findMany({
        where: {
            user_id: userId,
            OR: [received.withoutInbox, ...received.withInbox]
        },
        select: {
            id: true
        }
    })
}

// Rows that lose their hidden folder for good cannot be recognised by it any more.
export async function keepDeletedRowsHidden(
    userId: string,
    deletedRows: HiddenItems['trash'],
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
    const receivedEntries = await findReceivedFileEntries(userId, deletedRows, db)
    const receivedEntryIds = receivedEntries.map(entry => {
        return entry.id
    })
    await db.$executeRaw`
        UPDATE activity_entries
        SET request_key = 'hidden:' || COALESCE(request_key, id::text)
        WHERE user_id = ${userId}::uuid
            AND (item_id = ANY(${itemIds}::uuid[]) OR id = ANY(${receivedEntryIds}::uuid[]))
            AND (request_key IS NULL OR request_key NOT LIKE 'hidden:%')
    `
}
