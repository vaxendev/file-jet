import { limitRequestBody } from '~~/server/utils/bodyLimit'

export default defineNitroPlugin(nitro => {
    nitro.hooks.hook('request', limitRequestBody)
})
