<template>
    <div class="flex min-h-dvh flex-col bg-canvas text-content">
        <a
            href="#content"
            class="sr-only z-20 rounded-control bg-primary text-sm font-semibold text-on-primary
                no-underline focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:px-4
                focus:py-2.5 focus:outline-2 focus:outline-offset-2 focus:outline-accent"
        >
            {{ $msg('Skip to content') }}
        </a>
        <SiteHeader />
        <main
            id="content"
            tabindex="-1"
            class="flex-1 scroll-mt-20 outline-none"
        >
            <SiteHero>
                <SiteShareExample />
            </SiteHero>
            <SiteReceiving />
            <SiteLibrary />
            <SiteSecurity />
            <SiteQuestions />
        </main>
        <SiteFooter />
    </div>
</template>

<script setup lang="ts">
definePageMeta({
    middleware: 'landing'
})

const { locale } = useI18n()
const metadata = createSiteMetadata(useRequestURL().origin)
const title = ref(metadata.title)
const description = ref(metadata.description)

watch(locale, () => {
    title.value = metadata.title
    description.value = metadata.description
})

useSeoMeta({
    title: () => {
        return title.value
    },
    description: () => {
        return description.value
    },
    ogTitle: () => {
        return title.value
    },
    ogDescription: () => {
        return description.value
    },
    ogSiteName: 'FileJet',
    ogType: 'website',
    ogUrl: metadata.url,
    ogImage: metadata.image,
    ogImageWidth: metadata.imageWidth,
    ogImageHeight: metadata.imageHeight,
    ogImageAlt: 'FileJet',
    twitterCard: 'summary'
})

useHead({
    link: [
        {
            rel: 'canonical',
            href: metadata.url
        }
    ]
})
</script>
