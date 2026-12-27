import { randomUUID } from 'node:crypto'

// Answers like PostgreSQL: true, false, or null when a missing value leaves it open.
const not = result => {
    return result === null ? null : !result
}
const every = results => {
    if (results.includes(false)) {
        return false
    }

    return results.includes(null) ? null : true
}
const some = results => {
    if (results.includes(true)) {
        return true
    }

    return results.includes(null) ? null : false
}
const list = value => {
    return Array.isArray(value) ? value : [value]
}
const plain = value => {
    return value instanceof Date ? value.getTime() : value
}
const isFilter = value => {
    return value !== null && typeof value === 'object' && !(value instanceof Date)
}
const operators = {
    equals: (value, expected) => {
        return value === expected
    },
    in: (value, expected) => {
        return expected.includes(value)
    },
    notIn: (value, expected) => {
        return !expected.includes(value)
    },
    gt: (value, expected) => {
        return value > expected
    },
    gte: (value, expected) => {
        return value >= expected
    },
    lt: (value, expected) => {
        return value < expected
    },
    lte: (value, expected) => {
        return value <= expected
    }
}

// Prisma passes these values on to LIKE or ILIKE, where % and _ stand for other characters.
const patterns = {
    contains: value => {
        return `%${value}%`
    },
    startsWith: value => {
        return `${value}%`
    },
    endsWith: value => {
        return `%${value}`
    }
}

function matchesPattern(value, pattern, mode) {
    const source = pattern.replace(/\\([\s\S])|[\s\S]/gu, (character, escaped) => {
        if (character === '%') {
            return '.*'
        }

        if (character === '_') {
            return '.'
        }

        return (escaped ?? character).replace(/[$()*+.?[\\\]^{|}]/, '\\$&')
    })

    return new RegExp(`^${source}$`, mode === 'insensitive' ? 'isu' : 'su').test(value)
}

function matchesValue(value, expected) {
    if (expected === null) {
        return value === null
    }

    if (!isFilter(expected)) {
        return value === null ? null : plain(value) === plain(expected)
    }

    const { mode, ...filters } = expected
    const fold = entry => {
        return mode === 'insensitive' && typeof entry === 'string' ? entry.toLowerCase() : entry
    }

    return every(
        Object.entries(filters).map(([name, filter]) => {
            if (filter === undefined) {
                return true
            }

            if (name === 'not') {
                return not(matchesValue(value, filter))
            }

            if (patterns[name]) {
                return value === null ? null : matchesPattern(value, patterns[name](filter), mode)
            }

            if (!operators[name]) {
                throw new Error(`Unknown filter ${name}`)
            }

            if (Array.isArray(filter) && !filter.length) {
                return name === 'notIn'
            }

            if (name === 'equals' && mode === 'insensitive' && value !== null) {
                return matchesPattern(value, filter, mode)
            }

            return value === null
                ? null
                : operators[name](fold(plain(value)), fold(plain(filter)))
        })
    )
}

function matches(row, where = {}) {
    return every(
        Object.entries(where).map(([name, expected]) => {
            if (expected === undefined) {
                return true
            }

            if (name === 'AND') {
                return every(
                    list(expected).map(part => {
                        return matches(row, part)
                    })
                )
            }

            if (name === 'OR') {
                return some(
                    expected.map(part => {
                        return matches(row, part)
                    })
                )
            }

            if (name === 'NOT') {
                if (Array.isArray(expected)) {
                    throw new Error('Use one condition in NOT, a list has no obvious meaning.')
                }

                return not(matches(row, expected))
            }

            if (!Object.hasOwn(row, name)) {
                throw new Error(`Unknown column ${name}`)
            }

            if (isFilter(row[name])) {
                return matches(row[name], expected)
            }

            return matchesValue(row[name], expected)
        })
    )
}

function sorted(rows, orderBy) {
    const keys = orderBy ? list(orderBy).flatMap(Object.entries) : []

    return rows.toSorted((left, right) => {
        for (const [name, direction] of keys) {
            const [a, b] = [plain(left[name]), plain(right[name])]

            if (a !== b) {
                return a < b === (direction === 'asc') ? -1 : 1
            }
        }

        return 0
    })
}

