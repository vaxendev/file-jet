import { lockStorageUser } from '~~/server/utils/storage'
import { prisma } from '~~/server/utils/prisma'
import { getAuthSession } from '~~/server/utils/auth'
import { throwError } from '~~/server/utils/error'
import { isUuid } from '~~/server/utils/validation'
import { getFileExtension } from '~~/shared/utils/fileExtension'

export default defineEventHandler(async event => {
    try {
        const session = getAuthSession(event)

        if (!session) {
            throwError(401, 'You need to be logged in.')
        }

        enforceRateLimit(event, `files-rename:${session.userId}`, 10, 60 * 1000)

        const fileId = getRouterParam(event, 'fileId')

        if (!fileId || !isUuid(fileId)) {
            throwError(400, 'Invalid file ID.')
        }

        const body = await readBody(event)

        if (!body || typeof body !== 'object' || typeof body.newName !== 'string') {
            throwError(400, 'Invalid request body.')
        }

        const { newName } = body

        const cleanName = newName.trim()

        if (!cleanName) {
            throwError(400, 'Filename is required.')
        }

        if (
            cleanName === '.' ||
            cleanName === '..' ||
            cleanName.includes('/') ||
            cleanName.includes('\\') ||
            cleanName.includes('\0') ||
            cleanName.length > 255
        ) {
            throwError(400, 'Invalid filename.')
        }

        return await prisma.$transaction(async tx => {
            await lockStorageUser(tx, session.userId)

            const file = await tx.files.findFirst({
                where: {
                    id: fileId,
                    user_id: session.userId
                }
            })

            if (!file) {
                throwError(404, 'File not found.')
            }

            const extension = getFileExtension(file.original_name)
            const hasExtension =
                extension !== '' && cleanName.toLowerCase().endsWith(extension.toLowerCase())
            const stem = hasExtension ? cleanName.slice(0, -extension.length) : cleanName

            if (!stem) {
                throwError(400, 'Filename is required.')
            }

            const originalName = `${stem}${extension}`

            if (originalName.length > 255) {
                throwError(400, 'Invalid filename.')
            }

            // PostgreSQL compares with ILIKE here, so % and _ in the name must not act as wildcards.
            const namePattern = originalName.replace(/[\\%_]/g, '\\$&')

            const existingFile = await tx.files.findFirst({
                where: {
                    user_id: session.userId,
                    folder_id: file.folder_id,
                    original_name: {
                        equals: namePattern,
                        mode: 'insensitive'
                    },
                    id: {
                        not: file.id
                    }
                }
            })

            if (existingFile && originalName !== file.original_name) {
                throwError(409, 'A file with this name already exists.')
            }

            const updatedFile = await tx.files.update({
                where: {
                    id: file.id
                },
                data: {
                    name: originalName,
                    updated_at: new Date(),
                    original_name: originalName
                }
            })

            return {
                success: true,
                file: {
                    ...updatedFile,
                    size: updatedFile.size.toString()
                }
            }
        })
    } catch (err: any) {
        console.log(err.message)

        if (err.statusCode) {
            throw err
        }

        throwError(500, 'An error occurred while renaming the file.')
    }
})
