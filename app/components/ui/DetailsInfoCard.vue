<template>
    <section
        class="file-information flex min-w-0 flex-none flex-col gap-3 rounded-panel border
            border-divider bg-surface p-4"
    >
        <div class="file-heading flex items-start gap-3">
            <div class="file-heading-text min-w-0 flex-1">
                <h1 class="m-0 text-xl leading-[1.35] font-semibold wrap-anywhere text-foreground">
                    {{ title }}
                </h1>
                <p
                    class="file-summary m-0 mt-1.5 flex flex-wrap items-center gap-1.5
                        text-[0.8125rem] leading-normal text-muted"
                >
                    {{ summary }}
                </p>
            </div>
            <button
                type="button"
                class="close-details grid size-8 shrink-0 cursor-pointer place-items-center
                    rounded-control border-0 bg-transparent p-0 text-content hover:bg-divider
                    hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2
                    focus-visible:outline-accent"
                :title="backLabel ?? $msg('Back')"
                @click="$emit('back')"
            >
                <svg
                    viewBox="0 0 24 24"
                    width="20"
                    height="20"
                    fill="none"
                >
                    <path
                        d="m6 6 12 12M18 6 6 18"
                        stroke="currentColor"
                        stroke-width="1.5"
                        stroke-linecap="round"
                    />
                </svg>
            </button>
        </div>
        <div
            class="file-actions grid grid-cols-[minmax(0,1fr)_repeat(3,var(--spacing-control))]
                gap-3 max-phone:grid-cols-3 max-phone:gap-2 details-middle:gap-2"
        >
            <button
                type="button"
                class="action-button download-button border-primary bg-primary px-3.5 py-2
                    text-on-primary hover:enabled:border-primary hover:enabled:bg-primary/85
                    hover:enabled:text-on-primary max-phone:col-span-full busy:cursor-wait"
                :class="{ 'is-busy': pendingActions?.download }"
                :disabled="isDisabled('download')"
                @click="$emit('download')"
            >
                <Icon
                    name="solar:download-linear"
                    size="1.25rem"
                />
                {{ pendingActions?.download ? $msg('Downloading...') : $msg('Download') }}
            </button>
            <button
                type="button"
                class="action-button icon-action w-full border-control-border bg-control p-0
                    text-content hover:enabled:border-hover-border hover:enabled:bg-divider
                    hover:enabled:text-foreground favorite:text-accent busy:cursor-wait"
                :class="{ 'is-favorite': isFavorite, 'is-busy': pendingActions?.favorite }"
                :disabled="isDisabled('favorite')"
                :title="isFavorite ? $msg('Remove from favorites') : $msg('Add to favorites')"
                @click="$emit('favorite')"
            >
                <Icon
                    :name="isFavorite ? 'solar:star-bold' : 'solar:star-linear'"
                    size="1.25rem"
                />
            </button>
            <button
                type="button"
                class="action-button icon-action w-full border-control-border bg-control p-0
                    text-content hover:enabled:border-hover-border hover:enabled:bg-divider
                    hover:enabled:text-foreground busy:cursor-wait"
                :class="{ 'is-busy': pendingActions?.rename }"
                :disabled="isDisabled('rename')"
                :title="$msg('Rename')"
                @click="$emit('rename')"
            >
                <Icon
                    name="solar:pen-linear"
                    size="1.25rem"
                />
            </button>
            <button
                type="button"
                class="action-button icon-action delete-button w-full border-danger-border
                    bg-danger-surface p-0 text-danger hover:enabled:border-danger-border
                    hover:enabled:bg-danger-surface hover:enabled:text-danger-hover
                    busy:cursor-wait"
                :class="{ 'is-busy': pendingActions?.delete }"
                :disabled="isDisabled('delete')"
                :title="deleteLabel ?? $msg('Delete')"
                @click="$emit('delete')"
            >
                <Icon
                    name="solar:trash-bin-trash-linear"
                    size="1.25rem"
                />
            </button>
        </div>
        <div
            class="detail-tabs control-track grid grid-cols-3 gap-1 border border-divider bg-input"
            @keydown="navigateTabs"
        >
            <button
                v-for="tab in detailTabs"
                :id="`${itemType}-${tab}-tab`"
                :key="tab"
                type="button"
                class="control-track-item cursor-pointer border-0 bg-transparent px-2 py-1 text-sm
                    leading-normal font-medium text-muted hover:text-foreground
                    focus-visible:outline-2 focus-visible:outline-offset-2
                    focus-visible:outline-accent disabled:cursor-wait is-active:bg-raised
                    is-active:font-semibold is-active:text-foreground"
                :class="{ active: activeTab === tab }"
                :tabindex="activeTab === tab ? 0 : -1"
                :disabled="isDisabled('tabs')"
                @click="chooseTab(tab)"
            >
                <template v-if="tab === 'details'">
                    {{ $msg('Details') }}
                </template>
                <template v-else-if="tab === 'edit'">
                    {{ $msg('Edit') }}
                </template>
                <template v-else>
                    {{ $msg('Share') }}
                </template>
            </button>
        </div>
        <div
            v-show="activeTab === 'details'"
            :id="`${itemType}-details-panel`"
            class="tab-panel min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2
                focus-visible:outline-accent"
            tabindex="0"
        >
            <dl class="file-metadata m-0 overflow-hidden rounded-control border border-divider">
                <div
                    v-for="row in metadata"
                    :key="row.label"
                    class="metadata-row grid grid-cols-[minmax(0,_3fr)_minmax(0,_2fr)] items-start
                        gap-3 border-b border-b-divider px-4 py-2 text-[0.8125rem] leading-normal
                        last:border-b-0"
                >
                    <dt class="text-muted">
                        {{ row.label }}
                    </dt>
                    <dd class="m-0 min-w-0 wrap-anywhere text-content">
                        {{ row.value ?? $msg('Unavailable') }}
                    </dd>
                </div>
            </dl>
        </div>
        <div
            v-show="activeTab === 'edit'"
            :id="`${itemType}-edit-panel`"
            class="tab-panel min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2
                focus-visible:outline-accent"
            tabindex="0"
        >
            <slot name="edit" />
            <ItemTagsEditor
                embedded
                :item-id="itemId"
                :item-type="itemType"
                :tags="tags"
                @changed="$emit('tagsChanged', $event)"
            />
        </div>
        <div
            v-show="activeTab === 'share'"
            :id="`${itemType}-share-panel`"
            class="tab-panel min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2
                focus-visible:outline-accent"
            tabindex="0"
        >
            <ShareBox
                :item-id="itemId"
                :item-type="itemType"
                :initial-state="share"
                embedded
                @changed="$emit('shareChanged', $event)"
            />
        </div>
    </section>
