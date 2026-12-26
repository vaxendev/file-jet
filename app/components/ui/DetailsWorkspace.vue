<template>
    <div
        class="file-page grid size-full min-h-0 min-w-0 grid-cols-[minmax(0,_1fr)_27rem] gap-4
            max-preview:h-auto max-preview:min-h-full max-preview:grid-cols-1
            details-middle:grid-cols-[minmax(0,_1fr)_22rem] details-middle:gap-3"
    >
        <DetailsMobileBar
            :title="title"
            :item-type="itemType"
            :is-favorite="isFavorite"
            :busy="busy"
            :inert="mobilePanelOpen"
            @back="$emit('back')"
            @select="selectMobileTab"
            @download="$emit('download')"
            @favorite="$emit('favorite')"
            @delete="$emit('delete')"
            @scan="$emit('scan')"
        >
            <template
                v-if="$slots['mobile-actions']"
                #actions
            >
                <slot name="mobile-actions"
                />
            </template>
        </DetailsMobileBar>
        <section
            :inert="mobilePanelOpen"
            class="file-workspace flex min-h-0 min-w-0 flex-col gap-3"
        >
            <div
                class="preview-card flex min-h-0 flex-1 overflow-hidden rounded-panel border
                    border-divider bg-surface max-preview:h-144 max-preview:flex-none
                    max-phone:h-96"
            >
                <slot />
            </div>
        </section>
        <DetailsActionPanel
            v-model="mobilePanelOpen"
            :title="title"
            class="file-panel flex min-h-0 min-w-0 flex-col gap-3 overflow-y-auto overscroll-contain
                max-preview:overflow-visible"
        >
            <DetailsInfoCard
                v-model="activeTab"
                :title="title"
                :summary="summary"
                :item-id="itemId"
                :item-type="itemType"
                :metadata="metadata"
                :share="share"
                :tags="tags"
                :is-favorite="isFavorite"
                :busy="busy"
                :disabled-actions="disabledActions"
                :pending-actions="pendingActions"
                :back-label="backLabel"
                :delete-label="deleteLabel"
                :select-tab="chooseTab"
                @back="$emit('back')"
                @download="$emit('download')"
                @favorite="$emit('favorite')"
                @rename="$emit('rename')"
                @delete="$emit('delete')"
                @share-changed="$emit('shareChanged', $event)"
                @tags-changed="$emit('tagsChanged', $event)"
            >
                <template #edit>
                    <slot name="edit" />
                </template>
            </DetailsInfoCard>
            <slot name="extra" />
        </DetailsActionPanel>
    </div>
</template>

<script setup lang="ts">
import type { DetailTab } from '~/utils/detailTabs'
import type { ShareState } from '~~/shared/types/share'

type DetailAction = 'download' | 'favorite' | 'rename' | 'delete'

const props = defineProps<{
    title: string
    summary: string
    itemId: string
    itemType: 'file' | 'folder' | 'note'
    metadata: {
        label: string
        value: string | number | null
    }[]
    share: ShareState
    tags?: string[]
    isFavorite: boolean
    busy: boolean
    disabledActions?: Partial<Record<DetailAction | 'tabs', boolean>>
    pendingActions?: Partial<Record<DetailAction, boolean>>
    backLabel?: string
    deleteLabel?: string
    selectTab?: (tab: DetailTab) => void | Promise<void>
}>()

defineEmits<{
    download: []
    favorite: []
    rename: []
    delete: []
    back: []
    scan: []
    shareChanged: [state: ShareState]
    tagsChanged: [tags: string[]]
}>()

const activeTab = defineModel<DetailTab>({
    default: 'details'
})
const mobilePanelOpen = ref(false)

const chooseTab = async (tab: DetailTab) => {
    if (props.selectTab) {
        await props.selectTab(tab)
    } else {
        activeTab.value = tab
    }
}

const openPanel = async () => {
    if (window.matchMedia('(max-width: 1100px)').matches) {
        mobilePanelOpen.value = true
    }
    await nextTick()
}

const openDetails = async () => {
    activeTab.value = 'details'
    await nextTick()
    await openPanel()
}

defineExpose({
    openDetails,
    openPanel
})

const selectMobileTab = async (tab: DetailTab) => {
    await chooseTab(tab)
    await nextTick()
    mobilePanelOpen.value = !(props.itemType === 'note' && tab === 'edit')
}

onMounted(() => {
    if (
        props.itemType === 'folder' &&
        activeTab.value === 'edit' &&
        window.matchMedia('(max-width: 1100px)').matches
    ) {
        mobilePanelOpen.value = true
    }
})

watch(
    activeTab,
    (tab, previous) => {
        if (tab === 'details' && previous === 'edit') {
            mobilePanelOpen.value = false
        }
    },
    {
        flush: 'sync'
    }
)
</script>
