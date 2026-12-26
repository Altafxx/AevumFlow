export type LogLevel = "debug" | "info" | "warn" | "error" | "silent"
export type LogFormat = "pretty" | "json"
export type LogMeta = Record<string, unknown>

const LEVEL_RANK: Record<LogLevel, number> = {
    debug: 10,
    info: 20,
    warn: 30,
    error: 40,
    silent: 50,
}

const REDACTED_KEYS = new Set([
    "password",
    "smtppassword",
    "hashedpassword",
    "secret",
    "totpsecret",
    "token",
    "apikey",
    "authorization",
    "cookie",
    "nextauth_secret",
])

function resolveLevel(raw = process.env.LOG_LEVEL): LogLevel {
    const normalized = raw?.trim().toLowerCase()
    if (
        normalized === "debug"
        || normalized === "info"
        || normalized === "warn"
        || normalized === "error"
        || normalized === "silent"
    ) {
        return normalized
    }
    if (process.env.NODE_ENV === "test") return "silent"
    if (process.env.NODE_ENV === "production") return "info"
    return "debug"
}

function resolveFormat(raw = process.env.LOG_FORMAT): LogFormat {
    const normalized = raw?.trim().toLowerCase()
    if (normalized === "json" || normalized === "pretty") return normalized
    return process.env.NODE_ENV === "production" ? "json" : "pretty"
}

/** Recursively serializes log metadata, expanding `Error` instances, capping nesting at depth 4, and redacting sensitive keys. */
function serializeValue(value: unknown, depth = 0): unknown {
    if (value instanceof Error) {
        return {
            name: value.name,
            message: value.message,
            ...(value.stack ? { stack: value.stack } : {}),
        }
    }
    if (value === null || value === undefined || typeof value !== "object") {
        return value
    }
    if (depth >= 4) return "[Object]"
    if (Array.isArray(value)) {
        return value.map((item) => serializeValue(item, depth + 1))
    }
    const out: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
        if (REDACTED_KEYS.has(key.toLowerCase())) {
            out[key] = "[REDACTED]"
        } else {
            out[key] = serializeValue(entry, depth + 1)
        }
    }
    return out
}

function normalizeMeta(meta?: LogMeta | Error | unknown): LogMeta | undefined {
    if (meta === undefined) return undefined
    if (meta instanceof Error) {
        return { err: serializeValue(meta) }
    }
    if (typeof meta === "object" && meta !== null && !Array.isArray(meta)) {
        return serializeValue(meta) as LogMeta
    }
    return { detail: serializeValue(meta) }
}

function formatPretty(timestamp: string, level: Exclude<LogLevel, "silent">, scope: string | undefined, message: string, meta?: LogMeta) {
    const tag = level.toUpperCase().padEnd(5)
    const prefix = scope ? `[${timestamp}] ${tag} [${scope}] ${message}` : `[${timestamp}] ${tag} ${message}`
    if (!meta || Object.keys(meta).length === 0) return prefix
    return `${prefix} ${JSON.stringify(meta)}`
}

export type Logger = {
    debug: (message: string, meta?: LogMeta | Error | unknown) => void
    info: (message: string, meta?: LogMeta | Error | unknown) => void
    warn: (message: string, meta?: LogMeta | Error | unknown) => void
    error: (message: string, meta?: LogMeta | Error | unknown) => void
    child: (bindings: LogMeta, childScope?: string) => Logger
}

/** Creates a scoped structured logger that filters by `LOG_LEVEL`, formats as JSON or pretty text via `LOG_FORMAT`, and redacts sensitive metadata keys. */
export function createLogger(scope?: string, baseBindings: LogMeta = {}): Logger {
    const emit = (level: Exclude<LogLevel, "silent">, message: string, meta?: LogMeta | Error | unknown) => {
        if (LEVEL_RANK[level] < LEVEL_RANK[resolveLevel()]) return

        const timestamp = new Date().toISOString()
        const normalizedMeta = normalizeMeta(meta)
        const merged =
            Object.keys(baseBindings).length > 0 || normalizedMeta
                ? { ...(serializeValue(baseBindings) as LogMeta), ...normalizedMeta }
                : undefined

        const format = resolveFormat()
        const line =
            format === "json"
                ? JSON.stringify({
                    time: timestamp,
                    level,
                    ...(scope ? { scope } : {}),
                    msg: message,
                    ...merged,
                })
                : formatPretty(timestamp, level, scope, message, merged)

        switch (level) {
            case "debug":
                console.debug(line)
                break
            case "info":
                console.info(line)
                break
            case "warn":
                console.warn(line)
                break
            case "error":
                console.error(line)
                break
        }
    }

    return {
        debug: (message, meta) => emit("debug", message, meta),
        info: (message, meta) => emit("info", message, meta),
        warn: (message, meta) => emit("warn", message, meta),
        error: (message, meta) => emit("error", message, meta),
        child: (bindings, childScope) =>
            createLogger(
                childScope ? (scope ? `${scope}:${childScope}` : childScope) : scope,
                { ...baseBindings, ...bindings },
            ),
    }
}

export const logger = createLogger("app")