</template>

<script setup lang="ts">
import { detailTabs, nextDetailTab, type DetailTab } from '~/utils/detailTabs'
import type { ShareState } from '~~/shared/types/share'

type DetailAction = 'download' | 'favorite' | 'rename' | 'delete'

interface DetailsInfoCardProps {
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
}

const props = defineProps<DetailsInfoCardProps>()

defineEmits<{
    back: []
    download: []
    favorite: []
    rename: []
    delete: []
    shareChanged: [state: ShareState]
    tagsChanged: [tags: string[]]
}>()

const activeTab = defineModel<DetailTab>({
    default: 'details'
})

const isDisabled = (action: DetailAction | 'tabs') => {
    return props.disabledActions?.[action] ?? props.busy
}

const chooseTab = async (tab: DetailTab) => {
    if (props.selectTab) {
        await props.selectTab(tab)
    } else {
        activeTab.value = tab
    }
}

const navigateTabs = async (event: KeyboardEvent) => {
    if (isDisabled('tabs')) {
        return
    }

    const tab = nextDetailTab(activeTab.value, event.key)

    if (!tab) {
        return
    }

    event.preventDefault()
    await chooseTab(tab)
    await nextTick()
    document.getElementById(`${props.itemType}-${tab}-tab`)?.focus()
}
</script>

<style scoped>
@reference "~/assets/css/tailwind.css";

@layer components {
    .action-button {
        @apply inline-flex min-h-control min-w-0 items-center justify-center gap-2 border;
        @apply cursor-pointer rounded-control text-sm leading-normal font-medium transition-colors duration-200;
        @apply focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-60;
        @apply focus-visible:outline-offset-2 focus-visible:outline-accent max-phone:pr-2 max-phone:pl-2;
    }
}
</style>
