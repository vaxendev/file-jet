<template>
    <div class="sidebar-panel">
        <NuxtLink
            to="/admin"
            :aria-label="$msg('FileJet administration home')"
            class="logo-area flex h-12 w-fit items-center gap-1 overflow-hidden rounded-control
                px-2 no-underline"
        >
            <BrandMark />
            <div>
                <span class="block text-lg font-bold tracking-tight text-foreground">
                    FileJet
                </span>
                <span
                    class="block text-[0.65rem] font-semibold tracking-[0.18em] text-accent uppercase"
                >
                    {{ $msg('Administration') }}
                </span>
            </div>
        </NuxtLink>
        <nav
            :aria-label="$msg('Admin navigation')"
            class="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto"
        >
            <p class="menu-title mx-3 mb-1 text-xs leading-normal font-medium text-muted">
                {{ $msg('Manage instance') }}
            </p>
            <NuxtLink
                v-for="item in navigation"
                :key="item.to"
                :to="item.to"
                class="sidebar-item"
                :aria-current="active(item.to) ? 'page' : undefined"
            >
                <Icon
                    :name="item.icon"
                    size="20"
                    class="shrink-0"
                    aria-hidden="true"
                />
                <span class="min-w-0 truncate">
                    {{ item.label }}
                </span>
            </NuxtLink>
        </nav>
        <div class="space-y-3 border-t border-divider pt-3">
            <div class="flex min-w-0 items-center gap-3 px-3">
                <span
                    class="grid size-9 shrink-0 place-items-center rounded-small bg-accent/12
                        text-accent"
                >
                    <Icon
                        name="solar:shield-user-linear"
                        size="20"
                        aria-hidden="true"
                    />
                </span>
                <div class="min-w-0">
                    <p class="truncate text-sm font-medium text-foreground">
                        {{ currentUser?.username }}
                    </p>
                    <p class="text-xs text-muted">
                        {{ $msg('Administrator') }}
                    </p>
                </div>
            </div>
            <div class="flex flex-col gap-1">
                <NuxtLink
                    to="/home"
                    @click.capture="followBack($event, '/home')"
                    class="sidebar-item"
                >
                    <Icon
                        name="solar:arrow-left-linear"
                        size="20"
                        class="shrink-0"
                        aria-hidden="true"
                    />
                    <span class="min-w-0 truncate">
                        {{ $msg('Back to workspace') }}
                    </span>
                </NuxtLink>
                <button
                    type="button"
                    class="sidebar-item text-danger!"
                    :disabled="isSigningOut"
                    @click="requestLogout"
                >
                    <Icon
                        name="solar:logout-2-linear"
                        size="20"
                        class="shrink-0"
                        aria-hidden="true"
                    />
                    <span class="min-w-0 truncate">
                        {{ isSigningOut ? $msg('Logging out…') : $msg('Log out') }}
                    </span>
                </button>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import BrandMark from '~/components/ui/BrandMark.vue'

const route = useRoute()
const { followBack } = useBackNavigation()
const currentUser = useAuthUser()
const { isSigningOut, requestLogout } = useAccountActions()
const navigation = [
    {
        to: '/admin',
        get label() {
            return localize('Overview')
        },
        icon: 'solar:widget-2-linear'
    },
    {
        to: '/admin/users',
        get label() {
            return localize('Users')
        },
        icon: 'solar:users-group-rounded-linear'
    },
    {
        to: '/admin/activity',
        get label() {
            return localize('Activity history')
        },
        icon: 'solar:history-linear'
    }
]
const active = (path: string) => {
    return path === '/admin'
        ? route.path === path
        : route.path === path || route.path.startsWith(path + '/')
}
</script>
