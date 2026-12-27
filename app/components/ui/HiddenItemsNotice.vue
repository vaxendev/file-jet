<template>
    <div
        :class="
            visible
                ? 'flex shrink-0 flex-wrap items-center gap-x-3 text-sm text-muted'
                : 'sr-only'
        "
    >
        <p
            role="status"
            class="m-0"
        >
            {{ message }}
        </p>
        <button
            v-if="visible"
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
const props = defineProps<{
    omitted: boolean
    disabled?: boolean
}>()

const { unlocked, requestUnlock, lock } = useHiddenUnlock()
const { openToast } = useToast()
const locking = ref(false)
// After an unlock here the button stays, so it keeps the focus until the locked list is loaded.
const used = ref(false)
const visible = computed(() => {
    return props.omitted || unlocked.value || used.value
})
const message = computed(() => {
    if (!visible.value) {
        return ''
    }
    return unlocked.value
        ? localize('Hidden items are shown.')
        : localize('Hidden items are locked.')
})

const toggle = async () => {
    // The button stays enabled while locking, so it keeps the keyboard focus.
    if (locking.value) {
        return
    }
    if (!unlocked.value) {
        if (await requestUnlock()) {
            used.value = true
        }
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
