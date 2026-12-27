<template>
    <div
        class="admin-shell flex h-dvh min-h-0 gap-5 bg-canvas p-5 text-foreground max-laptop:gap-0
            max-laptop:p-3 max-mobile:p-2"
    >
        <aside
            class="min-h-0 shrink-0 max-laptop:hidden"
            :aria-label="$msg('Administration sidebar')"
        >
            <AdminNavigation />
        </aside>
        <dialog
            ref="navigationDialog"
            :aria-label="$msg('Administration menu')"
            class="navigation-dialog"
            @click.self="closeNavigation"
            @close="mobileMenuOpen = false"
        >
            <div
                class="navigation-sheet"
                @click="onNavigationClick"
            >
                <button
                    type="button"
                    :aria-label="$msg('Close administration menu')"
                    class="navigation-close"
                    @click="closeNavigation"
                >
                    <Icon
                        name="solar:close-circle-linear"
                        size="24"
                        aria-hidden="true"
                    />
                </button>
                <AdminNavigation />
            </div>
        </dialog>
        <div class="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
            <header
                class="flex h-16 shrink-0 items-center justify-between gap-3 rounded-panel border
                    border-divider bg-surface px-4"
            >
                <div class="flex min-w-0 items-center gap-3">
                    <button
                        type="button"
                        class="admin-header-button min-[1101px]:hidden"
                        :aria-label="$msg('Open administration menu')"
                        :aria-expanded="mobileMenuOpen"
                        @click="openNavigation"
                    >
                        <Icon
                            name="solar:hamburger-menu-linear"
                            size="21"
                            aria-hidden="true"
                        />
                    </button>
                    <div class="min-w-0">
                        <p
                            class="text-[0.65rem] font-semibold tracking-[0.16em] text-muted uppercase"
                        >
                            {{ $msg('Administration') }}
                        </p>
                        <p class="mt-0.5 truncate text-sm font-medium text-foreground">
                            {{ $msg(pageTitle) }}
                        </p>
                    </div>
                </div>
                <div class="flex shrink-0 items-center gap-3">
                    <span
                        class="rounded-control border border-accent/20 bg-accent/8 px-2.5 py-1
                            text-[0.65rem] font-semibold tracking-wider text-accent uppercase
                            max-mobile:hidden"
                    >
                        {{ $msg('Admin console') }}
                    </span>
                    <button
                        type="button"
                        class="admin-header-button"
                        :disabled="!preferencesLoaded"
                        :aria-label="
                            resolvedTheme === 'dark'
                                ? $msg('Switch to light theme')
                                : $msg('Switch to dark theme')
                        "
                        @click="toggleTheme"
                    >
                        <Icon
                            :name="
                                resolvedTheme === 'dark'
                                    ? 'solar:sun-2-linear'
                                    : 'solar:moon-linear'
                            "
                            size="20"
                            aria-hidden="true"
                        />
                    </button>
                </div>
            </header>
            <main
                id="admin-content"
                data-scroll
                class="admin-content min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain"
            >
                <div>
                    <div class="mx-auto w-full max-w-360">
                        <slot />
                    </div>
                </div>
            </main>
        </div>
    </div>
</template>

<script setup lang="ts">
import { useMediaQuery } from '@vueuse/core'
import AdminNavigation from '~/components/admin/AdminNavigation.vue'

const route = useRoute()
const pageTitle = computed(() => {
    if (route.path.startsWith('/admin/users')) {
        return 'Users'
    } else if (route.path.startsWith('/admin/activity')) {
        return localize('Activity history')
    } else {
        return 'Overview'
    }
})
const { resolvedTheme, setTheme } = useTheme()
const { preferencesLoaded } = usePreferences()
const toggleTheme = () => {
    return setTheme(resolvedTheme.value === 'dark' ? 'light' : 'dark')
}
const navigationDialog = ref<HTMLDialogElement | null>(null)
const mobileMenuOpen = ref(false)
const isWide = useMediaQuery('(min-width: 1101px)')
const openNavigation = () => {
    navigationDialog.value?.showModal()
    mobileMenuOpen.value = true
}
const closeNavigation = () => {
    navigationDialog.value?.close()
    mobileMenuOpen.value = false
}
const onNavigationClick = (event: MouseEvent) => {
    if (
        (event.target as Element).closest('a, button:not([aria-label="Close administration menu"])')
    ) {
        closeNavigation()
    }
}
watch(() => {
    return route.fullPath
}, closeNavigation)
watch(isWide, wide => {
    if (wide) {
        closeNavigation()
    }
})
</script>

<style scoped>
@reference "~/assets/css/tailwind.css";
@layer components {
    .admin-header-button {
        @apply grid size-control shrink-0 cursor-pointer place-items-center rounded-control border border-control-border bg-surface text-muted hover:bg-control hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50;
    }
}
</style>
