import { nextTick } from 'vue'
import { createScrollRestore } from '~/utils/scrollRestore'

type LeftEntry = {
    path: string
    tops: number[]
}

const longestRestore = 10000

export default defineNuxtPlugin(nuxtApp => {
    const router = useRouter()
    const left = new Map<number, LeftEntry>()
    const historyPosition = (): number => {
        return window.history.state?.position ?? 0
    }
    const scrollers = () => {
        return [...document.querySelectorAll('[data-scroll]')]
    }

    let position = historyPosition()
    let positionBefore = position
    let wanted: number[] = []
    let loaded = true
    let shown = true
    let restore = createScrollRestore(wanted)
    let limit: ReturnType<typeof setTimeout> | undefined

    const observer = new MutationObserver(() => {
        if (restore(scrollers())) {
            endRestore()
        }
    })
    const endRestore = () => {
        observer.disconnect()
        clearTimeout(limit)
        wanted = []
    }
    // The old page stays in the document until its transition ends.
    const showPage = async () => {
        await nextTick()
        if (shown || !loaded || document.querySelector('.page-leave-active')) {
            return
        }
        shown = true
        restore = createScrollRestore(wanted)
        if (restore(scrollers())) {
            endRestore()
            return
        }
        observer.observe(document.body, {
            childList: true,
            subtree: true
        })
        limit = setTimeout(endRestore, longestRestore)
    }

    router.beforeResolve(() => {
        positionBefore = historyPosition()
    })
    router.afterEach((to, from, failure) => {
        if (failure) {
            return
        }
        if (shown && !wanted.length) {
            left.set(position, {
                path: from.path,
                tops: scrollers().map(scroller => {
                    return scroller.scrollTop
                })
            })
        }
        endRestore()

        // Back and Forward move the history before the navigation, links only after it.
        const target = historyPosition()
        const moved = positionBefore !== position && positionBefore === target
        if (!moved) {
            left.delete(target)
        }
        position = target

        if (to.path !== from.path) {
            const entry = left.get(target)
            wanted = entry?.path === to.path ? entry.tops : []
            loaded = false
            shown = false
        }
    })

    // Two quick steps back load a second page while the first one still finishes.
    nuxtApp.hook('page:start', () => {
        loaded = false
    })
    nuxtApp.hook('page:finish', () => {
        loaded = true
        return showPage()
    })
    nuxtApp.hook('page:transition:finish', showPage)

    for (const input of ['wheel', 'keydown', 'pointerdown']) {
        window.addEventListener(input, endRestore, {
            capture: true,
            passive: true
        })
    }
})
