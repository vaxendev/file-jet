import type { TrashItemType, TrashMoveResult } from '~~/shared/types/trash'

const movedLabels: Record<TrashItemType | 'item', string> = {
    file: 'File moved to Trash',
    folder: 'Folder moved to Trash',
    note: 'Note moved to Trash',
    item: 'Item moved to Trash'
}
const restoredLabels: Record<TrashItemType | 'item', string> = {
    file: 'File restored successfully',
    folder: 'Folder restored successfully',
    note: 'Note restored successfully',
    item: 'Item restored successfully'
}

export const useTrashActions = () => {
    const router = useRouter()
    const { syncTrash, user } = useUser()
    const { openToast } = useToast()
    const { withHiddenUnlock } = useHiddenUnlock()

    const notifyTrashed = (result: TrashMoveResult, type?: TrashItemType, bulk = false) => {
        if (!result.success || !result.deletedIds.length || !result.trashIds.length) {
            return
        }

        const trashIds = [...new Set(result.trashIds)]
        const itemType = type ?? 'item'
        const count = result.deletedIds.length

        openToast(
            bulk
                ? localize('{p0} items moved to Trash', {
                      p0: count
                  })
                : localize(movedLabels[itemType]),
            'success',
            {
                duration: 8000,
                notification: {
                    get title() {
                        return localize('Moved to Trash')
                    },
                    category: 'library',
                    href: '/trash'
                },
                action: {
                    get label() {
                        return localize('Undo')
                    },
                    variant: 'trash-undo',
                    run: async () => {
                        const restored = await withHiddenUnlock(async () => {
                            if (trashIds.length === 1) {
                                await $fetch(`/api/trash/${encodeURIComponent(trashIds[0]!)}`, {
                                    method: 'PATCH'
                                })
                            } else {
                                await $fetch('/api/trash/bulk-restore', {
                                    method: 'POST',
                                    body: {
                                        itemIds: trashIds
                                    }
                                })
                            }

                            return true
                        }, 'restore')

                        if (!restored) {
                            return false
                        }

                        await syncTrash()

                        const route = router.currentRoute.value

                        if (route.path.startsWith('/folders/') && route.params.folderId) {
                            await refreshNuxtData(`folder-details:${route.params.folderId}`)
                        }
                        if (route.path === '/home') {
                            await refreshNuxtData(`recent-files:${user.value?.id ?? 'current'}`)
                        }

                        openToast(
                            bulk
                                ? localize('{p0} items restored successfully', {
                                      p0: count
                                  })
                                : localize(restoredLabels[itemType]),
                            'success',
                            {
                                notification: {
                                    get title() {
                                        return localize('Items restored')
                                    },
                                    category: 'library',
                                    href: '/files'
                                }
                            }
                        )
                    }
                }
            }
        )
    }

    return {
        notifyTrashed
    }
}
