<template>
    <div
        v-if="omitted || unlocked"
        class="flex shrink-0 flex-wrap items-center gap-x-3 text-sm text-muted"
    >
        <p
            role="status"
            class="m-0"
        >
            {{ unlocked ? $msg('Hidden items are shown.') : $msg('Hidden items are locked.') }}
        </p>
        <button
            type="button"
            class="min-h-control cursor-pointer rounded-control font-medium text-accent
                hover:enabled:underline focus-visible:outline-2 focus-visible:outline-offset-2
                focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-45"
            :disabled="disabled"
            @click="toggle"
        >
            {{ unlocked ? $msg('Lock Hidden') : $msg('Unlock Hidden') }}
        </button>
    </div>
</template>

<script setup lang="ts">
defineProps<{
    omitted: boolean
    disabled?: boolean
}>()

const { unlocked, requestUnlock, lock } = useHiddenUnlock()
const { openToast } = useToast()
const locking = ref(false)

const toggle = async () => {
    // The button stays enabled while locking, so it keeps the keyboard focus.
    if (locking.value) {
        return
    }
    if (!unlocked.value) {
        await requestUnlock()
        return
    }

    locking.value = true

    try {
        await lock()
    } catch (error) {
        openToast(resolveApiError(error), 'error')
    } finally {
        locking.value = false
    }
}
</script>
