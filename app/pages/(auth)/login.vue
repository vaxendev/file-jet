<template>
    <div class="login-page flex min-h-dvh w-full items-center justify-center bg-canvas p-4">
        <div
            class="login-card flex w-full max-w-152 flex-col rounded-panel border
                border-control-border bg-surface p-8 max-mobile:p-5"
        >
            <h2
                class="m-0 mb-14 font-login text-[1.8rem]
                    text-foreground"
            >
                {{ $msg('Login') }}
            </h2>
            <div class="form-group m-0 mb-8 flex flex-col gap-[0.3rem]">
                <label
                    class="block font-login text-sm leading-[inherit]
                        font-medium text-foreground uppercase"
                >{{ $msg('Username') }}<i class="ml-1 text-danger not-italic">*</i></label>
                <input
                    class="h-control w-full rounded-control border border-control-border bg-control
                        px-3 text-base leading-[inherit] text-foreground outline-none focus:border
                        focus:border-highlight"
                    type="text"
                    v-model="username"
                />
            </div>
            <div class="form-group m-0 mb-8 flex flex-col gap-[0.3rem]">
                <label
                    class="block font-login text-sm leading-[inherit]
                        font-medium text-foreground uppercase"
                >{{ $msg('Password') }}<i class="ml-1 text-danger not-italic">*</i></label>
                <div class="input-box relative w-full">
                    <input
                        class="h-control w-full rounded-control border border-control-border
                            bg-control px-3 pr-12 text-base leading-[inherit] text-foreground
                            outline-none focus:border focus:border-highlight"
                        :type="isView ? 'text' : 'password'"
                        @keyup.enter="handleLogin"
                        v-model="password"
                    />
                    <button
                        v-if="password.length > 0"
                        @click="isView = !isView"
                        class="password-icon absolute top-1/2 right-[0.6rem] flex size-8
                            -translate-y-1/2 cursor-pointer items-center justify-center
                            rounded-control border-0 bg-control text-[1.1rem] text-foreground
                            transition-colors duration-300 hover:bg-divider"
                    >
                        <Icon :name="isView ? 'lucide:eye' : 'lucide:eye-closed'" />
                    </button>
                </div>
            </div>
            <div class="login-actions flex gap-3">
                <button
                    @click="handleLogin"
                    class="login-btn h-control flex-1 cursor-pointer rounded-control border
                        border-highlight bg-highlight px-2.5 py-0 text-[1.1rem] text-on-primary
                        transition-colors duration-300 hover:border-foreground"
                >
                    <Icon name="lucide:lock" />
                    {{ $msg('Login') }}
                </button>
                <button
                    class="auth-btn flex size-control shrink-0 cursor-pointer items-center
                        justify-center rounded-control border border-control-border bg-control
                        text-2xl leading-[inherit] text-foreground transition-colors duration-300
                        hover:border-highlight"
                >
                    <Icon name="lucide:fingerprint" />
                </button>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { loginSchema } from '~~/shared/schemas/auth'

const { locale } = useI18n()
const title = ref(`${localize('Login')} · FileJet`)

watch(locale, () => {
    title.value = `${localize('Login')} · FileJet`
})

useHead({
    get title() {
        return title.value
    }
})

const username = ref('')
const password = ref('')
const isView = ref(false)

const currentUser = useAuthUser()

const { openToast } = useToast()

const handleLogin = async () => {
    const result = loginSchema.safeParse({
        username: username.value,
        password: password.value
    })

    if (!result.success) {
        openToast(
            localize(result.error.issues[0]?.message || 'Invalid credentials.'),
            'error'
        )

        return
    }

    try {
        await $fetch('/api/auth/login', {
            method: 'POST',
            body: {
                username: username.value,
                password: password.value
            }
        })

        const user = await $fetch('/api/users/@me')

        currentUser.value = user

        openToast(localize('Logged in successfully'), 'success')

        await navigateTo('/home')
    } catch (e: any) {
        openToast(resolveApiError(e, localize('Login failed')), 'error')
    }
}
</script>
