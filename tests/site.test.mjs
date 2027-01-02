import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { createContext, runInContext } from 'node:vm'
import { compileScript, parse } from '@vue/compiler-sfc'
import ts from 'typescript'
import { createHead } from 'unhead/server'
import { computed, createSSRApp, nextTick, ref, useId, watch } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { loadSource } from './helpers/source-module.mjs'

const require = createRequire(import.meta.url)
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

function createLocalizedApp(language) {
    const catalogs = Object.fromEntries(
        ['en', 'tr', 'de'].map(name => {
            const file = new URL(`../i18n/locales/${name}.json`, import.meta.url)
            return [name, JSON.parse(readFileSync(file, 'utf8'))]
        })
    )
    const locale = ref(language)
    const nuxtApp = {
        $i18n: {
            locale,
            te: (key, name) => {
                return Object.hasOwn(catalogs[name], key)
            },
            t: key => {
                return catalogs[locale.value][key]
            }
        }
    }
    let isAvailable = true

    return {
        locale,
        enter: () => {
            isAvailable = true
        },
        leave: () => {
            isAvailable = false
        },
        globals: {
            tryUseNuxtApp: () => {
                return isAvailable ? nuxtApp : undefined
            }
        }
    }
}

function runPageSetup(page, globals) {
    const source = parse(page).descriptor.scriptSetup.content.replace(/^import .*$/gm, '')
    const script = ts.transpile(source, {
        target: ts.ScriptTarget.ES2022
    })
    new Function(...Object.keys(globals), script)(...Object.values(globals))
}

function renderSiteComponent(name) {
    const { descriptor } = parse(readFileSync(new URL(name, componentFolder), 'utf8'))
    const { content } = compileScript(descriptor, {
        id: name,
        inlineTemplate: true,
        templateOptions: {
            ssr: true,
            ssrCssVars: []
        }
    })
    const { localize } = loadSource('app/utils/messages.ts')
    const fileUtils = loadSource('app/utils/file.ts')
    const module = {
        exports: {}
    }
    const globals = {
        ...loadSource('app/utils/siteExamples.ts'),
        computed,
        localize,
        nextTick,
        ref,
        useId,
        module,
        exports: module.exports,
        require
    }
    const code = ts.transpileModule(content, {
        compilerOptions: {
            target: ts.ScriptTarget.ES2022,
            module: ts.ModuleKind.CommonJS
        }
    }).outputText
    new Function(...Object.keys(globals), code)(...Object.values(globals))

    const app = createSSRApp(module.exports.default)
    Object.assign(app.config.globalProperties, fileUtils, {
        $msg: localize
    })
    app.component('Icon', {
        props: ['name'],
        template: '<i :data-icon="name" />'
    })
    return renderToString(app)
}

