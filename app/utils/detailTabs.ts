export const detailTabs = ['details', 'edit', 'share'] as const

export type DetailTab = (typeof detailTabs)[number]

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