function project(row, select) {
    if (!select) {
        return {
            ...row
        }
    }

    return Object.fromEntries(
        Object.keys(select).map(name => {
            return [name, row[name]]
        })
    )
}

export const ownerId = '10000000-0000-4000-8000-000000000001'

const defaults = {
    folders: {
        parent_folder_id: null,
        hidden: false,
        tags: []
    },
    files: {
        folder_id: null,
        hidden: false,
        tags: [],
        mime_type: null,
        revision: 1,
        size: 1n
    },
    notes: {
        folder_id: null,
        hidden: false,
        tags: [],
        content: '',
        revision: 1,
        size: 1n
    },
    trash: {
        folder_id: null,
        parent_folder_id: null,
        root_folder_id: null,
        original_name: null,
        mime_type: null,
        storage_key: null,
        content: null,
        hidden: false,
        tags: [],
        revision: 1,
        size: null,
        deleted_at: new Date(0)
    },
    activity_entries: {
        item_id: null,
        item_type: 'file',
        action: 'renamed',
        previous_name: null,
        location: null,
        request_key: null,
        created_at: new Date(0)
    },
    file_scans: {
        status: 'infected',
        threat: null,
        message: null,
        checked_at: null
    },
    file_versions: {
        revision: 1,
        size: 1n
    },
    file_requests: {
        folder_id: null,
        title: 'Inbox',
        description: '',
        is_open: true,
        expires_at: null,
        max_file_size: 1000,
        max_files: 100,
        received_count: 0,
        created_at: new Date(0)
    },
    request_uploads: {
        file_id: null,
        sender_name: '',
        sender_note: '',
        size: 1n,
        status: 'pending',
        storage_key: null,
        mime_type: null,
        reviewed_at: null,
        created_at: new Date(0)
    },
    shared_items: {},
    favorites: {
        folder_id: null,
        file_id: null,
        note_id: null
    },
    upload_sessions: {
        request_id: null,
        result: null
    },
    users: {
        username: 'owner',
        email: null,
        role: 'USER',
        hidden_password_hash: 'a-hash',
        storage_used: 1000n,
        storage_limit: 100000n,
        created_at: new Date(0)
    },
    admin_events: {
        actor_id: null,
        actor_username: 'owner',
        target_user_id: null,
        target_username: null,
        team_id: null,
        team_name: null,
        message_id: null,
        action: 'account_updated',
        role_before: null,
        role_after: null,
        quota_before: null,
        quota_after: null,
        created_at: new Date(0)
    }
}

