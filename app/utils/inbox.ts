import type { FileRequestItem } from '~~/shared/types/inbox'

// The server withholds the name of a hidden destination while Hidden is locked.
export type InboxRequest = Omit<FileRequestItem, 'folderName'> & {
    folderName: string | null
    folderHidden?: boolean
}

export const isInboxExpired = (item: InboxRequest, now: number) => {
    return !!item.expiresAt && new Date(item.expiresAt).getTime() <= now
}

export const getInboxStatus = (item: InboxRequest, now: number) => {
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
