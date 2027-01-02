<template>
    <section
        id="receiving"
        tabindex="-1"
        aria-labelledby="receiving-title"
        class="scroll-mt-16 border-t border-divider outline-none"
    >
        <div
            class="mx-auto grid max-w-280 grid-cols-[minmax(0,_1fr)_minmax(0,_1.2fr)] items-start
                gap-x-16 gap-y-8 px-6 py-18 max-laptop:gap-x-10 max-preview:grid-cols-1
                max-mobile:px-4 max-mobile:py-12"
        >
            <div>
                <h2
                    id="receiving-title"
                    class="m-0 text-[1.75rem] leading-tight font-semibold tracking-tight
                        text-balance text-foreground max-mobile:text-2xl"
                >
                    {{ $msg('Receive files from people without an account') }}
                </h2>
                <div
                    class="mt-5 flex max-w-[65ch] flex-col gap-4 text-base leading-[1.6] text-pretty
                        text-content"
                >
                    <p class="m-0">
                        {{
                            $msg(
                                'Create an inbox and send its link. People add their files and can leave a name and a note. They cannot see anything else in your account.'
                            )
                        }}
                    </p>
                    <p class="m-0">
                        {{
                            $msg(
                                'Each file waits until you review it. Approve it and it goes to the folder you choose. Reject it and it is deleted.'
                            )
                        }}
                    </p>
                    <p class="m-0">
                        {{
                            $msg(
                                'You set the size per file, the number of files and the end date.'
                            )
                        }}
                    </p>
                </div>
            </div>
            <div
                class="rounded-panel border border-divider bg-surface"
                @mousedown="keepFocusOnRepeatedClick"
            >
                <p
                    :id="`${id}-intro`"
                    class="m-0 px-6 py-4 text-sm leading-normal font-medium text-foreground
                        max-mobile:px-4"
                >
                    {{ $msg('Try it: review these three files.') }}
                </p>
                <ul
                    :aria-labelledby="`${id}-intro`"
                    class="m-0 list-none p-0"
                >
                    <li
                        v-for="upload in uploads"
                        :key="upload.id"
                        class="flex items-center gap-x-4 gap-y-3 border-t border-divider px-6 py-4
                            max-mobile:flex-wrap max-mobile:px-4"
                    >
                        <Icon
                            :name="getFileIcon(upload.mimeType, upload.name)"
                            size="1.375rem"
                            class="shrink-0 text-accent"
                            aria-hidden="true"
                        />
                        <div class="min-w-0 flex-1">
                            <p
                                :id="`${id}-${upload.id}-name`"
                                class="m-0 text-sm leading-normal font-semibold wrap-anywhere
                                    text-foreground"
                            >
                                {{ upload.name }}
                            </p>
                            <p class="m-0 flex gap-3 text-[0.8125rem] leading-normal text-muted">
                                <span>
                                    {{ upload.sender }}
                                </span>
                                <span class="tabular-nums">
                                    {{ formatFileSize(upload.size) }}
                                </span>
                            </p>
                        </div>
                        <div
                            class="flex min-h-control shrink-0 items-center gap-2 max-mobile:w-full"
                        >
                            <template v-if="upload.review === 'pending'">
                                <button
                                    :id="`${id}-${upload.id}-approve`"
                                    type="button"
                                    :aria-label="$msg('Approve {p0}', { p0: upload.name })"
                                    class="review-button review-approve"
                                    @click="review(upload.id, 'approved')"
                                >
                                    {{ $msg('Approve') }}
                                </button>
                                <button
                                    type="button"
                                    :aria-label="$msg('Reject {p0}', { p0: upload.name })"
                                    class="review-button review-reject"
                                    @click="review(upload.id, 'rejected')"
                                >
                                    {{ $msg('Reject') }}
                                </button>
                            </template>
                            <p
                                v-else
                                :id="`${id}-${upload.id}-status`"
                                role="group"
                                tabindex="-1"
                                :aria-labelledby="
                                    `${id}-${upload.id}-name ${id}-${upload.id}-status`
                                "
                                class="m-0 rounded-small text-sm leading-normal font-medium
                                    focus-visible:outline-2 focus-visible:outline-offset-4
                                    focus-visible:outline-accent"
                                :class="
                                    upload.review === 'approved' ? 'text-foreground' : 'text-danger'
                                "
                            >
                                {{ $msg(reviewLabels[upload.review]) }}
                            </p>
                        </div>
                    </li>
                </ul>
                <div
                    class="flex min-h-18 flex-wrap items-center justify-between gap-x-6 gap-y-3
                        border-t border-divider px-6 py-3.5 max-mobile:px-4"
                >
                    <p
                        aria-live="polite"
                        class="m-0 text-sm leading-normal text-muted tabular-nums"
                    >
                        {{ $msg('Waiting for review: {p0}', { p0: pendingCount }) }}
                    </p>
                    <button
                        v-if="!pendingCount"
                        type="button"
                        class="review-button review-reset"
                        @click="reset"
                    >
                        {{ $msg('Reset example') }}
                    </button>
                </div>
            </div>
        </div>
    </section>
</template>

<script setup lang="ts">
const reviewLabels = {
    pending: 'Pending',
    approved: 'Approved',
    rejected: 'Rejected'
}

const id = useId()
const uploads = ref(createExampleUploads())

const pendingCount = computed(() => {
    return uploads.value.filter(upload => {
        return upload.review === 'pending'
    }).length
})

const focusAfterUpdate = async (elementId: string) => {
    await nextTick()
    document.getElementById(elementId)?.focus()
}

const review = async (uploadId: string, decision: 'approved' | 'rejected') => {
    uploads.value = reviewExampleUpload(uploads.value, uploadId, decision)
    await focusAfterUpdate(`${id}-${uploadId}-status`)
}

const reset = async () => {
    uploads.value = createExampleUploads()
    await focusAfterUpdate(`${id}-${uploads.value[0]?.id}-approve`)
}

const keepFocusOnRepeatedClick = (event: MouseEvent) => {
    if (event.detail > 1) {
        event.preventDefault()
    }
}
</script>

<style scoped>
@reference "~/assets/css/tailwind.css";

@layer components {
    .review-button {
        @apply inline-flex h-control shrink-0 items-center justify-center px-4;
        @apply cursor-pointer rounded-control border text-sm font-medium;
        @apply focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent;
        @apply max-mobile:flex-1;
    }

    .review-approve {
        @apply border-primary bg-primary text-on-primary hover:bg-primary/85;
    }

    .review-reject {
        @apply border-control-border bg-transparent text-danger hover:bg-control;
    }

    .review-reset {
        @apply border-control-border bg-transparent text-content;
        @apply hover:bg-control hover:text-foreground;
        @apply max-mobile:flex-none;
    }
}
</style>
