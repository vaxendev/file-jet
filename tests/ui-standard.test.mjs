import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { findUiViolations } from '../maintenance/check-ui-standard.mjs'

const stylesheet = readFileSync(
    new URL('../app/assets/css/tailwind.css', import.meta.url),
    'utf8'
).replaceAll('\r\n', '\n')

function valuesOf(file, source) {
    return findUiViolations(file, source).map(violation => {
        return violation.value
    })
}

function locationsOf(file, source) {
    return findUiViolations(file, source).map(violation => {
        return `${violation.line} ${violation.value}`
    })
}

function template(classes) {
    return `<template><div class="${classes}" /></template>`
}

function blockOf(header) {
    const start = stylesheet.indexOf(`\n${header} {\n`)
    assert.notEqual(start, -1, `${header} bulunamadı`)
    return stylesheet.slice(start + 1, stylesheet.indexOf('\n}\n', start) + 2)
}

test('guard reports scale and arbitrary classes', () => {
    const source = template(
        'max-phone:rounded-xl !rounded-md hover:rounded-t-3xl rounded-[10px] rounded-lg! rounded'
    )
    assert.deepEqual(valuesOf('a.vue', source), [
        'rounded-xl',
        'rounded-md',
        'rounded-t-3xl',
        'rounded-[10px]',
        'rounded-lg',
        'rounded'
    ])
})

test('guard accepts the vocabulary', () => {
    const source = template(
        'rounded-panel rounded-t-panel max-phone:rounded-control rounded-small! rounded-full rounded-br-none rounded-[inherit]'
    )
    assert.deepEqual(valuesOf('a.vue', source), [])
})

test('guard reports the right line in multi-line classes and scripts', () => {
    const source = [
        '<template>',
        '    <div',
        '        class="',
        '            flex',
        '            rounded-xl',
        '        "',
        '        :class="',
        "            open ? 'rounded-3xl p-3' : 'p-4'",
        '        "',
        '    />',
        '</template>',
        '',
        '<script setup lang="ts">',
        "const panel = 'rounded-2xl p-3'",
        '</script>'
    ].join('\n')
    assert.deepEqual(locationsOf('a.vue', source), [
        '5 rounded-xl',
        '8 rounded-3xl',
        '14 rounded-2xl'
    ])
})

test('guard keeps line numbers with CRLF line endings', () => {
    const source = '<template>\r\n    <div\r\n        class="p-4\r\n        rounded-xl"\r\n    />'
    assert.deepEqual(locationsOf('a.vue', source), ['4 rounded-xl'])
})

test('guard reads component class props and ui objects', () => {
    const source = [
        '<template>',
        '    <NuxtLink active-class="rounded-md" />',
        '    <UModal :ui="{ content: \'rounded-lg p-4\' }" />',
        '</template>'
    ].join('\n')
    assert.deepEqual(locationsOf('a.vue', source), ['2 rounded-md', '3 rounded-lg'])
})

test('guard reads template literals and strings after a regex with quotes', () => {
    const source = [
        "const clean = name.replace(/['\"`]/g, '')",
        "const box = `flex ${open ? 'rounded-xl' : 'p-4'} rounded-lg`",
        'const html = `<div class="rounded-md p-3">`'
    ].join('\n')
    assert.deepEqual(locationsOf('a.ts', source), [
        '2 rounded-xl',
        '2 rounded-lg',
        '3 rounded-md'
    ])
})

test('guard reports @apply', () => {
    assert.deepEqual(valuesOf('a.css', '.a { @apply border rounded-lg; }'), ['rounded-lg'])
})

test('guard reports CSS radii', () => {
    const source = [
        '.a { border-radius: 12px; }',
        '.b { border-radius: 1rem 1rem 0 0; }',
        '.c { border-top-left-radius: 4px; }',
        '.d { border-end-end-radius: 1rem }'
    ].join('\n')
    assert.deepEqual(locationsOf('a.css', source), [
        '1 12px',
        '2 1rem 1rem 0 0',
        '3 4px',
        '4 1rem'
    ])
})

