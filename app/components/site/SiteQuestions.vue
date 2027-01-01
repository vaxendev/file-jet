<template>
    <section
        id="questions"
        aria-labelledby="questions-title"
        class="scroll-mt-20 border-t border-divider"
    >
        <div
            class="mx-auto grid max-w-280 grid-cols-[minmax(0,_1fr)_minmax(0,_2fr)] items-start gap-x-16
                gap-y-6 px-6 py-18 max-laptop:gap-x-10 max-preview:grid-cols-1 max-mobile:px-4
                max-mobile:py-12"
        >
            <div>
                <h2
                    id="questions-title"
                    class="m-0 text-[1.75rem] leading-tight font-semibold tracking-tight
                        text-foreground max-mobile:text-2xl"
                >
                    {{ $msg('Questions') }}
                </h2>
                <p class="mt-4 mb-0 max-w-[65ch] text-base leading-[1.6] text-pretty text-content">
                    {{
                        $msg(
                            'Accounts are created by an administrator. There is no public sign-up.'
                        )
                    }}
                </p>
            </div>
            <div class="border-y border-divider">
                <details
                    v-for="item in items"
                    :key="item.question"
                    class="group border-divider not-first:border-t"
                >
                    <summary
                        class="flex min-h-control cursor-pointer list-none items-center justify-between
                            gap-4 rounded-small py-4 text-base leading-normal font-semibold
                            text-foreground focus-visible:outline-2 focus-visible:outline-offset-4
                            focus-visible:outline-accent [&::-webkit-details-marker]:hidden"
                    >
                        {{ item.question }}
                        <Icon
                            name="solar:alt-arrow-down-linear"
                            size="1.125rem"
                            class="shrink-0 text-secondary group-open:rotate-180"
                            aria-hidden="true"
                        />
                    </summary>
                    <p
                        class="m-0 max-w-[65ch] pt-1.5 pr-8 pb-5 text-base leading-[1.6] text-pretty
                            text-content"
                    >
                        {{ item.answer }}
                    </p>
                </details>
            </div>
        </div>
    </section>
</template>

<script setup lang="ts">
const items = computed(() => {
    return [
        {
            question: localize('How do I get an account?'),
            answer: localize(
                'Ask the person who runs this FileJet. An administrator creates your account and sets your storage limit.'
            )
        },
        {
            question: localize('Does someone opening my link need an account?'),
            answer: localize(
                'No. Anyone with the link can open it. If you set a password, they need that too.'
            )
        },
        {
            question: localize('What happens if an upload is interrupted?'),
            answer: localize(
                'It continues from the last saved part. After a page reload, choose the same file and destination in the same browser within 24 hours of starting the upload.'
            )
        },
        {
            question: localize('How large can a file be?'),
            answer: localize(
                'Up to 1 GB per file in your own account, within your storage limit. Files sent to an inbox can be up to 25 MB each, or less if the owner sets a lower limit.'
            )
        },
        {
            question: localize('Which languages are available?'),
            answer: localize(
                'English, Turkish and German. You can change the language at the top of this page. FileJet keeps your choice after you sign in.'
            )
        }
    ]
})
</script>
