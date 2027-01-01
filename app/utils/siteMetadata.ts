import { localize } from './messages.ts'

export const createSiteMetadata = (origin: string) => {
    return {
        get title() {
            return localize('FileJet: share files, receive files, keep notes')
        },
        get description() {
            return localize(
                'Share files with a password, an end date or a download limit, collect files from people without an account, and keep your files and notes in one place.'
            )
        },
        url: `${origin}/`,
        image: `${origin}/images/filejetlogo.png`,
        imageWidth: 1672,
        imageHeight: 941
    }
}
