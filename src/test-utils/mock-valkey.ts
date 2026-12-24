/** Creates an in-memory stand-in for the ioredis list and hash commands the video queue uses. */
export function createMockValkey() {
    const lists = new Map<string, string[]>()
    const hashes = new Map<string, Map<string, string>>()
    const getList = (key: string) => {
        let list = lists.get(key)
        if (!list) {
            list = []
            lists.set(key, list)
        }
        return list
    }
    return {
        failNextRpush: false,
        failNextLrem: false,
        async rpush(key: string, value: string) {
            if (this.failNextRpush) {
                this.failNextRpush = false
                throw new Error("Valkey restarting")
            }
            getList(key).push(value)
            return getList(key).length
        },
        async lrange(key: string, start: number, stop: number) {
            const list = getList(key)
            const end = stop < 0 ? list.length + stop + 1 : stop + 1
            return list.slice(start, end)
        },
        async lmove(src: string, dst: string, from: "LEFT" | "RIGHT", to: "LEFT" | "RIGHT") {
            const srcList = getList(src)
            if (srcList.length === 0) return null
            const item = from === "LEFT" ? srcList.shift()! : srcList.pop()!
            const dstList = getList(dst)
            if (to === "LEFT") dstList.unshift(item)
            else dstList.push(item)
            return item
        },
        async lpush(key: string, value: string) {
            getList(key).unshift(value)
            return getList(key).length
        },
        async lrem(key: string, _count: number, value: string) {
            if (this.failNextLrem) {
                this.failNextLrem = false
                throw new Error("Valkey unavailable")
            }
            const list = getList(key)
            const idx = list.indexOf(value)
            if (idx === -1) return 0
            list.splice(idx, 1)
            return 1
        },
        async hset(key: string, field: string, value: string) {
            let map = hashes.get(key)
            if (!map) {
                map = new Map()
                hashes.set(key, map)
            }
            map.set(field, value)
            return 1
        },
        async hdel(key: string, field: string) {
            return hashes.get(key)?.delete(field) ? 1 : 0
        },
        async hvals(key: string) {
            return [...(hashes.get(key)?.values() ?? [])]
        },
        async quit() {
            return "OK"
        },
        disconnect() {},
    }
}

const g = globalThis as unknown as { valkeyClient?: unknown; valkeyUrl?: string }

/** Selects the Valkey queue backend with a fresh mock client; call the returned `restore` in `finally`. */
export function installMockValkey() {
    const origBackend = process.env.QUEUE_BACKEND
    const origUrl = process.env.VALKEY_URL
    const mock = createMockValkey()
    process.env.QUEUE_BACKEND = "valkey"
    process.env.VALKEY_URL = "redis://mock:6379"
    g.valkeyClient = mock
    g.valkeyUrl = "redis://mock:6379"
    const restore = () => {
        g.valkeyClient = null
        g.valkeyUrl = undefined
        if (origBackend === undefined) delete process.env.QUEUE_BACKEND
        else process.env.QUEUE_BACKEND = origBackend
        if (origUrl === undefined) delete process.env.VALKEY_URL
        else process.env.VALKEY_URL = origUrl
    }
    return { mock, restore }
}

export const QUEUE_BACKENDS = ["sqlite", "valkey"] as const

/** Selects a queue backend for one test: the mock Valkey for `valkey`, nothing for `sqlite`. Returns the restore callback. */
export function selectQueueBackend(backend: (typeof QUEUE_BACKENDS)[number]) {
    return backend === "valkey" ? installMockValkey().restore : () => undefined
}
