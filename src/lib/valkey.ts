import Redis from "ioredis"

const globalForValkey = globalThis as unknown as {
    valkeyClient?: Redis | null
    valkeyUrl?: string
}

export function valkeyUrl(): string | null {
    const backend = process.env.QUEUE_BACKEND?.trim().toLowerCase()
    if (backend === "sqlite" || backend === "db") return null
    const url = process.env.VALKEY_URL?.trim()
    return url ? url : null
}

export function isValkeyEnabled(): boolean {
    return valkeyUrl() !== null
}

export function getValkeyClient(): Redis | null {
    const url = valkeyUrl()
    if (!url) return null
    if (globalForValkey.valkeyClient && globalForValkey.valkeyUrl === url) {
        return globalForValkey.valkeyClient
    }
    const client = new Redis(url, {
        maxRetriesPerRequest: 3,
        enableReadyCheck: true,
        lazyConnect: false,
    })
    client.on("error", (error) => {
        console.error("[valkey] connection error:", error.message)
    })
    globalForValkey.valkeyClient = client
    globalForValkey.valkeyUrl = url
    return client
}

export async function closeValkey() {
    const client = globalForValkey.valkeyClient
    if (!client) return
    globalForValkey.valkeyClient = null
    globalForValkey.valkeyUrl = undefined
    await client.quit().catch(() => client.disconnect())
}
