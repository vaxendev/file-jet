<template>
    <section
        id="sharing"
        tabindex="-1"
        aria-labelledby="sharing-title"
        class="scroll-mt-16 pt-14 outline-none max-mobile:pt-12"
    >
        <div class="flex flex-wrap items-baseline gap-x-5 gap-y-1">
            <h2
                id="sharing-title"
                class="m-0 text-[1.75rem] leading-tight font-semibold tracking-tight
                    text-foreground max-mobile:text-2xl"
            >
                {{ $msg('Try a share link') }}
            </h2>
            <p class="m-0 text-sm leading-[1.6] text-muted">
                {{ $msg('This is an example. No file is uploaded.') }}
            </p>
        </div>
        <div class="mt-5 rounded-panel border border-divider bg-surface">
            <div class="grid grid-cols-2 max-tablet:grid-cols-1">
                <section
                    :aria-labelledby="`${id}-owner`"
                    class="flex min-w-0 flex-col gap-5 border-r border-divider p-6
                        max-tablet:border-r-0 max-tablet:border-b max-mobile:p-4"
                >
                    <h3
                        :id="`${id}-owner`"
                        class="m-0 text-lg leading-snug font-semibold text-foreground"
                    >
                        {{ $msg('What you set') }}
                    </h3>
                    <p class="m-0 flex items-center gap-2 text-sm font-medium text-content">
                        <Icon
                            :name="getFileIcon('application/zip', fileName)"
                            size="1.25rem"
                            class="shrink-0 text-accent"
                            aria-hidden="true"
                        />
                        {{ fileName }}
                    </p>
                    <div class="flex flex-col gap-2">
                        <label
                            :for="`${id}-password-enabled`"
                            class="flex min-h-6 w-fit cursor-pointer items-center gap-2 text-sm
                                leading-normal text-content"
                        >
                            <input
                                :id="`${id}-password-enabled`"
                                v-model="hasPassword"
                                type="checkbox"
                                class="m-0 size-4 rounded-small accent-primary
                                    focus-visible:outline-2 focus-visible:outline-offset-2
                                    focus-visible:outline-accent"
                            />
                            {{ $msg('Password protection') }}
                        </label>
                        <template v-if="state.hasPassword">
                            <label
                                :for="`${id}-sample-password`"
                                class="mt-2 text-sm leading-normal text-content"
                            >
                                {{ $msg('Link password') }}
                            </label>
                            <input
                                :id="`${id}-sample-password`"
                                :value="sampleSharePassword"
                                type="text"
                                autocomplete="off"
                                readonly
                                class="example-field"
                            />
                        </template>
                    </div>
                    <div class="flex flex-col gap-2">
                        <label
                            :for="`${id}-expiry`"
                            class="text-sm leading-normal text-content"
                        >
                            {{ $msg('Link expiration') }}
                        </label>
                        <div class="relative">
                            <select
                                :id="`${id}-expiry`"
                                v-model="expiry"
                                class="example-field example-select"
                            >
                                <option value="never">
                                    {{ $msg('Never') }}
                                </option>
                                <option value="1">
                                    {{ $msg('1 day') }}
                                </option>
                                <option value="7">
                                    {{ $msg('7 days') }}
                                </option>
                                <option value="30">
                                    {{ $msg('30 days') }}
                                </option>
                            </select>
                            <Icon
                                name="solar:alt-arrow-down-linear"
                                class="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2
                                    text-secondary"
                                aria-hidden="true"
                            />
                        </div>
                    </div>
                    <div class="flex flex-col gap-2">
                        <label
                            :for="`${id}-limit`"
                            class="text-sm leading-normal text-content"
                        >
                            {{ $msg('Download limit') }}
                        </label>
                        <input
                            :id="`${id}-limit`"
                            ref="limitField"
                            :value="limitText"
                            type="number"
                            min="1"
                            max="1000000"
                            step="1"
                            autocomplete="off"
                            :placeholder="$msg('Unlimited')"
                            :aria-invalid="isLimitInvalid"
                            :aria-describedby="isLimitInvalid ? `${id}-limit-error` : undefined"
                            class="example-field"
                            @input="checkLimit"
                            @change="applyLimit"
                        />
                        <p
                            v-if="isLimitInvalid"
                            :id="`${id}-limit-error`"
                            role="alert"
                            class="m-0 text-[0.8125rem] leading-normal text-danger"
                        >
                            {{ $msg('Download limit must be between 1 and 1,000,000.') }}
                        </p>
                        <div class="flex flex-wrap gap-x-4 gap-y-2">
                            <button
                                type="button"
                                class="example-quick-button"
                                @click="chooseLimit(1)"
                            >
                                {{ $msg('One download') }}
                            </button>
                            <button
                                type="button"
                                class="example-quick-button"
                                @click="chooseLimit(null)"
                            >
                                {{ $msg('Unlimited') }}
                            </button>
                        </div>
                    </div>
                    <p class="mt-auto mb-0 text-[0.8125rem] leading-normal text-muted">
                        {{ ownerDescription }}
                    </p>
                </section>
                <section
                    :aria-labelledby="`${id}-recipient`"
                    class="flex min-w-0 flex-col gap-5 p-6 max-mobile:p-4"
                >
                    <h3
                        :id="`${id}-recipient`"
                        ref="recipientHeading"
                        tabindex="-1"
                        class="m-0 w-fit rounded-small text-lg leading-snug font-semibold
                            text-foreground focus-visible:outline-2
                            focus-visible:outline-offset-4 focus-visible:outline-accent"
                    >
                        {{ $msg('What the recipient sees') }}
                    </h3>
                    <div class="flex flex-col gap-2">
                        <label
                            :for="`${id}-opened`"
                            class="text-sm leading-normal text-content"
                        >
                            {{ $msg('When the link is opened') }}
                        </label>
                        <div class="relative">
                            <select
                                :id="`${id}-opened`"
                                v-model="openedAfterDays"
                                class="example-field example-select"
                            >
                                <option
                                    v-for="day in shareExampleDays"
                                    :key="day"
                                    :value="day"
                                >
                                    {{ dayLabels[day] }}
                                </option>
                            </select>
                            <Icon
                                name="solar:alt-arrow-down-linear"
                                class="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2
                                    text-secondary"
                                aria-hidden="true"
                            />
                        </div>
                    </div>
                    <div
                        class="flex min-h-80 flex-1 flex-col items-center justify-center gap-3
                            border-t border-divider pt-5 text-center max-laptop:min-h-84
                            max-mobile:min-h-92"
                        @mousedown="keepFocusAfterChange"
                    >
                        <form
                            v-if="view === 'password'"
                            class="flex w-full max-w-84 flex-col items-center gap-2.5"
                            @submit.prevent="unlock"
                        >
                            <Icon
                                name="solar:lock-keyhole-linear"
                                size="2.25rem"
                                class="text-accent"
                                aria-hidden="true"
                            />
                            <h4 class="example-view-title">
                                {{ $msg('Password Protected') }}
                            </h4>
                            <p class="m-0 text-sm font-medium wrap-anywhere text-content">
                                {{ fileName }}
                            </p>
                            <p class="example-view-text">
                                {{ $msg('This file is protected by a password.') }}
                            </p>
                            <div class="flex w-full flex-col gap-2 text-left">
                                <label
                                    :for="`${id}-password`"
                                    class="text-sm leading-normal text-content"
                                >
                                    {{ $msg('Password') }}
                                </label>
                                <input
                                    :id="`${id}-password`"
                                    ref="passwordField"
                                    v-model="enteredPassword"
                                    type="text"
                                    autocomplete="off"
                                    autocapitalize="none"
                                    spellcheck="false"
                                    maxlength="128"
                                    :aria-invalid="isPasswordWrong"
                                    :aria-describedby="
                                        isPasswordWrong ? `${id}-password-error` : undefined
                                    "
                                    class="example-field"
                                    @input="isPasswordWrong = false"
                                />
                                <p
                                    v-if="isPasswordWrong"
                                    :id="`${id}-password-error`"
                                    role="alert"
                                    class="m-0 text-[0.8125rem] leading-normal text-danger"
                                >
                                    {{ $msg('Incorrect password. Please try again.') }}
                                </p>
                            </div>
                            <button
                                type="submit"
                                :disabled="!enteredPassword"
                                class="example-button"
                            >
                                {{ $msg('Unlock File') }}
                            </button>
                        </form>
                        <template v-else-if="view === 'unavailable'">
                            <Icon
                                name="solar:danger-circle-linear"
                                size="2.75rem"
                                class="text-accent"
                                aria-hidden="true"
                            />
                            <p class="m-0 text-sm leading-normal font-semibold text-accent">
                                410
                            </p>
                            <h4 class="example-view-title">
                                {{ $msg('Link Unavailable') }}
                            </h4>
                            <p class="example-view-text">
                                {{
                                    $msg(
                                        'This link may be invalid or no longer available. Ask the sender for a new link.'
                                    )
                                }}
                            </p>
                        </template>
                        <template v-else>
                            <Icon
                                name="solar:file-bold"
                                size="3rem"
                                class="text-accent"
                                aria-hidden="true"
                            />
                            <h4 class="example-view-title">
                                {{ fileName }}
                            </h4>
                            <button
                                type="button"
                                class="example-button"
                                @click="download"
                            >
                                <Icon
                                    name="solar:download-linear"
                                    size="1.2rem"
                                    aria-hidden="true"
                                />
                                {{ $msg('Download File') }}
                            </button>
                            <p class="example-view-text text-pretty">
                                {{
                                    $msg(
                                        'In FileJet, this download starts by itself when the recipient gets here, and it counts toward the limit. Here you start it yourself.'
                                    )
                                }}
                            </p>
                        </template>
                    </div>
                </section>
            </div>
            <div
                class="flex items-center justify-between gap-x-6 gap-y-3 border-t border-divider
                    px-6 py-4 max-mobile:flex-col max-mobile:items-start max-mobile:px-4"
            >
                <div
                    aria-live="polite"
                    aria-atomic="true"
                    class="flex min-w-0 flex-wrap gap-x-5 gap-y-1 text-sm leading-normal"
                >
                    <p class="m-0 font-medium text-foreground">
                        {{ statusText }}
                    </p>
                    <p
                        v-if="hasJustDownloaded"
                        class="m-0 text-content"
                    >
                        {{ $msg('Download started') }}
                    </p>
                    <p class="m-0 text-muted tabular-nums">
                        {{ downloadCountText }}
                    </p>
                </div>
                <button
                    type="button"
                    class="flex h-control shrink-0 cursor-pointer items-center rounded-control
                        border border-control-border bg-transparent px-4 text-sm font-medium
                        text-content hover:bg-control hover:text-foreground
                        focus-visible:outline-2 focus-visible:outline-offset-2
                        focus-visible:outline-accent"
                    @click="reset"
                >
                    {{ $msg('Reset example') }}
                </button>
            </div>
        </div>
    </section>
