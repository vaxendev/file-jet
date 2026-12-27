const controls = 'button, a[href], input, select, textarea, [tabindex="0"]'
const retryDelay = 50
const longestWait = 5000

// Dialogs and menus lose the focus when their opener is disabled or removed meanwhile.
// This remembers the last used controls and focuses the newest one that is still there.
export function createFocusReturn(page: Document) {
    let used: HTMLElement[] = []
    let timer: ReturnType<typeof setTimeout> | undefined

    const remember = (event: Event) => {
        const control = (event.target as Element | null)?.closest?.<HTMLElement>(controls)

        if (control) {
            used = [
                control,
                ...used.filter(item => {
                    return item !== control
                })
            ].slice(0, 8)
        }
    }

    const restore = (deadline = Date.now() + longestWait) => {
        clearTimeout(timer)

        // The browser or the user has already moved the focus.
        if (page.activeElement && page.activeElement !== page.body) {
            return
        }

        // An open dialog makes the rest of the page unreachable.
        const dialog = [...page.querySelectorAll<HTMLElement>('dialog[open]')].at(-1)
        const areas = dialog
            ? [dialog]
            : [...page.querySelectorAll<HTMLElement>('main, .toast-stack')]
        const control = used.find(item => {
            return (
                item.getClientRects().length > 0 &&
                areas.some(area => {
                    return area.contains(item)
                })
            )
        })

        if (control && !control.matches(':disabled')) {
            control.focus({
                preventScroll: true
            })
            return
        }
        if (control && Date.now() < deadline) {
            timer = setTimeout(() => {
                restore(deadline)
            }, retryDelay)
            return
        }

        const fallback = dialog?.querySelector<HTMLElement>('button:enabled') ?? areas[0]

        fallback?.focus({
            preventScroll: true
        })
    }

    return {
        remember,
        restore: () => {
            restore()
        },
        stop: () => {
            clearTimeout(timer)
        }
    }
}
