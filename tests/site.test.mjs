import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { nextTick, ref, watch } from 'vue'
import { loadSource } from './helpers/source-module.mjs'

const componentFolder = new URL('../app/components/site/', import.meta.url)

function readComponents() {
    return readdirSync(componentFolder).map(name => {
        return {
            name,
            source: readFileSync(new URL(name, componentFolder), 'utf8')
        }
    })
}

function runLanding(user) {
    const targets = []
    const redirect = {
        redirected: true
    }
    const { default: landing } = loadSource('app/middleware/landing.ts', {
        globals: {
            defineNuxtRouteMiddleware: middleware => {
                return middleware
            },
            useAuthUser: () => {
                return {
                    value: user
                }
            },
            navigateTo: target => {
                targets.push(target)
                return redirect
            }
        }
    })

    return {
        targets,
        redirect,
        result: landing()
    }
}

test('a signed-in user goes from the site to the dashboard', () => {
    const { targets, redirect, result } = runLanding({
        id: 'user-1'
    })

    assert.deepEqual(targets, ['/home'])
    assert.equal(result, redirect)
})

test('a visitor without a valid session stays on the site', () => {
    const { targets, result } = runLanding(null)

    assert.deepEqual(targets, [])
    assert.equal(result, undefined)
})

test('a failed session check counts as signed out', async () => {
    const currentUser = {
        value: undefined
    }
    const authLoaded = {
        value: false
    }
    const { default: setup } = loadSource('app/plugins/auth.ts', {
        globals: {
            defineNuxtPlugin: plugin => {
                return plugin
            },
            useAuthUser: () => {
                return currentUser
            },
            useAuthLoaded: () => {
                return authLoaded
            },
            useRequestFetch: () => {
                return async () => {
                    throw Object.assign(new Error('Unauthorized'), {
                        statusCode: 401
                    })
                }
            }
        }
    })

    await setup()

    assert.equal(currentUser.value, null)
    assert.equal(authLoaded.value, true)
})

test('the page redirects only through the middleware', () => {
    const page = readFileSync(new URL('../app/pages/index.vue', import.meta.url), 'utf8')

    assert.match(page, /middleware: 'landing'/)
    assert.doesNotMatch(page, /navigateTo/)
})

test('site metadata uses absolute addresses', () => {
    const { createSiteMetadata } = loadSource('app/utils/siteMetadata.ts')
    const metadata = createSiteMetadata('https://files.example')

    assert.equal(metadata.title, 'FileJet: share files, receive files, keep notes')
    assert.equal(
        metadata.description,
        'Share files with a password, an end date or a download limit, collect files from people without an account, and keep your files and notes in one place.'
    )
    assert.equal(metadata.url, 'https://files.example/')
    assert.equal(metadata.image, 'https://files.example/images/filejetlogo.png')
    assert.equal(metadata.imageWidth, 1672)
    assert.equal(metadata.imageHeight, 941)
})

test('the page keeps its head texts in the selected language', async () => {
    const page = readFileSync(new URL('../app/pages/index.vue', import.meta.url), 'utf8')
    const catalogs = Object.fromEntries(
        ['en', 'tr', 'de'].map(language => {
            const file = new URL(`../i18n/locales/${language}.json`, import.meta.url)
            return [language, JSON.parse(readFileSync(file, 'utf8'))]
        })
    )
    const locale = ref('tr')
    let appAvailable = true
    let seo
    const { createSiteMetadata } = loadSource('app/utils/siteMetadata.ts', {
        globals: {
            tryUseNuxtApp: () => {
                if (!appAvailable) {
                    return
                }
                return {
                    $i18n: {
                        locale,
                        te: (key, language) => {
                            return Object.hasOwn(catalogs[language], key)
                        },
                        t: key => {
                            return catalogs[locale.value][key]
                        }
                    }
                }
            }
        }
    })
    const globals = {
        createSiteMetadata,
        ref,
        watch,
        definePageMeta: () => {},
        useHead: () => {},
        useI18n: () => {
            return {
                locale
            }
        },
        useRequestURL: () => {
            return new URL('https://files.example/')
        },
        useSeoMeta: input => {
            seo = input
        }
    }
    const script = ts.transpile(parse(page).descriptor.scriptSetup.content, {
        target: ts.ScriptTarget.ES2022
    })
    new Function(...Object.keys(globals), script)(...Object.values(globals))

    // Nuxt reads these getters for the server response after the app is gone.
    appAvailable = false
    assert.equal(seo.title(), 'FileJet: dosya paylaş, dosya topla, not tut')
    assert.equal(seo.ogTitle(), seo.title())
    assert.match(seo.description(), /^Dosyalarını şifre/)
    assert.equal(seo.ogDescription(), seo.description())

    appAvailable = true
    locale.value = 'de'
    await nextTick()
    assert.equal(seo.title(), 'FileJet: Dateien teilen, Dateien empfangen, Notizen führen')
    assert.match(seo.description(), /^Teilen Sie Dateien/)
})

test('every section link has a target', () => {
    const { siteSections } = loadSource('app/utils/siteSections.ts')
    const components = readComponents()
    const ids = siteSections.map(section => {
        return section.id
    })

    assert.equal(new Set(ids).size, ids.length)

    for (const id of ids) {
        const targets = components.filter(({ source }) => {
            return source.includes(`id="${id}"`)
        })
        assert.equal(targets.length, 1, id)
    }
})

test('the site needs no client code to show its texts', () => {
    const components = readComponents()

    assert.ok(components.length > 0)

    for (const { name, source } of components) {
        assert.doesNotMatch(
            source,
            /ClientOnly|\$fetch|useFetch|localStorage|sessionStorage/,
            name
        )
    }
})
