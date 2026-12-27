import assert from 'node:assert/strict'
import { test } from 'node:test'
import argon2 from 'argon2'
import { ownerId } from './helpers/memory-prisma.mjs'
import { startRoutes } from './helpers/route-server.mjs'

const editedId = 'abcdef00-0000-4000-8000-000000000001'
const password = 'a-test-password'

const admin = {
    id: ownerId,
    username: 'owner',
    role: 'ADMIN'
}

const stubs = {
    argon2: {
        default: argon2
    }
}

const settings = {
    role: 'USER',
    storageLimit: '100000'
}

const accountActions = {
    async 'changing your own account'(t, existing, account) {
        const { locked } = await startRoutes(t, {
            rows: {
                users: [existing]
            },
            routes: ['users/@me/index.patch.ts']
        })

        return locked('patch', '/api/users/@me', account)
    },
    async 'creating an account'(t, existing, account) {
        const { locked } = await startRoutes(t, {
            rows: {
                users: [admin, existing]
            },
            routes: ['admin/users/index.post.ts'],
            stubs
        })

        return locked('post', '/api/admin/users', {
            ...settings,
            ...account,
            password,
            confirmPassword: password
        })
    },
    async 'changing an account'(t, existing, account) {
        const { locked } = await startRoutes(t, {
            rows: {
                users: [
                    admin,
                    existing,
                    {
                        id: editedId,
                        username: 'edited'
                    }
                ]
            },
            routes: ['admin/users/[id].patch.ts'],
            stubs
        })

        return locked('patch', `/api/admin/users/${editedId}`, {
            ...settings,
            ...account
        })
    }
}

for (const [action, run] of Object.entries(accountActions)) {
    test(`${action}: other characters in the user name are another name`, async t => {
        for (const [existing, username] of [
            ['ali-can', 'ali_can'],
            ['100 items', '100%'],
            ['ali-can', 'ali%']
        ]) {
            const { status, json } = await run(
                t,
                {
                    username: existing
                },
                {
                    username,
                    email: ''
                }
            )
            assert.ok([200, 201].includes(status), `${username}: ${status} ${json.message}`)
            assert.equal(json.user.username, username)
        }
    })

    test(`${action}: other characters in the email are another address`, async t => {
        const { status, json } = await run(
            t,
            {
                username: 'someone',
                email: 'ali-can@example.com'
            },
            {
                username: 'another',
                email: 'ali_can@example.com'
            }
        )
        assert.ok([200, 201].includes(status), `${status} ${json.message}`)
        assert.equal(json.user.email, 'ali_can@example.com')
    })

    test(`${action}: another letter case is the same account`, async t => {
        const existing = {
            username: 'ali_can',
            email: 'Ali_Can@example.com'
        }

        for (const account of [
            {
                username: 'ALI_CAN',
                email: ''
            },
            {
                username: 'another',
                email: 'ALI_CAN@example.com'
            }
        ]) {
            const { status, json } = await run(t, existing, account)
            assert.equal(status, 409)
            assert.match(json.message, /already in use/)
        }
    })

    test(`${action}: a backslash in the user name is compared as it is`, async t => {
        const { status } = await run(
            t,
            {
                username: 'ali\\can'
            },
            {
                username: 'ALI\\CAN',
                email: ''
            }
        )
        assert.equal(status, 409)
    })
}

const values = ['Plan-A.txt', 'plan_b.txt', '100%.txt', 'back\\slash.txt']

const expectations = [
    ['_', ['plan_b.txt']],
    ['%', ['100%.txt']],
    ['\\', ['back\\slash.txt']],
    ['n_b', ['plan_b.txt']],
    ['plan', ['Plan-A.txt', 'plan_b.txt']],
    ['pLaN-a', ['Plan-A.txt']],
    ['missing', []]
]

function activityRows(column) {
    return {
        activity_entries: values.map(value => {
            return {
                name: 'entry',
                [column]: value
            }
        })
    }
}

function accountRows(column) {
    return values.map((value, index) => {
        return {
            username: `account ${index}`,
            [column]: value
        }
    })
}

function adminEventRows(column) {
    return {
        users: [admin],
        admin_events: values.map((value, index) => {
            return {
                team_id: editedId,
                message_id: BigInt(index),
                team_name: 'team',
                [column]: value
            }
        })
    }
}

function accountActivityRows() {
    const users = values.map((username, index) => {
        return {
            id: `abcdef00-0000-4000-8000-00000000001${index}`,
            username
        }
    })

    return {
        users: [admin, ...users],
        activity_entries: users.map(({ id }) => {
            return {
                user_id: id,
                name: 'entry'
            }
        })
    }
}

const activityRoute = ['activity/index.get.ts', '/api/activity?q=']
const usersRoute = ['admin/users/index.get.ts', '/api/admin/users?search=']
const historyFile = 'admin/activity/index.get.ts'
const userHistory = '/api/admin/activity?source=user'
const adminHistory = '/api/admin/activity?source=admin'

const searches = {
    'activity by name': [...activityRoute, activityRows('name'), 'name'],
    'activity by previous name': [...activityRoute, activityRows('previous_name'), 'previousName'],
    'accounts by user name': [
        ...usersRoute,
        {
            users: [admin, ...accountRows('username')]
        },
        'username'
    ],
    'accounts by email': [
        ...usersRoute,
        {
            users: [admin, ...accountRows('email')]
        },
        'email'
    ],
    'user history by account': [
        historyFile,
        `${userHistory}&user=`,
        accountActivityRows(),
        'username'
    ],
    'user history by name': [
        historyFile,
        `${userHistory}&q=`,
        {
            users: [admin],
            ...activityRows('name')
        },
        'name'
    ],
    'user history by previous name': [
        historyFile,
        `${userHistory}&q=`,
        {
            users: [admin],
            ...activityRows('previous_name')
        },
        'previousName'
    ],
    'admin history by account': [
        historyFile,
        `${adminHistory}&user=`,
        adminEventRows('target_username'),
        'username'
    ],
    'admin history by administrator': [
        historyFile,
        `${adminHistory}&actor=`,
        adminEventRows('actor_username'),
        'actorName'
    ],
    'admin history search by account': [
        historyFile,
        `${adminHistory}&q=`,
        adminEventRows('target_username'),
        'username'
    ],
    'admin history search by administrator': [
        historyFile,
        `${adminHistory}&q=`,
        adminEventRows('actor_username'),
        'actorName'
    ],
    'admin history search by team': [
        historyFile,
        `${adminHistory}&q=`,
        adminEventRows('team_name'),
        'team'
    ]
}

for (const [name, [file, url, rows, field]] of Object.entries(searches)) {
    test(`searching ${name} finds only entries with the typed characters`, async t => {
        const { locked } = await startRoutes(t, {
            rows,
            routes: [file]
        })

        for (const [text, expected] of expectations) {
            const { status, json } = await locked('get', url + encodeURIComponent(text))
            assert.equal(status, 200, json.message)
            const found = (json.items ?? json.users).map(item => {
                return field === 'team' ? item.team.name : item[field]
            })
            assert.deepEqual(found.toSorted(), expected.toSorted(), `search for ${text}`)
        }
    })
}
