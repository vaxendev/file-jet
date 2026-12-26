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
const userLayout = sourceOf('layouts/user.vue')
const adminLayout = sourceOf('layouts/admin.vue')
const responsive = sourceOf('assets/css/responsive.css')
const notifications = sourceOf('assets/css/notifications.css')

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

test('notification filters fill the control height on compact and touch screens', () => {
    const start = notifications.indexOf('@media (max-width: 1100px), (pointer: coarse) {')
    assert.notEqual(start, -1)
    const block = notifications.slice(start, notifications.indexOf('\n}', start))
    assert.match(block, /\.notification-tabs button \{\s+min-height: var\(--spacing-control\);/)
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
