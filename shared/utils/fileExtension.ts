export function getFileExtension(filename: string) {
    const dot = filename.lastIndexOf('.')

    return dot > 0 && dot < filename.length - 1 ? filename.slice(dot) : ''
}
