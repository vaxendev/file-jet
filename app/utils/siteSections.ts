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
    },
    {
        id: 'receiving',
        get label() {
            return localize('Receiving files')
        }
    },
    {
        id: 'library',
        get label() {
            return localize('Files and notes')
        }
    },
    {
        id: 'security',
        get label() {
            return localize('Security')
        }
    },
    {
        id: 'questions',
        get label() {
            return localize('Questions')
        }
    }
]
