import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { loadSource } from './helpers/source-module.mjs'

function readComponent(name) {
    return readFileSync(new URL(`../app/components/site/${name}`, import.meta.url), 'utf8')
}

function loadLinks(hash = '') {
    const focused = []
    const scrolled = []
    const links = loadSource('app/utils/siteLinks.ts', {
        globals: {
            document: {
                getElementById: id => {
                    return {
                        focus: options => {
                            focused.push([id, options?.preventScroll])
                        }
                    }
                }
            },
            window: {
                location: {
                    hash
                },
                scrollTo: (left, top) => {
                    scrolled.push([left, top])
                }
            }
        }
    })

    return {
        ...links,
        focused,
        scrolled
    }
}

const followed = {
    defaultPrevented: true
}
const leftToBrowser = {
    defaultPrevented: false
}

test('a followed section link moves the focus without scrolling', () => {
    const { focusSection, focused } = loadLinks()

    focusSection(followed, 'library')

    assert.deepEqual(focused, [['library', true]])
})

test('the logo scrolls to the top of the page that is already open', () => {
    const { scrollToTop, scrolled } = loadLinks()

    scrollToTop(followed)

    assert.deepEqual(scrolled, [[0, 0]])
})

test('the router scrolls to the top when the logo removes a hash', () => {
    const { scrollToTop, scrolled } = loadLinks('#questions')

    scrollToTop(followed)

    assert.deepEqual(scrolled, [])
})

test('links opened in a new tab leave this page as it is', () => {
    const { focusSection, scrollToTop, focused, scrolled } = loadLinks()

    focusSection(leftToBrowser, 'library')
    scrollToTop(leftToBrowser)

    assert.deepEqual(focused, [])
    assert.deepEqual(scrolled, [])
})

test('every section can take the focus without showing a ring', () => {
    const names = [
        'SiteShareExample.vue',
        'SiteReceiving.vue',
        'SiteLibrary.vue',
        'SiteSecurity.vue',
        'SiteQuestions.vue'
    ]

    for (const name of names) {
        const [section] = /<section[^>]*>/.exec(readComponent(name))

        assert.match(section, /tabindex="-1"/, name)
        assert.match(section, /outline-none/, name)
    }
})

test('an invalid download limit is announced', () => {
    const source = readComponent('SiteShareExample.vue')
    const [error] = /<p[^>]*:id="`\$\{id\}-limit-error`"[^>]*>/.exec(source)

    assert.match(error, /role="alert"/)
})
