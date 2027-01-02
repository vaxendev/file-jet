<template>
    <section
        aria-labelledby="site-title"
        class="mx-auto max-w-280 px-6 py-18 max-mobile:px-4 max-mobile:py-12"
    >
        <h1
            id="site-title"
            class="m-0 text-[clamp(2rem,_5vw,_3.25rem)] leading-[1.1] font-semibold
                tracking-tight text-balance text-foreground"
        >
            {{ $msg('Share files without losing control of them') }}
        </h1>
        <p class="mt-5 mb-0 max-w-[65ch] text-[1.0625rem] leading-[1.6] text-pretty text-content">
            {{
                $msg(
                    'FileJet keeps your files, folders and notes in one place. Share any of them with a link, and change the password, end date or download limit whenever you need to.'
                )
            }}
        </p>
        <div class="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
            <NuxtLink
                to="/login"
                class="flex h-control items-center rounded-control bg-primary px-5 text-sm
                    font-semibold text-on-primary no-underline hover:bg-primary/85
                    focus-visible:outline-2 focus-visible:outline-offset-3
                    focus-visible:outline-accent"
            >
                {{ $msg('Sign in') }}
            </NuxtLink>
            <NuxtLink
                :to="{ path: '/', hash: '#receiving' }"
                class="flex min-h-control items-center rounded-small text-sm font-medium text-accent
                    no-underline hover:underline focus-visible:outline-2
                    focus-visible:outline-accent"
                @click="focusSection($event, 'receiving')"
            >
                {{ $msg('See what FileJet does') }}
            </NuxtLink>
        </div>
        <p class="mt-4 mb-0 max-w-[65ch] text-sm leading-[1.6] text-pretty text-muted">
            {{
                $msg('Accounts are created by an administrator. There is no public sign-up.')
            }}
        </p>
        <slot />
    </section>
</template>
