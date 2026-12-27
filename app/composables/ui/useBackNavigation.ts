const longestBack = 500

export const useBackNavigation = () => {
    const router = useRouter()
    let goingBack = false

    // The from query only tells where a page was opened, it is the same page without it.
    const pageAddress = (address: string) => {
        const { path, query, hash } = router.resolve(address)
        return router.resolve({
            path,
            query: {
                ...query,
                from: undefined
            },
            hash
        }).fullPath
    }
    // A second click must not go one step further while the first Back is on its way.
    const isLeaving = () => {
        const current = window.history.state?.current
        return (
            goingBack ||
            (Boolean(current) &&
                router.resolve(current).fullPath !== router.currentRoute.value.fullPath)
        )
    }
    const isPrevious = (path: string) => {
        const back = window.history.state?.back
        return Boolean(back) && pageAddress(back) === pageAddress(path)
    }

    const goBack = async (path: string) => {
        if (isLeaving()) {
            return
        }
        if (isPrevious(path)) {
            const endBack = () => {
                goingBack = false
            }
            goingBack = true
            window.addEventListener('popstate', endBack, {
                once: true
            })
            setTimeout(endBack, longestBack)
            router.back()
            return
        }
        await router.push(path)
    }
    // Runs before the click of the link itself, which skips a prevented event.
    const followBack = (event: MouseEvent, path: string) => {
        if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
            return
        }
        if (isLeaving() || isPrevious(path)) {
            event.preventDefault()
            void goBack(path)
        }
    }

    return {
        goBack,
        followBack
    }
}
