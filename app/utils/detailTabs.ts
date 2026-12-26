import type { ShareState } from '~~/shared/types/share'

export const detailTabs = ['details', 'edit', 'share'] as const

export type DetailTab = (typeof detailTabs)[number]

export type DetailAction = 'download' | 'favorite' | 'rename' | 'delete'

export interface DetailsInfoCardProps {
    title: string
    summary: string
    itemId: string
    itemType: 'file' | 'folder' | 'note'
    metadata: {
        label: string
        value: string | number | null
    }[]
    share: ShareState
    tags?: string[]
    isFavorite: boolean
    busy: boolean
    disabledActions?: Partial<Record<DetailAction | 'tabs', boolean>>
    pendingActions?: Partial<Record<DetailAction, boolean>>
    backLabel?: string
    deleteLabel?: string
    selectTab?: (tab: DetailTab) => void | Promise<void>
}

export function nextDetailTab(current: DetailTab, key: string): DetailTab | null {
    const index = detailTabs.indexOf(current)

    switch (key) {
        case 'ArrowRight':
            return detailTabs[(index + 1) % detailTabs.length] ?? null
        case 'ArrowLeft':
            return detailTabs.at(index - 1) ?? null
        case 'Home':
            return 'details'
        case 'End':
            return 'share'
        default:
            return null
    }
}
