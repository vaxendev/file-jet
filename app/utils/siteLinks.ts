export function focusSection(event: MouseEvent, id: string) {
    if (!event.defaultPrevented) {
        return
    }

    document.getElementById(id)?.focus({
        preventScroll: true
    })
}

export function scrollToTop(event: MouseEvent) {
    if (!event.defaultPrevented || window.location.hash) {
        return
    }

    window.scrollTo(0, 0)
}
