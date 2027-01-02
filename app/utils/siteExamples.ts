export type ExampleReview = 'pending' | 'approved' | 'rejected'

export interface ExampleUpload {
    id: string
    name: string
    mimeType: string
    sender: string
    size: number
    review: ExampleReview
}

export interface ExampleItem {
    kind: 'folder' | 'file' | 'note'
    name: string
    mimeType: string | null
    size: number | null
    modified: string
}

const kilobyte = 1024
const megabyte = 1024 ** 2

export const exampleItems: ExampleItem[] = [
    {
        kind: 'folder',
        name: 'Portfolio',
        mimeType: null,
        size: null,
        modified: '2026-12-28T09:30:00.000Z'
    },
    {
        kind: 'file',
        name: 'Portfolio_2027.zip',
        mimeType: 'application/zip',
        size: 24 * megabyte,
        modified: '2026-12-28T10:05:00.000Z'
    },
    {
        kind: 'file',
        name: 'Moodboard.png',
        mimeType: 'image/png',
        size: 2.1 * megabyte,
        modified: '2026-12-21T14:20:00.000Z'
    },
    {
        kind: 'file',
        name: 'Interview.mp3',
        mimeType: 'audio/mpeg',
        size: 18 * megabyte,
        modified: '2026-12-16T08:45:00.000Z'
    },
    {
        kind: 'note',
        name: 'Briefing',
        mimeType: null,
        size: null,
        modified: '2026-12-09T16:10:00.000Z'
    }
]

export const createExampleUploads = (): ExampleUpload[] => {
    return [
        {
            id: 'logo',
            name: 'Logo.svg',
            mimeType: 'image/svg+xml',
            sender: 'Elif',
            size: 48 * kilobyte,
            review: 'pending'
        },
        {
            id: 'plan',
            name: 'Plan.pdf',
            mimeType: 'application/pdf',
            sender: 'Jonas',
            size: 1.2 * megabyte,
            review: 'pending'
        },
        {
            id: 'photo',
            name: 'IMG_2041.jpg',
            mimeType: 'image/jpeg',
            sender: 'Mara',
            size: 3.4 * megabyte,
            review: 'pending'
        }
    ]
}

export const reviewExampleUpload = (
    uploads: ExampleUpload[],
    id: string,
    review: 'approved' | 'rejected'
): ExampleUpload[] => {
    return uploads.map(upload => {
        if (upload.id !== id || upload.review !== 'pending') {
            return upload
        }
        return {
            ...upload,
            review
        }
    })
}

export const formatExampleDate = (value: string, locale: string) => {
    return new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC'
    }).format(new Date(value))
}
