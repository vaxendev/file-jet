import type { Prisma } from '~~/src/generated/prisma/client'
import type { SharedItemType } from '~~/shared/types/share'
import { prisma } from './prisma'
import { throwError } from './error'

interface FolderRow {
    id: string
    parent_folder_id: string | null
    hidden: boolean
}

export interface TrashPlace {
    item_id: string
    item_type: string
    hidden: boolean
    folder_id: string | null
    parent_folder_id: string | null
}

function hiddenFolderIds(folders: FolderRow[]) {
    const children = new Map<string, string[]>()
    for (const folder of folders) {
        if (!folder.parent_folder_id) {
            continue
        }
        const entries = children.get(folder.parent_folder_id) ?? []
        entries.push(folder.id)
        children.set(folder.parent_folder_id, entries)
    }
    const hiddenFolders = new Set(
        folders
            .filter(folder => {
                return folder.hidden
            })
            .map(folder => {
                return folder.id
            })
    )
    for (const id of hiddenFolders) {
        for (const child of children.get(id) ?? []) {
            hiddenFolders.add(child)
        }
    }
    return hiddenFolders
}

export async function libraryFolderScopes(userId: string, db: Prisma.TransactionClient = prisma) {
    const folders = await db.folders.findMany({
        where: {
            user_id: userId
        },
        select: {
            id: true,
            name: true,
            parent_folder_id: true,
            hidden: true
        }
    })
    return {
        folders,
        hiddenFolders: hiddenFolderIds(folders)
    }
}

// Folders in the trash still decide whether the items below them are hidden.
async function libraryAndTrashFolders(userId: string, db: Prisma.TransactionClient) {
    const { folders } = await libraryFolderScopes(userId, db)
    const trashedFolders = await db.trash.findMany({
        where: {
            user_id: userId,
            item_type: 'folder'
        },
        select: {
            item_id: true,
            name: true,
            parent_folder_id: true,
            hidden: true
        }
    })
    return [
        ...folders,
        ...trashedFolders.map(({ item_id, ...folder }) => {
            return {
                ...folder,
                id: item_id
            }
        })
    ]
}

export async function findHiddenFolders(userId: string, db: Prisma.TransactionClient = prisma) {
    const allFolders = await libraryAndTrashFolders(userId, db)
    const hiddenFolders = hiddenFolderIds(allFolders)
    return allFolders.filter(folder => {
        return hiddenFolders.has(folder.id)
    })
}

export async function hiddenTrashRows<Row extends TrashPlace>(
    userId: string,
    rows: Row[],
    db: Prisma.TransactionClient = prisma
) {
    const ownFolders = rows
        .filter(row => {
            return row.item_type === 'folder'
        })
        .map(row => {
            return {
                id: row.item_id,
                parent_folder_id: row.parent_folder_id,
                hidden: row.hidden
            }
        })
    const ownFolderIds = new Set(
        ownFolders.map(folder => {
            return folder.id
        })
    )
    const hasOtherParent = rows.some(row => {
        const parentId = row.folder_id ?? row.parent_folder_id
        return parentId !== null && !ownFolderIds.has(parentId)
    })
    const folderIds = hiddenFolderIds(
        hasOtherParent ? await libraryAndTrashFolders(userId, db) : ownFolders
    )
    return rows.filter(row => {
        return (
            row.hidden ||
            (row.folder_id !== null && folderIds.has(row.folder_id)) ||
            (row.parent_folder_id !== null && folderIds.has(row.parent_folder_id))
        )
    })
}

export async function ownedLibraryVisibility(
    userId: string,
    id: string,
    type: SharedItemType,
    db: Prisma.TransactionClient = prisma
) {
    const where = {
        id,
        user_id: userId
    }
    if (type === 'folder') {
        const folder = await db.folders.findFirst({
            where,
            select: {
                id: true,
                hidden: true
            }
        })
        return (
            folder && {
                hidden: folder.hidden,
                folderId: folder.id
            }
        )
    }
    const select = {
        hidden: true,
        folder_id: true
    } as const
    const item =
        type === 'file'
            ? await db.files.findFirst({
                  where,
                  select
              })
            : await db.notes.findFirst({
                  where,
                  select
              })
    return (
        item && {
            hidden: item.hidden,
            folderId: item.folder_id
        }
    )
}

export async function hasHiddenAncestor(
    userId: string,
    folderId: string | string[] | null,
    db: Prisma.TransactionClient = prisma
) {
    if (!folderId) {
        return false
    }
    const rows = await db.$queryRaw<
        {
            hidden: boolean
        }[]
    >`
        WITH RECURSIVE ancestors AS (
            SELECT id, parent_folder_id, hidden FROM folders
            WHERE id = ANY(${Array.isArray(folderId) ? folderId : [folderId]}::uuid[]) AND user_id = ${userId}::uuid
            UNION
            SELECT f.id, f.parent_folder_id, f.hidden FROM folders f JOIN ancestors a ON f.id = a.parent_folder_id
            WHERE f.user_id = ${userId}::uuid
        )
        SELECT EXISTS (SELECT 1 FROM ancestors WHERE hidden) AS hidden
    `
    return rows[0]?.hidden === true
}

export async function requireVisibleShareTarget(
    userId: string,
    id: string,
    type: string,
    db: Prisma.TransactionClient = prisma
) {
    if (type !== 'file' && type !== 'folder' && type !== 'note') {
        throwError(404, 'Shared item not found.')
    }
    const item = await ownedLibraryVisibility(userId, id, type, db)
    if (!item || item.hidden || (await hasHiddenAncestor(userId, item.folderId, db))) {
        throwError(404, 'Shared item not found.')
    }
}

export async function findHiddenItems(userId: string, db: Prisma.TransactionClient = prisma) {
    const folders = await findHiddenFolders(userId, db)
    const folderIds = folders.map(folder => {
        return folder.id
    })
    const where = {
        user_id: userId,
        OR: [
            {
                hidden: true
            },
            {
                folder_id: {
                    in: folderIds
                }
            }
        ]
    }
    const [files, notes, trash] = await Promise.all([
        db.files.findMany({
            where,
            select: {
                id: true,
                original_name: true,
                size: true,
                storage_key: true
            }
        }),
        db.notes.findMany({
            where,
            select: {
                id: true
            }
        }),
        db.trash.findMany({
            where: {
                user_id: userId,
                OR: [
                    ...where.OR,
                    {
                        parent_folder_id: {
                            in: folderIds
                        }
                    }
                ]
            },
            select: {
                item_id: true,
                item_type: true,
                original_name: true,
                size: true,
                storage_key: true
            }
        })
    ])
    return {
        folders,
        files,
        notes,
        trash
    }
}

export type HiddenItems = Awaited<ReturnType<typeof findHiddenItems>>
