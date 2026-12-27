import { nextTick } from 'vue'
import { createScrollHistory, reachScrollTops } from '~/utils/scrollHistory'

const longestRestore = 10000

export default defineNuxtPlugin(nuxtApp => {
    const router = useRouter()
    const saved = createScrollHistory()
    const historyPosition = (): number => {
        return window.history.state?.position ?? 0
    }
    const scrollers = () => {
        return [...document.querySelectorAll('[data-scroll]')]
    }

    let position = historyPosition()
    let positionBefore = position
    let wanted: number[] = []
    let started = true
    let loaded = true
    let shown = true
    let limit: ReturnType<typeof setTimeout> | undefined

    const observer = new MutationObserver(() => {
        if (reachScrollTops(scrollers(), wanted)) {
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
        if (reachScrollTops(scrollers(), wanted)) {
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
            saved.save(
                position,
                from.path,
                scrollers().map(scroller => {
                    return scroller.scrollTop
                })
            )
        }
        endRestore()

        // Back and Forward move the history before the navigation, links only after it.
        const target = historyPosition()
        const moved = positionBefore !== position && positionBefore === target
        if (target > positionBefore) {
            saved.push(target)
        } else if (!moved) {
            saved.replace(target)
        }
        position = target

        if (to.path !== from.path) {
            wanted = moved ? saved.find(target, to.path) : []
            started = false
            loaded = false
            shown = false
        }
    })

    nuxtApp.hook('page:start', () => {
        started = true
        loaded = false
    })
    nuxtApp.hook('page:finish', () => {
        loaded = true
        return showPage()
    })
    // Two quick steps back can end on the page that is still on screen, which loads nothing.
    nuxtApp.hook('page:loading:end', () => {
        loaded ||= !started
        return showPage()
    })
    nuxtApp.hook('page:transition:finish', showPage)

    for (const input of ['wheel', 'touchmove', 'keydown', 'pointerdown']) {
        window.addEventListener(input, endRestore, {
            capture: true,
            passive: true
        })
    }
})