function runOfflineWorker() {
    const source = readFileSync(
        new URL('../public/filejet-notes-sw.js', import.meta.url),
        'utf8'
    )
    const listeners = {}
    const openedCaches = []
    const context = createContext({
        URL,
        fetch: async () => {
            return 'network'
        },
        caches: {
            open: async name => {
                openedCaches.push(name)
                return {
                    addAll: async () => {}
                }
            }
        },
        self: {
            location: {
                origin: 'https://files.example'
            },
            addEventListener: (name, listener) => {
                listeners[name] = listener
            },
            skipWaiting: async () => {}
        }
    })
    runInContext(source, context)

    return {
        listeners,
        openedCaches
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
    const app = createLocalizedApp('tr')
    const { locale } = app
    let seo
    const { createSiteMetadata } = loadSource('app/utils/siteMetadata.ts', {
        globals: app.globals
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
    runPageSetup(page, globals)

    app.leave()
    assert.equal(seo.title(), 'FileJet: dosya paylaş, dosya topla, not tut')
    assert.equal(seo.ogTitle(), seo.title())
    assert.match(seo.description(), /^Dosyalarını şifre/)
    assert.equal(seo.ogDescription(), seo.description())

    app.enter()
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

test('the sign-in page keeps its title in the selected language', async () => {
    const page = readFileSync(new URL('../app/pages/(auth)/login.vue', import.meta.url), 'utf8')
    const app = createLocalizedApp('tr')
    const { localize } = loadSource('app/utils/messages.ts', {
        globals: app.globals
    })
    let head
    runPageSetup(page, {
        localize,
        ref,
        watch,
        useAuthUser: () => {
            return ref(null)
        },
        useHead: input => {
            head = input
        },
        useI18n: () => {
            return {
                locale: app.locale
            }
        },
        useToast: () => {
            return {}
        }
    })

    app.leave()
    assert.equal(head?.title, 'Giriş yap · FileJet')

    app.enter()
    app.locale.value = 'de'
    await nextTick()
    assert.equal(head.title, 'Anmelden · FileJet')
})

test('the site lists its sections in page order', () => {
    const { siteSections } = loadSource('app/utils/siteSections.ts')
    const ids = siteSections.map(section => {
        return section.id
    })

    assert.deepEqual(ids, ['sharing', 'receiving', 'library', 'security', 'questions'])
})

test('the header and the footer name their links differently', () => {
    const labels = ['SiteHeader.vue', 'SiteFooter.vue'].map(name => {
        const source = readFileSync(new URL(name, componentFolder), 'utf8')
        return /<nav[^>]*:aria-label="\$msg\('([^']+)'\)"/.exec(source)?.[1]
    })

    assert.deepEqual(labels, ['Page sections', 'Footer links'])
})

test('a reviewed example file keeps its first decision', () => {
    const { createExampleUploads, reviewExampleUpload } = loadSource('app/utils/siteExamples.ts')
    const uploads = createExampleUploads()
    const reviewsOf = items => {
        return items.map(item => {
            return item.review
        })
    }
    const approved = reviewExampleUpload(uploads, uploads[0].id, 'approved')
    const rejectedLater = reviewExampleUpload(approved, uploads[0].id, 'rejected')

    assert.deepEqual(reviewsOf(approved), ['approved', 'pending', 'pending'])
    assert.deepEqual(rejectedLater, approved)
    assert.deepEqual(reviewsOf(uploads), ['pending', 'pending', 'pending'])
})

test('example dates do not depend on the time zone', () => {
    const { formatExampleDate } = loadSource('app/utils/siteExamples.ts')
    const value = '2027-01-01T23:30:00.000Z'
    const previousZone = process.env.TZ

    try {
        process.env.TZ = 'Pacific/Auckland'
        assert.equal(new Date(value).getDate(), 2)
        assert.match(formatExampleDate(value, 'en-US'), /Jan 1\b/)
    } finally {
        if (previousZone === undefined) {
            delete process.env.TZ
        } else {
            process.env.TZ = previousZone
        }
    }
})

test('the offline worker leaves the site alone', () => {
    const { listeners } = runOfflineWorker()
    const answers = path => {
        let hasAnswered = false
        listeners.fetch({
            request: {
                url: `https://files.example${path}`,
                method: 'GET',
                mode: 'navigate'
            },
            respondWith: () => {
                hasAnswered = true
            }
        })
        return hasAnswered
    }

    assert.equal(answers('/'), false)
    assert.equal(answers('/notes'), true)
})

test('the offline worker has a new cache for the changed texts', async () => {
    const { listeners, openedCaches } = runOfflineWorker()
    let installation
    listeners.install({
        waitUntil: work => {
            installation = work
        }
    })
    await installation

    assert.deepEqual(openedCaches, ['filejet-offline-shell-v10'])
})

test('only the first question is open before any client code runs', async () => {
    const html = await renderSiteComponent('SiteQuestions.vue')
    const states = [...html.matchAll(/<details([^>]*)>/g)].map(([, attributes]) => {
        return /\sopen(?=[\s=]|$)/.test(attributes)
    })

    assert.deepEqual(states, [true, false, false, false, false])
})

test('each received example file shows the icon of its type', async () => {
    const html = await renderSiteComponent('SiteReceiving.vue')
    const icons = [...html.matchAll(/data-icon="([^"]+)"/g)].map(([, icon]) => {
        return icon
    })

    assert.deepEqual(icons, ['solar:gallery-bold', 'solar:file-text-bold', 'solar:gallery-bold'])
})

test('pages without their own title are named after the app', () => {
    const readSource = path => {
        return readFileSync(new URL(path, import.meta.url), 'utf8')
    }
    const head = createHead({
        disableDefaults: true
    })
    const readTitle = () => {
        return /<title>(.*?)<\/title>/.exec(head.render().headTags)?.[1]
    }
    const app = createLocalizedApp('en')
    const { localize } = loadSource('app/utils/messages.ts', {
        globals: app.globals
    })
    let pageEntry

    runPageSetup(readSource('../app/app.vue'), {
        onMounted: () => {},
        useConfirm: () => {
            return {}
        },
        useHead: input => {
            head.push(input)
        },
        useRoute: () => {
            return {}
        },
        useToast: () => {
            return {}
        }
    })
    assert.equal(readTitle(), 'FileJet')

    runPageSetup(readSource('../app/pages/(auth)/login.vue'), {
        localize,
        ref,
        watch,
        useAuthUser: () => {
            return ref(null)
        },
        useHead: input => {
            pageEntry = head.push(input)
        },
        useI18n: () => {
            return {
                locale: app.locale
            }
        },
        useToast: () => {
            return {}
        }
    })
    assert.equal(readTitle(), 'Login · FileJet')

    pageEntry.dispose()
    assert.equal(readTitle(), 'FileJet')
})
