<template>
    <section
        id="library"
        tabindex="-1"
        aria-labelledby="library-title"
        class="scroll-mt-16 border-t border-divider outline-none"
    >
        <div class="mx-auto max-w-280 px-6 py-18 max-mobile:px-4 max-mobile:py-12">
            <h2
                id="library-title"
                class="m-0 text-[1.75rem] leading-tight font-semibold tracking-tight text-balance
                    text-foreground max-mobile:text-2xl"
            >
                {{ $msg('Files, folders and notes in one place') }}
            </h2>
            <div class="mt-6 rounded-panel border border-divider bg-surface">
                <table class="w-full table-fixed border-collapse text-left text-sm leading-normal">
                    <caption class="sr-only">
                        {{ $msg('Example folder') }}
                    </caption>
                    <thead>
                        <tr>
                            <th
                                scope="col"
                                class="library-cell w-1/2 font-medium text-heading-muted
                                    max-mobile:w-[68%]"
                            >
                                {{ $msg('Name') }}
                            </th>
                            <th
                                scope="col"
                                class="library-cell font-medium text-heading-muted
                                    max-mobile:hidden"
                            >
                                {{ $msg('Type') }}
                            </th>
                            <th
                                scope="col"
                                class="library-cell font-medium text-heading-muted"
                            >
                                {{ $msg('Size') }}
                            </th>
                            <th
                                scope="col"
                                class="library-cell font-medium text-heading-muted
                                    max-mobile:hidden"
                            >
                                {{ $msg('Modified') }}
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for="item in exampleItems"
                            :key="item.name"
                            class="border-t border-divider"
                        >
                            <th
                                scope="row"
                                class="library-cell font-semibold text-foreground"
                            >
                                <span class="flex items-center gap-3">
                                    <Icon
                                        :name="itemIcon(item)"
                                        size="1.25rem"
                                        class="shrink-0 text-accent"
                                        aria-hidden="true"
                                    />
                                    <span class="min-w-0 wrap-anywhere">
                                        {{ item.name }}
                                    </span>
                                </span>
                            </th>
                            <td class="library-cell text-content max-mobile:hidden">
                                {{ itemType(item) }}
                            </td>
                            <td class="library-cell whitespace-nowrap text-content tabular-nums">
                                {{ item.size === null ? '—' : formatFileSize(item.size) }}
                            </td>
                            <td class="library-cell text-content tabular-nums max-mobile:hidden">
                                {{ formatExampleDate(item.modified, currentLocaleTag()) }}
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <dl class="m-0 mt-4 grid grid-cols-2 max-tablet:grid-cols-1">
                <div
                    v-for="fact in facts"
                    :key="fact.title"
                    class="border-divider py-7 odd:pr-6 even:pl-6 nth-[n+3]:border-t nth-[n+3]:pb-0
                        max-tablet:px-0! max-tablet:py-5! max-tablet:not-first:border-t
                        max-tablet:last:pb-0!"
                >
                    <dt class="text-lg leading-snug font-semibold text-foreground">
                        {{ fact.title }}
                    </dt>
                    <dd
                        class="m-0 mt-2 max-w-[65ch] text-base leading-[1.6] text-pretty text-content"
                    >
                        {{ fact.text }}
                    </dd>
                </div>
            </dl>
        </div>
    </section>
</template>

<script setup lang="ts">
const facts = computed(() => {
    return [
        {
            title: localize('Uploads continue'),
            text: localize(
                'A short interruption does not restart the upload. If it stops or you close the page, choose the same file and destination in the same browser within 24 hours of starting it, and it continues where it left off.'
            )
        },
        {
            title: localize('Earlier versions'),
            text: localize(
                'Recent versions of a file or note stay in its history. Open one and restore it when you need it.'
            )
        },
        {
            title: localize('Notes without a connection'),
            text: localize(
                'Prepare a note for offline use, edit it without a connection, and sync it when you are back online.'
            )
        },
        {
            title: localize('Finding and restoring'),
            text: localize(
                'Mark favorites, add tags and search. Deleted items go to Trash, where you can restore them.'
            )
        }
    ]
})

const itemIcon = (item: ExampleItem) => {
    if (item.kind === 'folder') {
        return 'solar:folder-bold'
    }
    if (item.kind === 'note') {
        return 'solar:notebook-bold'
    }
    return getFileIcon(item.mimeType, item.name)
}

const itemType = (item: ExampleItem) => {
    return item.kind === 'file' ? getFileType(item.name) : localizeItemType(item.kind)
}
</script>

<style scoped>
@reference "~/assets/css/tailwind.css";

@layer components {
    .library-cell {
        @apply px-6 py-3.5 align-middle max-mobile:px-4;
    }
}
</style>
