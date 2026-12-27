import { isHiddenNavigation } from '~/utils/fileNavigation'

export type HiddenAction = 'trash' | 'restore' | 'delete' | 'destination'

type UnlockRequest = {
    action: HiddenAction | null
}

const pendingUnlocks = new WeakMap<
    object,
    {
        promise: Promise<boolean>
        resolve: (unlocked: boolean) => void
    }
>()

const isHiddenLocked = (error: any) => {
    return error?.statusCode === 423 && error.data?.data?.hiddenLocked === true
}

// The plugin writes this state. The version changes with every unlock, lock and expiry.
export const useHiddenAccessState = () => {
    const expiresAt = useState<number | null>('hidden-access-expires-at', () => {
        return null
    })
    const version = useState<number>('hidden-access-version', () => {
        return 0
    })

    return {
        expiresAt,
        version
    }
}

export const useHiddenUnlock = () => {
    const app = useNuxtApp()
    const router = useRouter()
    const { expiresAt, version } = useHiddenAccessState()
    const unlockRequest = useState<UnlockRequest | null>('hidden-unlock-request', () => {
        return null
    })
    const unlocked = computed(() => {
        return expiresAt.value !== null
    })

    const requestUnlock = (action: HiddenAction | null = null): Promise<boolean> => {
        const pending = pendingUnlocks.get(app)

        if (pending) {
            return pending.promise
        }

        let resolve!: (unlocked: boolean) => void
        const promise = new Promise<boolean>(done => {
            resolve = done
        })

        pendingUnlocks.set(app, {
            promise,
            resolve
        })
        unlockRequest.value = {
            action
        }

        return promise
    }

    const resolveUnlock = (result: boolean) => {
        const pending = pendingUnlocks.get(app)

        pendingUnlocks.delete(app)
        unlockRequest.value = null
        pending?.resolve(result)
    }

    const lock = () => {
        return app.$hiddenAccess.lock()
    }

    // Repeats a refused action once after unlocking, then locks again. Null means it was cancelled.
    const withHiddenUnlock = async <T>(
        run: () => Promise<T>,
        action: HiddenAction
    ): Promise<T | null> => {
        try {
            return await run()
        } catch (error) {
            if (!isHiddenLocked(error)) {
                throw error
            }
        }

        if (!(await requestUnlock(action))) {
            return null
        }

        try {
            return await run()
        } finally {
            // The Hidden pages keep their own unlock until they are left.
            if (!isHiddenNavigation(router.currentRoute.value.fullPath)) {
                await lock().catch(() => {
                    return undefined
                })
            }
        }
    }

    const onHiddenChange = (callback: (unlocked: boolean) => unknown) => {
        watch(version, () => {
            callback(unlocked.value)
        })
    }

    return {
        unlocked,
        unlockRequest,
        requestUnlock,
        resolveUnlock,
        lock,
        ready: () => {
            return app.$hiddenAccess.ready()
        },
        withHiddenUnlock,
        onHiddenChange
    }
}
