import type { FileRequestItem } from '~~/shared/types/inbox'

// The server withholds the name of a hidden destination while Hidden is locked.
export const inboxFolderLabel = (item: FileRequestItem) => {
    if (item.folderHidden) {
        return localize('Hidden folder')
    }
    // Cleared by a lock until the inbox is loaded again.
    if (item.folderName === null) {
        return localize('Loading...')
    }
    if (item.folderId === null || item.folderName === 'Unavailable folder') {
        return localize(item.folderName)
    }
    return item.folderName
}

export const isInboxExpired = (item: FileRequestItem, now: number) => {
    return !!item.expiresAt && new Date(item.expiresAt).getTime() <= now
}

export const getInboxStatus = (item: FileRequestItem, now: number) => {
    if (!item.isAvailable) {
        return 'Unavailable'
    }
    if (isInboxExpired(item, now)) {
        return 'Expired'
    }
    if (item.receivedCount >= item.maxFiles) {
        return 'Full'
    }
    return item.isOpen ? 'Open' : 'Closed'
}
