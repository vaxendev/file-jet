export const useHiddenPassword = () => {
    const app = useNuxtApp()
    const password = ref('')
    const confirmation = ref('')
    const submitting = ref(false)
    const error = ref('')

    const unlock = async (setup: boolean, onConflict: () => unknown) => {
        if (submitting.value) {
            return null
        }

        submitting.value = true
        error.value = ''

        try {
            const access = await app.$hiddenAccess.unlock({
                setup,
                password: password.value,
                confirmPassword: confirmation.value
            })

            password.value = ''
            confirmation.value = ''

            return access
        } catch (failure: any) {
            if (failure?.statusCode === 409) {
                await onConflict()
            }
            error.value = resolveApiError(failure)

            return null
        } finally {
            submitting.value = false
        }
    }

    return {
        password,
        confirmation,
        submitting,
        error,
        unlock
    }
}
