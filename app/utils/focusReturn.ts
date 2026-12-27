const controls = 'button, a[href], input, select, textarea, [tabindex="0"]'
const enabledControls = 'button:enabled, a[href], input:enabled, select:enabled, textarea:enabled'

// A dialog cannot return the focus to a control that is disabled while its action runs.
// This remembers the last control used on the page or in a form and focuses it when it is enabled.
export function createFocusReturn(
    page: Document,
    ownDialog: () => Pick<HTMLDialogElement, 'open'> | null
) {
    let control: HTMLElement | null = null
    let observer: MutationObserver | undefined

    const stop = () => {
        observer?.disconnect()
        observer = undefined
    }

    // Menus and confirm dialogs lie outside these areas, so the control that opened them is kept.
    const remember = (event: Event) => {
        if (ownDialog()?.open) {
            return
        }

        const target = event.target as Element

        stop()
        if (target.closest('main, dialog, .toast-stack')) {
            control = target.closest<HTMLElement>(controls)
        }
    }

    const focus = (element: HTMLElement | null | undefined) => {
        const active = page.activeElement
        const isFree =
            !active || active === page.body || Boolean(active.closest('dialog:not([open])'))

        stop()
        if (isFree) {
            element?.focus()
        }
    }

    const restore = () => {
        const opener = control

        if (!opener?.isConnected) {
            const form = [...page.querySelectorAll('dialog[open]')].at(-1)

            focus(form?.querySelector<HTMLElement>(enabledControls))
            return
        }
        if (!opener.matches(':disabled')) {
            focus(opener)
            return
        }

        stop()
        observer = new MutationObserver(() => {
            if (!opener.matches(':disabled')) {
                focus(opener)
            }
        })
        observer.observe(opener, {
            attributeFilter: ['disabled']
        })
    }

    return {
        remember,
        restore,
        stop
    }
}
