<template>
    <footer class="border-t border-divider">
        <div class="mx-auto max-w-280 px-6 max-mobile:px-4">
            <div
                class="grid grid-cols-[minmax(0,_1fr)_minmax(0,_1fr)_auto] items-start gap-x-12
                    gap-y-8 py-12 max-tablet:grid-cols-1 max-mobile:py-10"
            >
                <div>
                    <NuxtLink
                        to="/"
                        class="flex h-12 w-fit items-center gap-1 rounded-control no-underline
                            focus-visible:outline-2 focus-visible:outline-offset-2
                            focus-visible:outline-accent"
                        @click="returnToStart"
                    >
                        <BrandMark />
                        <span class="text-xl font-bold tracking-tight text-foreground">
                            FileJet
                        </span>
                    </NuxtLink>
                    <p class="mt-3 mb-0 text-sm leading-[1.6] text-balance text-content">
                        {{
                            $msg('A place to store, share and receive files, and to keep notes.')
                        }}
                    </p>
                </div>
                <nav
                    :aria-label="$msg('Footer links')"
                    class="grid grid-cols-2 gap-x-6"
                >
                    <NuxtLink
                        v-for="section in siteSections"
                        :key="section.id"
                        :to="{ path: '/', hash: '#' + section.id }"
                        class="flex min-h-control items-center rounded-control text-sm
                            text-secondary no-underline hover:text-foreground
                            focus-visible:outline-2 focus-visible:outline-accent"
                        @click="focusSection($event, section.id)"
                    >
                        {{ section.label }}
                    </NuxtLink>
                </nav>
                <div class="col-start-3 flex h-12 items-center gap-3 max-tablet:col-start-1">
                    <div class="w-40">
                        <LanguageSelector />
                    </div>
                    <NuxtLink
                        to="/login"
                        class="flex h-control items-center rounded-control border
                            border-control-border px-4 text-sm font-semibold whitespace-nowrap
                            text-foreground no-underline hover:bg-control focus-visible:outline-2
                            focus-visible:outline-offset-3 focus-visible:outline-accent"
                    >
                        {{ $msg('Sign in') }}
                    </NuxtLink>
                </div>
            </div>
            <p class="m-0 border-t border-divider py-6 text-sm leading-[1.6] text-muted">
                {{
                    $msg('Accounts are created by an administrator. There is no public sign-up.')
                }}
            </p>
        </div>
    </footer>
</template>

<script setup lang="ts">
const returnToStart = (event: MouseEvent) => {
    scrollToTop(event)
    focusSection(event, 'content')
}
</script>