</template>

<script setup lang="ts">
const fileName = 'Portfolio_2027.zip'

const id = useId()
const state = ref(createShareExample())
const limitText = ref(String(state.value.maxDownloads))
const isLimitInvalid = ref(false)
const enteredPassword = ref(sampleSharePassword)
const isPasswordWrong = ref(false)
const hasJustDownloaded = ref(false)
const limitField = useTemplateRef<HTMLInputElement>('limitField')
const passwordField = useTemplateRef<HTMLInputElement>('passwordField')
const recipientHeading = useTemplateRef<HTMLHeadingElement>('recipientHeading')

let pressedView: ShareExampleView | undefined

const view = computed(() => {
    return getShareExampleView(state.value)
})
const dayLabels = computed(() => {
    return {
        0: localize('Today'),
        2: localize('In 2 days'),
        8: localize('In 8 days'),
        31: localize('In 31 days')
    }
})
const ownerDescription = computed(() => {
    const status = getShareExampleOwnerStatus(state.value)

    if (status === 'limit-reached') {
        return localize('Download limit reached. Increase or remove the limit to reopen this link.')
    }
    if (status === 'expired') {
        return localize('This link has expired.')
    }
    return localize('Share this link to give access to this item.')
})
const statusText = computed(() => {
    if (view.value === 'unavailable') {
        return localize('The link no longer opens for the recipient.')
    }
    if (view.value === 'password') {
        return localize('The recipient has to enter the password first.')
    }
    return localize('The recipient can download the file.')
})
const downloadCountText = computed(() => {
    const { downloadCount, maxDownloads } = state.value

    if (maxDownloads === null) {
        return localize('Downloads used: {p0}', {
            p0: downloadCount
        })
    }
    return localize('Downloads used: {p0} of {p1}', {
        p0: downloadCount,
        p1: maxDownloads
    })
})

