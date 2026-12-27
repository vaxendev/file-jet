// Prisma turns an insensitive equals and every contains into LIKE or ILIKE, so % and _ must not act as wildcards.
export const escapeLikePattern = (value: string) => {
    return value.replace(/[\\%_]/g, '\\$&')
}
