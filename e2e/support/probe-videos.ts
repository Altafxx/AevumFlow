import { runInApp, type ProbeUser } from "./probe-users"

// Runs inside the app container. Titles are `<prefix>-00` … `<prefix>-NN` and `createdAt` rises with the index, so the
// highest index is the newest video.
const CREATE_VIDEOS_SCRIPT = `
const Database = require("better-sqlite3")
const { randomUUID } = require("crypto")
const input = JSON.parse(process.env.PROBE_INPUT)
const db = new Database(process.env.DATABASE_URL.replace(/^file:/, ""))
db.pragma("foreign_keys = ON")
const base = Date.now()
const insert = db.prepare('INSERT INTO "Video" (publicId, title, filename, path, isProcessing, isReady, visibility, ownerId, workspaceId, viewCount, createdAt) VALUES (?, ?, ?, ?, 0, 1, ?, ?, ?, 0, ?)')
db.transaction(() => {
    for (let index = 0; index < input.count; index++) {
        const publicId = randomUUID()
        const title = input.prefix + "-" + String(index).padStart(2, "0")
        insert.run(publicId, title, title + ".mp4", "/video/" + input.workspaceId + "/" + publicId + ".json/master.m3u8", input.visibility, input.ownerId, input.workspaceId, base + index)
    }
})()
process.stdout.write(JSON.stringify({ created: input.count }))
`

/** Inserts `count` ready videos owned by the probe user, for pagination checks; deleting the probe user removes them. */
export function createProbeVideos(owner: ProbeUser, options: { prefix: string; count: number; visibility: "PUBLIC" | "WORKSPACE" }) {
    runInApp(CREATE_VIDEOS_SCRIPT, {
        PROBE_INPUT: JSON.stringify({ ...options, ownerId: owner.id, workspaceId: owner.workspaceId }),
    })
}