test('guard accepts CSS tokens', () => {
    const source = [
        '.a { border-radius: var(--radius-panel) var(--radius-panel) 0 0; }',
        '.b { border-radius: 50%; }',
        '.c { border-radius: 999px; }',
        '.d { border-radius: inherit; }',
        '.e { border-radius: 0 !important; }'
    ].join('\n')
    assert.deepEqual(valuesOf('a.css', source), [])
})

test('guard reports inline and script styles', () => {
    const source = [
        '<template>',
        '    <div style="border-radius: 10px" />',
        '    <div class="[border-radius:10px]" />',
        '</template>',
        '<script setup>',
        "const style = { borderRadius: '10px' }",
        '</script>'
    ].join('\n')
    assert.deepEqual(locationsOf('a.vue', source), ['2 10px', '3 10px', '6 10px'])
})

test('guard ignores other uses of the word', () => {
    const source = [
        '<template>',
        '    <Icon name="material-symbols:delete-rounded" />',
        '    <Icon :name="open ? \'solar:users-group-rounded-linear\' : \'solar:rounded-magnifer-linear\'" />',
        '</template>',
        '<script setup>',
        "const icon = 'solar:rounded-magnifer-linear'",
        'const rounded = Math.round(1)',
        "const label = localize('Use rounded numbers')",
        '</script>',
        '<style>',
        ':root { --radius-panel: 1rem; }',
        '</style>'
    ].join('\n')
    assert.deepEqual(valuesOf('a.vue', source), [])
})

test('guard accepts zero with a unit and full percentages', () => {
    const source = [
        '.a { border-radius: 0px; }',
        '.b { border-radius: 100%; }',
        '.c { border-radius: 0px 100% 10px; }'
    ].join('\n')
    assert.deepEqual(locationsOf('a.css', source), ['3 0px 100% 10px'])
})

test('guard skips lucide and mdi icon names', () => {
    const source = [
        '<template>',
        '    <Icon :name="open ? \'lucide:rounded-corner\' : \'mdi:rounded-corner\'" />',
        '    <div :class="open ? \'hover:rounded-xl\' : \'\'" />',
        '</template>'
    ].join('\n')
    assert.deepEqual(locationsOf('a.vue', source), ['3 rounded-xl'])
})

test('guard ignores comments but keeps line numbers', () => {
    const source = [
        '<template>',
        '    <!-- class="rounded-xl"',
        '    -->',
        '    <input accept="image/*" class="rounded-md" />',
        '</template>',
        '<script setup>',
        "// 'rounded-xl'",
        "const url = 'https://example.com' // 'rounded-xl'",
        "const box = 'rounded-lg'",
        '</script>',
        '<style>',
        '/* border-radius: 4px',
        '*/',
        '.a { border-radius: 6px; }',
        '</style>'
    ].join('\n')
    assert.deepEqual(locationsOf('a.vue', source), ['4 rounded-md', '9 rounded-lg', '14 6px'])
})

test('guard does not treat slashes in markup attributes as comments', () => {
    const source = [
        '<template>',
        '    <p title="a // b" class="rounded-xl" />',
        '    <p title="a /* b" class="rounded-lg" />',
        '    <p title="<!-- a" class="rounded-md" />',
        '    <p title="b */ -->" />',
        '</template>'
    ].join('\n')
    assert.deepEqual(locationsOf('a.vue', source), ['2 rounded-xl', '3 rounded-lg', '4 rounded-md'])
})

test('guard does not treat comment marks inside script strings as comments', () => {
    const source = [
        'const open = "a /* b"',
        'const box = "rounded-xl"',
        "const text = 'a // b'; const card = 'rounded-lg'",
        "const mark = `a /* b // c`; const style = { borderRadius: '10px' }",
        '/* end */'
    ].join('\n')
    assert.deepEqual(locationsOf('a.ts', source), ['2 rounded-xl', '3 rounded-lg', '4 10px'])
})

