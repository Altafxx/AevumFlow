import type { FullConfig } from "@playwright/test"

/** Fails fast with a clear message when the local app is not running at the configured base URL. */
export default async function globalSetup(config: FullConfig) {
    const baseURL = config.projects[0]?.use.baseURL ?? "http://localhost:3000"
    try {
        const response = await fetch(baseURL, { redirect: "manual" })
        if (response.status >= 500) throw new Error(`HTTP ${response.status}`)
    } catch (error) {
        throw new Error(
            `The app is not reachable at ${baseURL} (${error instanceof Error ? error.message : error}). ` +
            "Start it with: env -u DATABASE_URL docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d app",
        )
    }
}