const clearRecipientInput = () => {
    enteredPassword.value = sampleSharePassword
    isPasswordWrong.value = false
    hasJustDownloaded.value = false
}

const changeSettings = (changes: Partial<ShareExampleSettings>) => {
    state.value = changeShareExample(state.value, changes)
    clearRecipientInput()
}

const hasPassword = computed({
    get: () => {
        return state.value.hasPassword
    },
    set: value => {
        changeSettings({
            hasPassword: value
        })
    }
})
const expiry = computed({
    get: () => {
        return state.value.expiry
    },
    set: value => {
        changeSettings({
            expiry: value
        })
    }
})
const openedAfterDays = computed({
    get: () => {
        return state.value.openedAfterDays
    },
    set: value => {
        changeSettings({
            openedAfterDays: value
        })
    }
})

const showLimit = (limit: number | null) => {
    limitText.value = limit === null ? '' : String(limit)
    isLimitInvalid.value = false

    if (limitField.value) {
        limitField.value.value = limitText.value
    }
}

const readLimitField = (field: HTMLInputElement) => {
    return field.validity.badInput ? undefined : readDownloadLimit(field.value)
}

const checkLimit = () => {
    if (!limitField.value) {
        return
    }
    limitText.value = limitField.value.value
    isLimitInvalid.value = readLimitField(limitField.value) === undefined
}