test('guard ignores script comments wherever they appear', () => {
    const source = [
        "const first = 1;// 'rounded-xl' don't",
        "const second = 1/* { borderRadius: '10px' }",
        "'rounded-xl' */",
        "// it's a comment before a regex",
        "/['\"]/.test(name) // 'rounded-xl'",
        "const box = `${/* 'rounded-xl' */ 'rounded-lg'}`"
    ].join('\n')
    assert.deepEqual(locationsOf('a.ts', source), ['6 rounded-lg'])
    const bound = '<template><p :class="/* \'rounded-xl\' */ box" /></template>'
    assert.deepEqual(valuesOf('a.vue', bound), [])
})

test('guard keeps CSS after URLs and quoted comment marks', () => {
    const source = [
        '@import url(//cdn.example.com/a.css); .a { border-radius: 1px; }',
        '.b { background: url(https://example.com/*.png); border-radius: 2px; }',
        '.c { content: "a /* b"; border-radius: 3px; }',
        ".d { width: 1px/* it's border-radius: 4px */; border-radius: 5px; }"
    ].join('\n')
    assert.deepEqual(locationsOf('a.css', source), ['1 1px', '2 2px', '3 3px', '4 5px'])
})

test('guard ignores radius type declarations', () => {
    const source = [
        'type Box = { borderRadius: string }',
        "type Card = { 'border-radius': string | number; color: string }",
        'const box = { borderRadius: 12 }'
    ].join('\n')
    assert.deepEqual(locationsOf('a.ts', source), ['3 12'])
})

test('guard honours exceptions for the matching file and line only', () => {
    const line = '.a { border-radius: 3px; }'
    const exceptions = [
        {
            file: 'a.css',
            source: line,
            reason: 'Test'
        }
    ]
    assert.deepEqual(findUiViolations('a.css', `    ${line}`, exceptions), [])
    assert.equal(findUiViolations('b.css', `    ${line}`, exceptions).length, 1)
    assert.equal(findUiViolations('a.css', '.b { border-radius: 3px; }', exceptions).length, 1)
})

test('theme declares the shared size tokens', () => {
    const theme = blockOf('@theme static')
    for (const declaration of [
        '--radius-panel: 1rem;',
        '--radius-control: 0.75rem;',
        '--radius-small: 0.5rem;',
        '--spacing-sidebar: 16rem;',
        '--spacing-control: 2.5rem;'
    ]) {
        assert.ok(theme.includes(declaration), declaration)
    }
    assert.equal(stylesheet.match(/--radius-panel:/g).length, 1)
    assert.match(stylesheet, /--ui-radius: 0\.5rem;/)
})

test('controls grow to 44px on small and touch screens', () => {
    const media = blockOf('@media (max-width: 1100px), (pointer: coarse)')
    assert.match(media, /:root \{\s*--spacing-control: 2\.75rem;\s*\}/)
})

test('control tracks keep the control height and touch items get a full height hit area', () => {
    const track = blockOf('@utility control-track')
    const item = blockOf('@utility control-track-item')
    const [base, touch] = item.split('@media (max-width: 1100px), (pointer: coarse) {')
    assert.match(track, /min-height: var\(--spacing-control\);/)
    assert.doesNotMatch(track, /(?<!min-)height:/)
    assert.match(track, /\bp-0\.75\b/)
    assert.match(base, /\brelative\b/)
    assert.match(base, /min-height: calc\(var\(--spacing-control\) - 0\.5rem\);/)
    assert.doesNotMatch(touch ?? '', /height:/)
    assert.match(
        touch ?? '',
        /&::before \{\s*position: absolute;\s*inset: -0\.25rem -1px;\s*content: '';\s*\}/
    )
})
