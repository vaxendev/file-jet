export const useBackNavigation = () => {
    const router = useRouter()
    let goingBack = false

    const isSameAddress = (path: unknown, address: string) => {
        return typeof path === 'string' && router.resolve(path).fullPath === address
    }
    // A second click must not go one step further while the first Back is on its way.
    const isLeaving = () => {
        const current = window.history.state?.current
        return (
            goingBack ||
            (Boolean(current) && !isSameAddress(current, router.currentRoute.value.fullPath))
        )
    }
    const isPrevious = (path: string) => {
        return isSameAddress(window.history.state?.back, router.resolve(path).fullPath)
    }

    const goBack = async (path: string) => {
        if (isLeaving()) {
            return
        }
        if (isPrevious(path)) {
            goingBack = true
            window.addEventListener(
                'popstate',
                () => {
                    goingBack = false
                },
                {
                    once: true
                }
            )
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
