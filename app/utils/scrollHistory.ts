type ScrollEntry = {
    path: string
    tops: number[]
}

export function createScrollHistory() {
    const entries = new Map<number, ScrollEntry>()

    return {
        save(position: number, path: string, tops: number[]) {
            entries.set(position, {
                path,
                tops
            })
        },
        find(position: number, path: string) {
            const entry = entries.get(position)
            return entry?.path === path ? entry.tops : []
        },
        replace(position: number) {
            entries.delete(position)
        },
        push(position: number) {
            for (const saved of [...entries.keys()]) {
                if (saved >= position) {
                    entries.delete(saved)
                }
            }
        }
    }
}

export function reachScrollTops(scrollers: Element[], tops: number[]) {
    scrollers.forEach((scroller, index) => {
        scroller.scrollTop = tops[index] ?? 0
    })
    return tops.every((top, index) => {
        const scroller = scrollers[index]
        return scroller !== undefined && scroller.scrollTop > top - 1
    })
}
