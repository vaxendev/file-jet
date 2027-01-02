<template>
    <header class="sticky top-0 z-10 border-b border-divider bg-canvas">
        <div
            class="mx-auto flex h-16 max-w-280 items-center gap-6 px-6 max-mobile:px-4
                max-phone:gap-2"
        >
            <NuxtLink
                to="/"
                class="flex h-12 shrink-0 items-center gap-1 rounded-control no-underline
                    focus-visible:outline-2 focus-visible:outline-offset-2
                    focus-visible:outline-accent"
                @click="scrollToTop"
            >
                <BrandMark />
                <span
                    class="text-xl font-bold tracking-tight text-foreground max-phone:sr-only"
                >
                    FileJet
                </span>
            </NuxtLink>
            <nav
                :aria-label="$msg('Page sections')"
                class="flex items-center gap-1 max-laptop:hidden"
            >
                <NuxtLink
                    v-for="section in siteSections"
                    :key="section.id"
                    :to="{ path: '/', hash: '#' + section.id }"
                    class="flex h-control items-center rounded-control px-3 text-sm font-medium
                        text-secondary no-underline hover:text-foreground focus-visible:outline-2
                        focus-visible:outline-accent"
                    @click="focusSection($event, section.id)"
                >
                    {{ section.label }}
                </NuxtLink>
            </nav>
            <div class="ml-auto flex shrink-0 items-center gap-3 max-phone:gap-1.5">
                <div class="w-40 max-phone:w-32">
                    <LanguageSelector />
                </div>
                <NuxtLink
                    to="/login"
                    class="flex h-control items-center rounded-control bg-primary px-4 text-sm
                        font-semibold whitespace-nowrap text-on-primary no-underline
                        hover:bg-primary/85 focus-visible:outline-2 focus-visible:outline-offset-3
                        focus-visible:outline-accent max-phone:px-3"
                >
                    {{ $msg('Sign in') }}
                </NuxtLink>
            </div>
        </div>
    </header>
</template>
