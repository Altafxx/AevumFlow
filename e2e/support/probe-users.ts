import { execFileSync } from "node:child_process"
import { randomBytes } from "node:crypto"

export type ProbeRole = "ADMIN" | "USER" | "VIEWER"

export type ProbeUser = {
    id: string
    workspaceId: string
    name: string
    username: string
    email: string
    password: string
    role: ProbeRole
}

// Runs inside the app container so the write lands in the live SQLite file the app reads.
const CREATE_SCRIPT = `
const Database = require("better-sqlite3")
const bcrypt = require("bcrypt")
const { randomUUID } = require("crypto")
const input = JSON.parse(process.env.PROBE_INPUT)
const db = new Database(process.env.DATABASE_URL.replace(/^file:/, ""))
db.pragma("foreign_keys = ON")
const now = Date.now()
const id = "probe" + randomUUID().replace(/-/g, "")
const workspaceId = randomUUID()
const hash = bcrypt.hashSync(process.env.PROBE_PASSWORD, 10)
db.transaction(() => {
    db.prepare('INSERT INTO "User" (id, name, username, email, hashedPassword, emailVerified, role) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, input.name, input.username, input.email, hash, now, input.role)
    db.prepare('INSERT INTO "Workspace" (id, name, ownerId, createdAt) VALUES (?, ?, ?, ?)')
        .run(workspaceId, input.name + "'s workspace", id, now)
    db.prepare('INSERT INTO "WorkspaceMember" (workspaceId, userId, role, createdAt) VALUES (?, ?, ?, ?)')
        .run(workspaceId, id, "OWNER", now)
})()
process.stdout.write(JSON.stringify({ id, workspaceId }))
`

const DELETE_SCRIPT = `
const Database = require("better-sqlite3")
const ids = JSON.parse(process.env.PROBE_IDS)
const db = new Database(process.env.DATABASE_URL.replace(/^file:/, ""))
db.pragma("foreign_keys = ON")
const owned = 'SELECT id FROM "Workspace" WHERE ownerId = ?'
const workspaceIds = ids.flatMap((id) => db.prepare(owned).all(id).map((row) => row.id))
db.transaction(() => {
    // Folder, Video and VideoVersion rows block their parents (RESTRICT), so remove them first.
    for (const id of ids) {
        db.prepare('DELETE FROM "VideoVersion" WHERE videoId IN (SELECT id FROM "Video" WHERE workspaceId IN (' + owned + '))').run(id)
        db.prepare('DELETE FROM "Video" WHERE workspaceId IN (' + owned + ')').run(id)
        db.prepare('DELETE FROM "Folder" WHERE workspaceId IN (' + owned + ')').run(id)
        db.prepare('DELETE FROM "Workspace" WHERE ownerId = ?').run(id)
        const user = db.prepare('SELECT username, email FROM "User" WHERE id = ?').get(id) || {}
        db.prepare('DELETE FROM "LoginThrottle" WHERE key IN (?, ?, ?)').run("user:" + id, "name:" + user.username, "name:" + user.email)
        db.prepare('DELETE FROM "User" WHERE id = ?').run(id)
    }
})()
// Docker Desktop shows every host connection to nginx as one address, so test failures would pile onto a shared IP counter.
db.prepare('DELETE FROM "LoginThrottle" WHERE key LIKE ?').run("ip:%")
const fs = require("fs")
for (const workspaceId of workspaceIds) {
    if (!/^[0-9a-f-]{36}$/.test(workspaceId)) continue
    for (const root of ["/app/data/vod", "/app/data/json", "/app/data/previews"]) {
        fs.rmSync(root + "/" + workspaceId, { recursive: true, force: true })
    }
}
const superAdmins = db.prepare('SELECT COUNT(*) AS n FROM "User" WHERE role = ?').get("SUPER_ADMIN").n
process.stdout.write(JSON.stringify({ superAdmins }))
`

export function runInApp(script: string, env: Record<string, string>) {
    const flags = Object.keys(env).flatMap((name) => ["-e", name])
    const childEnv: NodeJS.ProcessEnv = { ...process.env, ...env }
    delete childEnv.DATABASE_URL
    return execFileSync(
        "docker",
        ["compose", "-f", "docker-compose.yml", "-f", "docker-compose.dev.yml", "exec", "-T", ...flags, "app", "node", "-"],
        { input: script, env: childEnv, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] },
    )
}

/** Creates a verified throwaway account with its own personal workspace inside the app container. */
export function createProbeUser(role: ProbeRole = "USER", label = "probe"): ProbeUser {
    const suffix = randomBytes(4).toString("hex")
    const username = `e2e-${label}-${suffix}`.toLowerCase()
    const input = { name: `E2E ${label} ${suffix}`, username, email: `${username}@example.test`, role }
    const password = `E2e-${randomBytes(12).toString("base64url")}`
    const out = runInApp(CREATE_SCRIPT, { PROBE_INPUT: JSON.stringify(input), PROBE_PASSWORD: password })
    const { id, workspaceId } = JSON.parse(out) as { id: string; workspaceId: string }
    return { id, workspaceId, password, ...input }
}

/** Deletes probe accounts, their workspaces with any videos and local video files, and checks the site still has exactly one super admin. */
export function deleteProbeUsers(ids: string[]) {
    if (ids.length === 0) return
    const out = runInApp(DELETE_SCRIPT, { PROBE_IDS: JSON.stringify(ids) })
    const { superAdmins } = JSON.parse(out) as { superAdmins: number }
    if (superAdmins !== 1) throw new Error(`Expected exactly 1 super admin after probe cleanup, found ${superAdmins}`)
}