const applyLimit = () => {
    if (!limitField.value) {
        return
    }

    const limit = readLimitField(limitField.value)

    if (limit !== undefined) {
        changeSettings({
            maxDownloads: limit
        })
    }
}

const chooseLimit = (limit: number | null) => {
    showLimit(limit)
    changeSettings({
        maxDownloads: limit
    })
}

const keepFocus = async (pressed: EventTarget | null) => {
    await nextTick()

    if (pressed instanceof Node && !pressed.isConnected) {
        recipientHeading.value?.focus()
    }
}

const keepFocusAfterChange = (event: MouseEvent) => {
    if (event.detail <= 1) {
        pressedView = view.value
        return
    }
    if (pressedView !== view.value) {
        event.preventDefault()
    }
}

const unlock = async (event: Event) => {
    const form = event.currentTarget
    state.value = unlockShareExample(state.value, enteredPassword.value)
    isPasswordWrong.value = !state.value.isUnlocked

    if (isPasswordWrong.value) {
        passwordField.value?.focus()
        return
    }
    await keepFocus(form)
}

const download = async (event: Event) => {
    const button = event.currentTarget
    state.value = downloadShareExample(state.value)
    hasJustDownloaded.value = true
    await keepFocus(button)
}

const reset = () => {
    state.value = createShareExample()
    showLimit(state.value.maxDownloads)
    clearRecipientInput()
}
</script>

<style scoped>
@reference "~/assets/css/tailwind.css";

@layer components {
    .example-field {
        @apply h-control w-full min-w-0 px-3 py-0;
        @apply rounded-control border border-control-border bg-input text-sm text-content;
        @apply focus-visible:border-accent focus-visible:outline-1 focus-visible:outline-accent;
        @apply aria-invalid:border-danger;
    }

    .example-select {
        @apply cursor-pointer appearance-none pr-10;
    }

    .example-quick-button {
        @apply min-h-6 cursor-pointer rounded-small;
        @apply text-[0.8125rem] leading-normal text-accent hover:underline;
        @apply focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent;
    }

    .example-button {
        @apply mt-1 inline-flex min-h-control items-center justify-center gap-2.5 px-4 py-2;
        @apply cursor-pointer rounded-control bg-primary text-sm font-semibold text-on-primary;
        @apply hover:bg-primary/85 disabled:cursor-not-allowed disabled:opacity-65;
        @apply focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent;
    }

    .example-view-title {
        @apply m-0 text-xl leading-snug font-semibold wrap-anywhere text-foreground;
    }

    .example-view-text {
        @apply m-0 max-w-84 text-sm leading-[1.6] text-muted;
    }
}
</style>