export function memoryPrisma(rows = {}) {
    const tables = Object.fromEntries(
        Object.keys(defaults).map(name => {
            return [name, []]
        })
    )
    const calls = []
    const writes = []

    const add = (name, data) => {
        const values = Object.fromEntries(
            Object.entries(data).filter(([, value]) => {
                return value !== undefined
            })
        )
        const row = {
            id: randomUUID(),
            user_id: ownerId,
            ...defaults[name],
            ...values
        }

        if (['request_uploads', 'users', 'admin_events'].includes(name)) {
            delete row.user_id
        }

        tables[name].push(row)

        return row
    }
    const joined = (name, row) => {
        if (name === 'request_uploads') {
            return {
                ...row,
                request: tables.file_requests.find(({ id }) => {
                    return id === row.request_id
                })
            }
        }

        if (name === 'activity_entries') {
            return {
                ...row,
                users: tables.users.find(({ id }) => {
                    return id === row.user_id
                })
            }
        }

        if (name === 'file_requests') {
            return {
                ...row,
                _count: {
                    uploads: tables.request_uploads.filter(upload => {
                        return upload.request_id === row.id && upload.status === 'pending'
                    }).length
                }
            }
        }

        return row
    }
    const prisma = {
        async $transaction(work) {
            if (typeof work !== 'function') {
                return Promise.all(work)
            }

            const before = structuredClone(tables)

            try {
                return await work(prisma)
            } catch (error) {
                Object.assign(tables, before)
                throw error
            }
        },
        async $queryRaw(strings, ...values) {
            const sql = strings.join('?')
            calls.push(sql.includes('ancestors') ? 'ancestors' : 'lock')

            if (sql.includes('pg_advisory_xact_lock')) {
                return []
            }

            if (sql.includes('FROM users')) {
                return tables.users.filter(row => {
                    return row.id === values[0]
                })
            }

            const table = /FROM (\w+)/.exec(sql)[1]

            if (!sql.includes('ancestors')) {
                return tables[table].filter(row => {
                    return row.id === values[0] && (values.length < 2 || row.user_id === values[1])
                })
            }

            const ids = new Set(values[0])

            for (const id of ids) {
                const parent = tables.folders.find(row => {
                    return row.id === id
                })?.parent_folder_id

                if (parent) {
                    ids.add(parent)
                }
            }

            return [
                {
                    hidden: tables.folders.some(row => {
                        return row.hidden && ids.has(row.id)
                    })
                }
            ]
        },
        async $executeRaw(strings, ...values) {
            const sql = strings.join('?')

            if (!/UPDATE activity_entries\s+SET request_key = 'hidden:' \|\|/.test(sql)) {
                throw new Error('Unknown statement')
            }

            calls.push('activity_entries.mark')
            writes.push('activity_entries.mark')
            const [userId, itemIds, entryIds = []] = values

            for (const row of tables.activity_entries) {
                if (
                    row.user_id === userId &&
                    (itemIds.includes(row.item_id) || entryIds.includes(row.id)) &&
                    !row.request_key?.startsWith('hidden:')
                ) {
                    row.request_key = `hidden:${row.request_key ?? row.id}`
                }
            }
        }
    }

    for (const name of Object.keys(tables)) {
        const find = ({ where, orderBy, take = Infinity, skip = 0 } = {}) => {
            const found = tables[name].filter(row => {
                return matches(joined(name, row), where) === true
            })

            return sorted(found, orderBy).slice(skip, skip + take)
        }
        const read = (method, run) => {
            return async query => {
                calls.push(`${name}.${method}`)

                return run(query)
            }
        }
        const write = (method, run) => {
            return async query => {
                calls.push(`${name}.${method}`)
                writes.push(`${name}.${method}`)

                return run(query)
            }
        }
        const findFirst = query => {
            const [row] = find(query)

            return row ? project(joined(name, row), query.select) : null
        }
        const remove = query => {
            const found = find(query)
            tables[name] = tables[name].filter(row => {
                return !found.includes(row)
            })

            return {
                count: found.length
            }
        }
        const change = query => {
            const found = find(query)

            for (const row of found) {
                for (const [column, value] of Object.entries(query.data)) {
                    if (value?.increment !== undefined) {
                        row[column] += value.increment
                    } else if (value?.decrement !== undefined) {
                        row[column] -= value.decrement
                    } else if (value !== undefined) {
                        row[column] = value
                    }
                }
            }

            return found
        }

        prisma[name] = {
            findMany: read('findMany', (query = {}) => {
                return find(query).map(row => {
                    return project(joined(name, row), query.select)
                })
            }),
            findFirst: read('findFirst', findFirst),
            findUnique: read('findUnique', findFirst),
            count: read('count', query => {
                return find(query).length
            }),
            create: write('create', ({ data }) => {
                return add(name, data)
            }),
            createMany: write('createMany', ({ data }) => {
                for (const row of data) {
                    add(name, row)
                }
            }),
            update: write('update', query => {
                return change(query)[0]
            }),
            updateMany: write('updateMany', query => {
                return {
                    count: change(query).length
                }
            }),
            delete: write('delete', remove),
            deleteMany: write('deleteMany', remove)
        }

        for (const row of rows[name] ?? []) {
            add(name, row)
        }
    }

    const hasOwner = tables.users.some(({ id }) => {
        return id === ownerId
    })

    if (!hasOwner) {
        add('users', {
            id: ownerId
        })
    }

    return {
        prisma,
        tables,
        calls,
        writes
    }
}
