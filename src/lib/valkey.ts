import Redis from "ioredis"
import { createLogger } from "@/lib/logger"

const log = createLogger("valkey")

const globalForValkey = globalThis as unknown as {
    valkeyClient?: Redis | null
    valkeyUrl?: string
}

/** Returns `VALKEY_URL`, or null when it is unset or `QUEUE_BACKEND` forces the SQLite/DB queue. */
export function valkeyUrl(): string | null {
    const backend = process.env.QUEUE_BACKEND?.trim().toLowerCase()
    if (backend === "sqlite" || backend === "db") return null
    const url = process.env.VALKEY_URL?.trim()
    return url ? url : null
}

/** Whether the Valkey queue backend is configured and selected. */
export function isValkeyEnabled(): boolean {
    return valkeyUrl() !== null
}

/** Returns a process-wide cached Valkey client (recreated if the URL changes), or null when Valkey is disabled. */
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
        log.error("connection error", { err: error })
    })
    globalForValkey.valkeyClient = client
    globalForValkey.valkeyUrl = url
    return client
}

/** Clears the cached Valkey client and quits it gracefully, forcing a disconnect if quit fails. */
export async function closeValkey() {
    const client = globalForValkey.valkeyClient
    if (!client) return
    globalForValkey.valkeyClient = null
    globalForValkey.valkeyUrl = undefined
    await client.quit().catch(() => client.disconnect())
}
