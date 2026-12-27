interface TrashTarget {
    id: string
    item_type: string
}

// Request limits of the bulk routes.
const batchSizes = {
    restore: 200,
    delete: 50
}

export const useTrashBatches = () => {
    const { unlocked, withHiddenUnlock } = useHiddenUnlock()
    const { openToast } = useToast()
    // False while the run waits for the unlock.
    const isRunning = ref(false)

    const sendBatch = (ids: string[], action: 'restore' | 'delete') => {
        if (ids.length === 1) {
            return $fetch<{
                success: boolean
                diskDeleted?: boolean
            }>(`/api/trash/${encodeURIComponent(ids[0]!)}`, {
                method: action === 'restore' ? 'PATCH' : 'DELETE'
            })
        }
        return $fetch<{
            success: boolean
            diskDeleted?: boolean
        }>(`/api/trash/bulk-${action}`, {
            method: 'POST',
            body: {
                itemIds: ids
            }
        })
    }

    // Only the given items are sent. The refresh returns the ids that are still in the trash.
    const runTrashBatches = async (
        items: TrashTarget[],
        action: 'restore' | 'delete',
        refresh: () => Promise<Set<string>>
    ) => {
        const isFolder = (item: TrashTarget) => {
            return item.item_type === 'folder'
        }
        // Only folders can contain hidden items, so a refusal comes before other items are touched.
        let remaining = [
            ...items.filter(isFolder),
            ...items.filter(item => {
                return !isFolder(item)
            })
        ]

        // After the unlock the run continues with the refused batch.
        const sendRemaining = async () => {
            while (remaining.length) {
                const wasUnlocked = unlocked.value
                const batch = remaining.slice(0, batchSizes[action])
                const result = await sendBatch(
                    batch.map(item => {
                        return item.id
                    }),
                    action
                )

                if (result.diskDeleted === false) {
                    openToast(
                        localize('Items were deleted, but some stored files could not be removed.'),
                        'error'
                    )
                }

                remaining = remaining.slice(batch.length)

                if (remaining.length) {
                    const availableIds = await refresh()

                    // Items missing because of a lock are not gone.
                    if (wasUnlocked && !unlocked.value) {
                        throw new Error(
                            localize(
                                'Items changed, but trash could not be refreshed. Please try again.'
                            )
                        )
                    }

                    remaining = remaining.filter(item => {
                        return availableIds.has(item.id)
                    })
                }
            }

            return true
        }
        const completed = await withHiddenUnlock(async () => {
            isRunning.value = true

            try {
                return await sendRemaining()
            } finally {
                isRunning.value = false
            }
        }, action)

        return {
            completed: completed === true,
            doneCount: items.length - remaining.length
        }
    }

    return {
        isRunning,
        runTrashBatches
    }
}
