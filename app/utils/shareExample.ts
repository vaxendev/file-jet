export const sampleSharePassword = 'filejet-42'
export const shareExampleDays = [0, 2, 8, 31] as const

export type ShareExampleExpiry = 'never' | '1' | '7' | '30'
export type ShareExampleView = 'file' | 'password' | 'unavailable'
export type ShareExampleOwnerStatus = 'active' | 'limit-reached' | 'expired'

export interface ShareExample {
    hasPassword: boolean
    expiry: ShareExampleExpiry
    maxDownloads: number | null
    openedAfterDays: (typeof shareExampleDays)[number]
    isUnlocked: boolean
    downloadCount: number
}

export type ShareExampleSettings = Pick<
    ShareExample,
    'hasPassword' | 'expiry' | 'maxDownloads' | 'openedAfterDays'
>

export const createShareExample = (): ShareExample => {
    return {
        hasPassword: false,
        expiry: '7',
        maxDownloads: 3,
        openedAfterDays: 0,
        isUnlocked: false,
        downloadCount: 0
    }
}

export const changeShareExample = (
    state: ShareExample,
    changes: Partial<ShareExampleSettings>
): ShareExample => {
    return {
        ...state,
        ...changes,
        isUnlocked: false
    }
}

export const getShareExampleOwnerStatus = (state: ShareExample): ShareExampleOwnerStatus => {
    if (state.maxDownloads !== null && state.downloadCount >= state.maxDownloads) {
        return 'limit-reached'
    }
    if (state.expiry !== 'never' && state.openedAfterDays >= Number(state.expiry)) {
        return 'expired'
    }
    return 'active'
}

export const getShareExampleView = (state: ShareExample): ShareExampleView => {
    if (getShareExampleOwnerStatus(state) !== 'active') {
        return 'unavailable'
    }
    if (state.hasPassword && !state.isUnlocked) {
        return 'password'
    }
    return 'file'
}

export const unlockShareExample = (state: ShareExample, password: string): ShareExample => {
    if (getShareExampleView(state) !== 'password' || password !== sampleSharePassword) {
        return state
    }
    return {
        ...state,
        isUnlocked: true
    }
}

export const downloadShareExample = (state: ShareExample): ShareExample => {
    if (getShareExampleView(state) !== 'file') {
        return state
    }
    return {
        ...state,
        downloadCount: state.downloadCount + 1
    }
}

export const readDownloadLimit = (value: string | number): number | null | undefined => {
    if (value === '') {
        return null
    }

    const limit = Number(value)

    if (!Number.isInteger(limit) || limit < 1 || limit > 1000000) {
        return undefined
    }
    return limit
}
