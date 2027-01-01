import { localize } from './messages.ts'

export type SiteSection = {
    id: string
    readonly label: string
}

export const siteSections: SiteSection[] = [
    {
        id: 'sharing',
        get label() {
            return localize('Sharing')
        }
    }
]
