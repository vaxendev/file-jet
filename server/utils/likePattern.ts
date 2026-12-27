// Prisma turns an insensitive equals into ILIKE, so % and _ in a name must not act as wildcards.
export const escapeLikePattern = (value: string) => {
    return value.replace(/[\\%_]/g, '\\$&')
}
