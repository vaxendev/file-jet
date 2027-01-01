import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadSource } from './helpers/source-module.mjs'

const {
    changeShareExample,
    createShareExample,
    downloadShareExample,
    getShareExampleOwnerStatus,
    getShareExampleView,
    readDownloadLimit,
    sampleSharePassword,
    shareExampleDays,
    unlockShareExample
} = loadSource('app/utils/shareExample.ts')

function exampleWith(changes) {
    return changeShareExample(createShareExample(), changes)
}

function downloadTimes(state, times) {
    let next = state
    for (let index = 0; index < times; index++) {
        next = downloadShareExample(next)
    }
    return next
}

test('the example starts with an open link', () => {
    const state = createShareExample()

    assert.deepEqual(state, {
        hasPassword: false,
        expiry: '7',
        maxDownloads: 3,
        openedAfterDays: 0,
        isUnlocked: false,
        downloadCount: 0
    })
    assert.equal(getShareExampleView(state), 'file')
    assert.equal(getShareExampleOwnerStatus(state), 'active')
})

test('a link closes on the day it expires', () => {
    const closed = [
        ['1', 2],
        ['7', 8],
        ['30', 31]
    ]
    const open = [
        ['7', 2],
        ['never', 31]
    ]

    assert.deepEqual(Array.from(shareExampleDays), [0, 2, 8, 31])

    for (const [expiry, openedAfterDays] of closed) {
        const state = exampleWith({
            expiry,
            openedAfterDays
        })
        assert.equal(getShareExampleView(state), 'unavailable', `${expiry}/${openedAfterDays}`)
    }

    for (const [expiry, openedAfterDays] of open) {
        const state = exampleWith({
            expiry,
            openedAfterDays
        })
        assert.equal(getShareExampleView(state), 'file', `${expiry}/${openedAfterDays}`)
    }
})

test('a password comes before the file', () => {
    const locked = exampleWith({
        hasPassword: true
    })

    assert.equal(getShareExampleView(locked), 'password')
    assert.equal(getShareExampleView(unlockShareExample(locked, 'wrong')), 'password')
    assert.equal(getShareExampleView(unlockShareExample(locked, sampleSharePassword)), 'file')
})

test('a closed link never asks for the password', () => {
    const expired = exampleWith({
        hasPassword: true,
        expiry: '1',
        openedAfterDays: 2
    })
    const used = downloadShareExample(
        exampleWith({
            maxDownloads: 1
        })
    )
    const limited = changeShareExample(used, {
        hasPassword: true
    })

    assert.equal(getShareExampleView(expired), 'unavailable')
    assert.equal(getShareExampleView(limited), 'unavailable')
})

test('changed settings ask for the password again', () => {
    const unlocked = unlockShareExample(
        exampleWith({
            hasPassword: true
        }),
        sampleSharePassword
    )
    const changes = [
        {
            hasPassword: false
        },
        {
            expiry: 'never'
        },
        {
            maxDownloads: 5
        },
        {
            openedAfterDays: 2
        }
    ]

    assert.equal(unlocked.isUnlocked, true)

    for (const change of changes) {
        assert.equal(changeShareExample(unlocked, change).isUnlocked, false)
    }
})

test('a limit of one counts one download', () => {
    const state = downloadTimes(
        exampleWith({
            maxDownloads: 1
        }),
        2
    )

    assert.equal(state.downloadCount, 1)
    assert.equal(getShareExampleView(state), 'unavailable')
})

test('nothing downloads behind a password or an expired link', () => {
    const locked = exampleWith({
        hasPassword: true
    })
    const expired = exampleWith({
        openedAfterDays: 8
    })

    assert.equal(downloadShareExample(locked).downloadCount, 0)
    assert.equal(downloadShareExample(expired).downloadCount, 0)
})

test('a higher or removed limit reopens the link and keeps the count', () => {
    const closed = downloadShareExample(
        exampleWith({
            maxDownloads: 1
        })
    )
    const raised = changeShareExample(closed, {
        maxDownloads: 2
    })
    const unlimited = changeShareExample(closed, {
        maxDownloads: null
    })

    assert.equal(raised.downloadCount, 1)
    assert.equal(getShareExampleView(raised), 'file')
    assert.equal(unlimited.downloadCount, 1)
    assert.equal(getShareExampleView(unlimited), 'file')
})

test('a limit below the used count closes the link', () => {
    const state = changeShareExample(downloadTimes(createShareExample(), 2), {
        maxDownloads: 1
    })

    assert.equal(state.downloadCount, 2)
    assert.equal(getShareExampleView(state), 'unavailable')
})

test('the owner sees the limit before the end date', () => {
    const used = downloadTimes(createShareExample(), 3)
    const usedAndExpired = changeShareExample(used, {
        openedAfterDays: 8
    })
    const expired = exampleWith({
        openedAfterDays: 8
    })

    assert.equal(getShareExampleOwnerStatus(usedAndExpired), 'limit-reached')
    assert.equal(getShareExampleOwnerStatus(expired), 'expired')
})

test('the limit follows the rules of the share form', () => {
    assert.equal(readDownloadLimit(''), null)
    assert.equal(readDownloadLimit(1), 1)
    assert.equal(readDownloadLimit('3'), 3)
    assert.equal(readDownloadLimit(1000000), 1000000)

    for (const value of [0, -1, 1.5, 1000001, 'abc']) {
        assert.equal(readDownloadLimit(value), undefined, String(value))
    }
})

test('state functions leave their input alone', () => {
    const state = Object.freeze(
        exampleWith({
            hasPassword: true
        })
    )
    const unlocked = Object.freeze(unlockShareExample(state, sampleSharePassword))
    const downloaded = downloadShareExample(unlocked)

    assert.equal(state.isUnlocked, false)
    assert.equal(unlocked.downloadCount, 0)
    assert.equal(downloaded.downloadCount, 1)
    assert.notEqual(
        changeShareExample(unlocked, {
            expiry: 'never'
        }),
        unlocked
    )
    assert.equal(unlocked.expiry, '7')
})
