import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const created: Array<{ url: string; quit: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }> = []

vi.mock("ioredis", () => ({
    default: class {
        url: string
        quit = vi.fn(async () => "OK")
        disconnect = vi.fn()
        constructor(url: string) {
            this.url = url
            created.push(this)
        }
        on() {
            return this
        }
    },
}))

const { closeValkey, getValkeyClient, isValkeyEnabled, valkeyUrl } = await import("./valkey")

const env = { backend: process.env.QUEUE_BACKEND, url: process.env.VALKEY_URL }

beforeEach(() => {
    created.length = 0
})

afterEach(async () => {
    await closeValkey()
    process.env.QUEUE_BACKEND = env.backend
    process.env.VALKEY_URL = env.url
    if (env.backend === undefined) delete process.env.QUEUE_BACKEND
    if (env.url === undefined) delete process.env.VALKEY_URL
})

describe("valkey config", () => {
    it("uses Valkey only when VALKEY_URL is set and the backend is not sqlite", () => {
        delete process.env.QUEUE_BACKEND
        delete process.env.VALKEY_URL
        expect(valkeyUrl()).toBeNull()
        expect(isValkeyEnabled()).toBe(false)

        process.env.VALKEY_URL = " redis://valkey:6379 "
        expect(valkeyUrl()).toBe("redis://valkey:6379")
        expect(isValkeyEnabled()).toBe(true)

        process.env.QUEUE_BACKEND = "SQLite"
        expect(isValkeyEnabled()).toBe(false)
        process.env.QUEUE_BACKEND = "db"
        expect(isValkeyEnabled()).toBe(false)
        process.env.QUEUE_BACKEND = "valkey"
        expect(isValkeyEnabled()).toBe(true)
    })

    it("reuses one client per URL, replaces it when the URL changes, and closes it", async () => {
        process.env.QUEUE_BACKEND = "valkey"
        process.env.VALKEY_URL = "redis://one:6379"
        const first = getValkeyClient()
        expect(getValkeyClient()).toBe(first)
        expect(created).toHaveLength(1)

        process.env.VALKEY_URL = "redis://two:6379"
        const second = getValkeyClient()
        expect(second).not.toBe(first)
        expect(created.map((client) => client.url)).toEqual(["redis://one:6379", "redis://two:6379"])

        await closeValkey()
        expect(created[1].quit).toHaveBeenCalled()
        expect(getValkeyClient()).not.toBe(second)

        process.env.QUEUE_BACKEND = "sqlite"
        expect(getValkeyClient()).toBeNull()
    })
})
