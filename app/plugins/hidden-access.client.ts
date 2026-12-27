import { $fetch as fetchAccess } from 'ofetch'
import { isHiddenNavigation } from '~/utils/fileNavigation'

type HiddenAccess = {
    configured: boolean
    expiresAt: number | null
}
const accessUrl = '/api/items/hidden/access'
const longestUnlock = 15 * 60 * 1000

export default defineNuxtPlugin(() => {
    const router = useRouter()
    const { expiresAt, version } = useHiddenAccessState()
    const trash = useState<unknown[]>('user-trash', () => {
        return []
    })

    let pending: Promise<unknown> = Promise.resolve()
    const queue = <T>(run: () => Promise<T>) => {
        const result = pending.then(run)
        pending = result.catch(() => {
            return undefined
        })
        return result
    }

    let needsLock = true
    let expiry: ReturnType<typeof setTimeout> | undefined
    let locks = 0
    // The page an unlock was made in, unless that is one of the Hidden pages.
    let unlockPath: string | null = null

    const revoke = () => {
        needsLock = true
        return queue(async () => {
            // An earlier entry in the queue may have locked already, or unlocked anew.
            if (!needsLock) {
                return
            }
            // Cleared before the request, so a lock asked for meanwhile still gets its own.
            needsLock = false
            try {
                await fetchAccess(accessUrl, {
                    method: 'DELETE',
                    timeout: 10000,
                    keepalive: true
                })
            } catch (error) {
                needsLock = true
                throw error
            }
        })
    }
    // Everything on screen is dropped before the server answers.
    const lock = () => {
        clearTimeout(expiry)
        locks++
        unlockPath = null
        expiresAt.value = null
        trash.value = []
        const revoked = revoke()
        version.value++
        return revoked
    }
    const lockQuietly = () => {
        void lock().catch(() => {
            return undefined
        })
    }
    // Waits for a lock on its way and removes an unlock left over from an earlier page load.
    const settle = async () => {
        await pending
        if (needsLock) {
            await revoke()
        }
    }
    const isHiddenPage = () => {
        return isHiddenNavigation(router.currentRoute.value.fullPath)
    }

    const unlock = (body: {
        setup: boolean
        password: string
        confirmPassword: string
    }) => {
        const locksBefore = locks
        // Set before the answer arrives, so leaving the page meanwhile locks as well.
        unlockPath = isHiddenPage() ? null : router.currentRoute.value.path
        return queue(async () => {
            const access = await fetchAccess<HiddenAccess>(accessUrl, {
                method: 'POST',
                body,
                timeout: 15000
            }).catch(error => {
                // Without an answer the server may have unlocked all the same.
                if (!error.statusCode) {
                    needsLock = true
                } else if (locks === locksBefore && expiresAt.value === null) {
                    unlockPath = null
                }
                throw error
            })
            if (locks === locksBefore && access.expiresAt) {
                needsLock = false
                clearTimeout(expiry)
                expiry = setTimeout(
                    lockQuietly,
                    Math.min(longestUnlock, Math.max(0, access.expiresAt - Date.now()))
                )
                expiresAt.value = access.expiresAt
                version.value++
            }
            return access
        })
    }

    router.afterEach((to, from, failure) => {
        if (failure) {
            return
        }
        const leavesHidden =
            isHiddenNavigation(from.fullPath) && !isHiddenNavigation(to.fullPath)
        const leavesUnlock = unlockPath !== null && unlockPath !== to.path
        if (leavesHidden || leavesUnlock) {
            lockQuietly()
        }
    })

    window.addEventListener('pagehide', () => {
        if (!isHiddenPage() && unlockPath === null) {
            return
        }
        needsLock = true
        void fetch(accessUrl, {
            method: 'DELETE',
            keepalive: true
        }).catch(() => {
            return undefined
        })
    })
    window.addEventListener('pageshow', event => {
        if (event.persisted && (isHiddenPage() || unlockPath !== null)) {
            window.location.reload()
        }
    })

    return {
        provide: {
            hiddenAccess: {
                async status() {
                    await settle()
                    return fetchAccess<HiddenAccess>(accessUrl, {
                        timeout: 10000
                    })
                },
                // Lists wait for this, so they never load with an unlock from another page.
                async ready() {
                    if (isHiddenPage()) {
                        await pending
                        return
                    }
                    await settle()
                },
                unlock,
                changePassword: (body: {
                    currentPassword: string
                    password: string
                    confirmPassword: string
                }) => {
                    return queue(() => {
                        return fetchAccess<HiddenAccess>(accessUrl, {
                            method: 'PATCH',
                            body,
                            timeout: 15000
                        })
                    })
                },
                lock
            }
        }
    }
})
