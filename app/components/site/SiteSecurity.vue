<template>
    <section
        id="security"
        tabindex="-1"
        aria-labelledby="security-title"
        class="scroll-mt-16 border-t border-divider outline-none"
    >
        <div class="mx-auto max-w-280 px-6 py-18 max-mobile:px-4 max-mobile:py-12">
            <h2
                id="security-title"
                class="m-0 text-[1.75rem] leading-tight font-semibold tracking-tight text-balance
                    text-foreground max-mobile:text-2xl"
            >
                {{ $msg('Privacy and security') }}
            </h2>
            <div class="mt-8 grid grid-cols-3 gap-y-3 max-tablet:mt-3 max-tablet:block">
                <div
                    v-for="topic in topics"
                    :key="topic.title"
                    class="row-span-2 grid grid-rows-subgrid border-divider px-8 not-first:border-l
                        first:pl-0 last:pr-0 max-laptop:px-6 max-tablet:block max-tablet:px-0
                        max-tablet:py-5
                        max-tablet:not-first:border-t max-tablet:not-first:border-l-0
                        max-tablet:last:pb-0"
                >
                    <h3
                        class="m-0 text-lg leading-snug font-semibold text-balance text-foreground"
                    >
                        {{ topic.title }}
                    </h3>
                    <p
                        class="m-0 max-w-[65ch] text-base leading-[1.6] text-pretty text-content
                            max-tablet:mt-3"
                    >
                        {{ topic.text }}
                    </p>
                </div>
            </div>
        </div>
    </section>
</template>

<script setup lang="ts">
const topics = computed(() => {
    return [
        {
            title: localize('A separate password for hidden items'),
            text: localize(
                'Hidden items leave your regular lists and their share links stop working. Hidden opens with its own password and locks again after 15 minutes or when you leave.'
            )
        },
        {
            title: localize('Files are scanned for malware'),
            text: localize(
                'A file cannot be opened or downloaded until its scan succeeds. If a threat is found, the file is quarantined. No scanner catches everything.'
            )
        },
        {
            title: localize('A history of changes'),
            text: localize(
                'Activity history shows uploads, moves, shares and deletions in your account. Filter it by type, action or date.'
            )
        }
    ]
})
</script>
