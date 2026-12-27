<template>
    <Teleport to="#teleports">
        <dialog
            ref="dialog"
            :aria-labelledby="titleId"
            :aria-describedby="prompt ? messageId : undefined"
            class="m-auto max-h-[calc(100dvh_-_2rem)] w-[min(24rem,calc(100%_-_2rem))]
                overflow-y-auto rounded-panel border border-divider bg-surface p-0 text-foreground
                backdrop:bg-black/65"
            @cancel.prevent="cancel"
            @close="closed"
            v-on="backdrop"
        >
            <form
                class="flex flex-col gap-4 p-6"
                @submit.prevent="submit"
            >
                <h2
                    :id="titleId"
                    class="text-lg font-semibold text-foreground"
                >
                    {{ $msg('Unlock Hidden') }}
                </h2>
                <p
                    v-if="prompt"
                    :id="messageId"
                    class="text-sm leading-6 text-label"
                >
                    {{ $msg(prompt.message) }}
                </p>
                <p
                    v-if="!configured"
                    role="status"
                    class="text-sm leading-6 text-label"
                >
                    {{ $msg('Set a Hidden password first.') }}
                </p>
                <label
                    v-else
                    class="flex flex-col gap-2 text-sm text-label"
                >
                    {{ $msg('Hidden password') }}
                    <input
                        ref="passwordInput"
                        v-model="password"
                        class="inbox-input"
                        type="password"
                        autocomplete="current-password"
                        maxlength="128"
                        required
                        :readonly="submitting"
                        :aria-invalid="Boolean(error)"
                        :aria-describedby="error ? errorId : undefined"
                    />
                </label>
                <p
                    v-if="configured && error"
                    :id="errorId"
                    role="alert"
                    class="text-sm text-danger"
                >
                    {{ error }}
                </p>
                <div class="flex flex-wrap justify-end gap-2">
                    <button
                        type="button"
                        class="inbox-button max-mobile:grow"
                        :disabled="submitting"
                        @click="cancel"
                    >
                        {{ $msg('Cancel') }}
                    </button>
                    <button
                        v-if="configured"
                        type="submit"
                        class="inbox-button inbox-primary max-mobile:grow"
                        :class="
                            unlockRequest?.action === 'delete'
                                ? 'border-red-700! bg-red-700! hover:bg-red-600!'
                                : ''
                        "
                        :disabled="checking || submitting"
                        :aria-busy="submitting"
                    >
                        {{ $msg(prompt?.confirm ?? 'Unlock Hidden') }}
                    </button>
                    <NuxtLink
                        v-else
                        to="/settings/hidden"
                        class="inbox-button inbox-primary no-underline max-mobile:grow"
                        @click="resolveUnlock(false)"
                    >
                        {{ $msg('Set a Hidden password') }}
                    </NuxtLink>
                </div>
            </form>
        </dialog>
    </Teleport>
</template>

<script setup lang="ts">
import type { HiddenAction } from '~/composables/ui/useHiddenUnlock'
import { createFocusReturn } from '~/utils/focusReturn'
import { modalBackdrop } from '~/utils/modalBackdrop'

const promptLabels: Record<
    HiddenAction,
    {
        message: string
        confirm: string
    }
> = {
    trash: {
        message: 'Hidden items inside will also move to Trash.',
        confirm: 'Unlock and move'
    },
    restore: {
        message: 'Hidden items will also be restored. They stay hidden.',
        confirm: 'Unlock and restore'
    },
    delete: {
        message: 'Hidden items will also be permanently deleted. This cannot be undone.',
        confirm: 'Unlock and delete'
    },
    destination: {
        message: 'The destination folder is hidden.',
        confirm: 'Unlock and save'
    }
}

const app = useNuxtApp()
const route = useRoute()
const { unlockRequest, resolveUnlock } = useHiddenUnlock()
const { password, submitting, error, unlock } = useHiddenPassword()

const dialog = ref<HTMLDialogElement | null>(null)
const passwordInput = ref<HTMLInputElement | null>(null)
const prompt = computed(() => {
    const action = unlockRequest.value?.action

    return action ? promptLabels[action] : null
})
const configured = ref(true)
const checking = ref(false)

const id = useId()
const titleId = `${id}-title`
const messageId = `${id}-message`
const errorId = `${id}-error`

let focusReturn: ReturnType<typeof createFocusReturn> | undefined

onMounted(() => {
    focusReturn = createFocusReturn(document, () => {
        return dialog.value
    })
    document.addEventListener('focusin', focusReturn.remember)
    // Safari does not focus a clicked button, and a click elsewhere fires no focus event.
    document.addEventListener('pointerdown', focusReturn.remember, true)
})
onBeforeUnmount(() => {
    if (focusReturn) {
        focusReturn.stop()
        document.removeEventListener('focusin', focusReturn.remember)
        document.removeEventListener('pointerdown', focusReturn.remember, true)
    }
})

const cancel = () => {
    if (!submitting.value) {
        resolveUnlock(false)
    }
}
const backdrop = modalBackdrop(cancel)

// Browsers may close a dialog without asking when Escape is pressed twice.
const closed = () => {
    if (unlockRequest.value) {
        resolveUnlock(false)
    }
}

const checkAccess = async () => {
    checking.value = true

    try {
        configured.value = (await app.$hiddenAccess.status()).configured
    } catch (failure) {
        error.value = resolveApiError(failure)
    } finally {
        checking.value = false
    }
}

const submit = async () => {
    if (checking.value || !configured.value) {
        return
    }

    const request = unlockRequest.value
    const access = await unlock(false, () => {
        configured.value = false
    })

    if (unlockRequest.value !== request) {
        if (access) {
            await app.$hiddenAccess.lock().catch(() => {
                return undefined
            })
        }
        return
    }
    if (access) {
        resolveUnlock(true)
        return
    }

    await nextTick()
    passwordInput.value?.focus()
    passwordInput.value?.select()
}

watch(
    unlockRequest,
    async request => {
        if (!request) {
            password.value = ''
            dialog.value?.close()
            focusReturn?.restore()
            return
        }

        password.value = ''
        error.value = ''
        configured.value = true
        void checkAccess()
        await nextTick()

        if (unlockRequest.value && dialog.value && !dialog.value.open) {
            dialog.value.showModal()
            passwordInput.value?.focus()
        }
    },
    {
        flush: 'post'
    }
)

watch(
    () => {
        return route.path
    },
    () => {
        if (unlockRequest.value) {
            resolveUnlock(false)
        }
    }
)
</script>
