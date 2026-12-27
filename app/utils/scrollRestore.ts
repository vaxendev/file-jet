export function createScrollRestore(tops: number[]) {
    const written = new WeakMap<Element, number>()

    // An element that no longer has the last position was moved by the page and is left alone.
    const reach = (scroller: Element, top: number) => {
        const last = written.get(scroller)
        if (last !== undefined && last !== scroller.scrollTop) {
            return true
        }
        scroller.scrollTop = top
        written.set(scroller, scroller.scrollTop)
        return scroller.scrollTop > top - 1
    }

    return (scrollers: Element[]) => {
        const reached = scrollers.map((scroller, index) => {
            return reach(scroller, tops[index] ?? 0)
        })
        const missing = tops.slice(scrollers.length).some(top => {
            return top > 0
        })
        return !missing && reached.every(Boolean)
    }
}
