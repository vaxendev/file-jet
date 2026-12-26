import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

function sourceOf(path) {
    return readFileSync(new URL(`../app/${path}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
}

function declarationsOf(stylesheet, selector) {
    const start = `\n${stylesheet}`.indexOf(`\n${selector} {\n`)
    assert.notEqual(start, -1, `${selector} is missing`)
    const body = stylesheet.slice(start + selector.length + 3, stylesheet.indexOf('\n}', start))
    return body
        .split(';')
        .map(declaration => {
            return declaration.trim().replace(/\s+/g, ' ')
        })
        .filter(Boolean)
}

const sidebar = sourceOf('components/layout/Sidebar.vue')
const header = sourceOf('components/layout/HeaderBar.vue')
const adminNavigation = sourceOf('components/admin/AdminNavigation.vue')
const accountMenu = sourceOf('components/layout/AccountMenu.vue')
const notificationCenter = sourceOf('components/layout/NotificationCenter.vue')
const imageViewer = sourceOf('components/ui/ImageViewer.vue')
const userLayout = sourceOf('layouts/user.vue')
const adminLayout = sourceOf('layouts/admin.vue')
const responsive = sourceOf('assets/css/responsive.css')
const notifications = sourceOf('assets/css/notifications.css')
const themes = sourceOf('assets/css/themes.css')

test('sidebar and header look the same on every route', () => {
    assert.doesNotMatch(sidebar, /isDashboard/)
    assert.doesNotMatch(header, /'\/home'/)
})

test('user and admin sidebars share the panel and item classes', () => {
    for (const source of [sidebar, adminNavigation]) {
        assert.match(source, /\bsidebar-panel\b/)
        assert.match(source, /\bsidebar-item\b/)
    }
})

test('user and admin layouts share the mobile drawer', () => {
    for (const source of [userLayout, adminLayout]) {
        assert.match(source, /class="navigation-dialog"/)
        assert.match(source, /class="navigation-sheet"/)
        assert.match(source, /class="navigation-close"/)
    }
    assert.doesNotMatch(adminLayout, /admin-navigation-dialog/)
})

test('drawer has one frame and the shared width', () => {
    const panel = declarationsOf(responsive, '.navigation-sheet .sidebar-panel')
    assert.ok(panel.includes('border: 0'))
    assert.ok(panel.includes('border-radius: 0'))

    const sheet = declarationsOf(responsive, '.navigation-sheet')
    assert.ok(sheet.includes('width: min(20rem, calc(100vw - 3rem))'))
})

test('both sidebar logos leave room for the drawer close button', () => {
    assert.match(sidebar, /\blogo-area\b/)
    assert.match(adminNavigation, /\blogo-area\b/)
    assert.ok(
        declarationsOf(responsive, '.navigation-sheet .logo-area').includes(
            'max-width: calc(100% - 3.5rem)'
        )
    )
})

test('notification, theme and zoom controls use the shared track without own heights', () => {
    for (const source of [accountMenu, notificationCenter, imageViewer]) {
        assert.match(source, /\bcontrol-track\b(?!-)/)
        assert.match(source, /\bcontrol-track-item\b/)
    }

    for (const rule of [
        declarationsOf(notifications, '.notification-tabs'),
        declarationsOf(notifications, '.notification-tabs button'),
        declarationsOf(themes, '.account-theme-controls'),
        declarationsOf(themes, '.account-theme-button'),
        declarationsOf(imageViewer, '.image-zoom-controls'),
        declarationsOf(imageViewer, '.image-zoom-controls button')
    ]) {
        assert.ok(
            rule.every(declaration => {
                return !/^(min-height|height|border-radius|position: static|overflow)/.test(declaration)
            }),
            rule.join('; ')
        )
    }
})

test('wrapped filters do not clip or overlap their touch hit areas', () => {
    const start = responsive.indexOf('@media (max-width: 1100px), (pointer: coarse) {')
    assert.notEqual(start, -1)
    const block = responsive.slice(start, responsive.indexOf('\n}', start))
    assert.match(
        block,
        /\.item-filters \{\s+flex-wrap: wrap;\s+row-gap: 0\.5rem;\s+overflow: visible;/
    )
    assert.doesNotMatch(
        responsive,
        /\.(?:filter-btn|detail-tabs button)[^{}]*\{[^}]*height: var\(--spacing-control\)/
    )
})

test('drawer scrolls as a whole so the footer stays reachable', () => {
    const panel = declarationsOf(responsive, '.navigation-sheet .sidebar-panel')
    assert.ok(panel.includes('overflow-y: auto'))

    const navigation = declarationsOf(responsive, '.navigation-sheet .sidebar-panel > nav')
    assert.ok(navigation.includes('flex: 1 0 auto'))
    assert.ok(navigation.includes('overflow: visible'))
})

test('desktop sidebars scroll as a whole only in very short windows', () => {
    const start = responsive.indexOf('@media (max-height: 31.25rem) {')
    assert.notEqual(start, -1)
    const block = responsive.slice(start, responsive.indexOf('\n}', start))
    assert.match(block, /\.sidebar-panel \{\s+overflow-y: auto;/)
    assert.match(block, /\.sidebar-panel > nav \{\s+flex: 1 0 auto;\s+overflow: visible;/)
})

test('both layouts leave room for focus outlines at the edges of main', () => {
    assert.match(userLayout, /<main class="user-content /)
    assert.match(adminLayout, /class="admin-content /)
    assert.deepEqual(declarationsOf(responsive, ':is(.user-content, .admin-content)'), [
        'margin: -0.375rem',
        'padding: 0.375rem'
    ])
})
