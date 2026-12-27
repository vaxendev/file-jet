import type { FileRequestItem, InboxFolder } from '~~/shared/types/inbox'
import { inboxFolderLabel } from '~/utils/inbox'

export const useInboxFolders = (
    selectedId: Ref<string>,
    currentInbox: () => FileRequestItem | null
) => {
    const folders = ref<InboxFolder[]>([])
    const loadingFolders = ref(false)
    const folderError = ref('')

    const foldersLoaded = ref(false)

    // A destination missing from the list stays selectable, so it never turns into the root folder.
    const folderOptions = computed(() => {
        const options = folders.value.map(folder => {
            return {
                id: folder.id,
                label: folder.name
            }
        })

        if (!foldersLoaded.value) {
            return options
        }

        const inbox = currentInbox()

        for (const id of new Set([inbox?.folderId, selectedId.value])) {
            const isListed = options.some(option => {
                return option.id === id
            })

            if (id && !isListed) {
                options.push({
                    id,
                    label:
                        inbox && id === inbox.folderId
                            ? inboxFolderLabel(inbox)
                            : localize('Unavailable folder')
                })
            }
        }

        return options
    })
    const loadFolders = async () => {
        loadingFolders.value = true
        folderError.value = ''
        try {
            folders.value = (await $fetch('/api/folders')).folders
            foldersLoaded.value = true
        } catch {
            folderError.value = localize('Could not load folders.')
        } finally {
            loadingFolders.value = false
        }
    }
    return {
        folderOptions,
        loadingFolders,
        folderError,
        loadFolders
    }
}
