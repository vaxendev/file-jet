import { getHeader, type H3Event } from 'h3'
import type { FilePart } from './files'
import { throwError } from './error'
import { readLimitedBody } from './bodyLimit'
import { MAX_REQUEST_BATCH_SIZE, MAX_REQUEST_BATCH_FILES } from './inboxValidation'
import { parseSender } from '~~/shared/utils/sender'

export async function readInboxUpload(event: H3Event, maxFileSize: number) {
    const contentType = getHeader(event, 'content-type') ?? ''
    if (!contentType.toLowerCase().startsWith('multipart/form-data;')) {
        throwError(415, 'Multipart upload required.')
    }
    const limit = Math.min(MAX_REQUEST_BATCH_SIZE, maxFileSize * MAX_REQUEST_BATCH_FILES) + 65536
    const body = await readLimitedBody(event, limit, () => {
        throwError(413, 'Upload is too large.')
    })
    let form: FormData
    try {
        form = await new Response(new Uint8Array(body), {
            headers: {
                'Content-Type': contentType
            }
        }).formData()
    } catch {
        throwError(400, 'Invalid upload data.')
    }
    const entries = [...form.entries()]
    if (
        entries.length > MAX_REQUEST_BATCH_FILES + 2 ||
        entries.some(([name]) => {
            return !['files', 'senderName', 'senderNote'].includes(name)
        })
    ) {
        throwError(400, 'Invalid upload fields.')
    }
    const sender = form.getAll('senderName')
    if (sender.length > 1 || (sender[0] !== undefined && typeof sender[0] !== 'string')) {
        throwError(400, 'Invalid sender name.')
    }
    const notes = form.getAll('senderNote')
    if (notes.length > 1) {
        throwError(400, 'Invalid sender note.')
    }
    let metadata: ReturnType<typeof parseSender>
    try {
        metadata = parseSender({
            senderName: sender[0],
            senderNote: notes[0]
        })
    } catch (error) {
        throwError(400, (error as Error).message)
    }
    const parts: FilePart[] = []
    for (const value of form.getAll('files')) {
        if (typeof value === 'string') {
            throwError(400, 'Invalid file.')
        }
        parts.push({
            name: 'files',
            filename: value.name,
            type: value.type,
            data: Buffer.from(await value.arrayBuffer())
        })
    }
    return {
        parts,
        ...metadata
    }
}
