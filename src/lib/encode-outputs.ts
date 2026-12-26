import { access, readdir, rm } from "fs/promises"
import { basename, dirname, join } from "path"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"
import type { VideoJob } from "@/workers/resolution-worker"

const log = createLogger("encode-outputs")

/** Deletes a video's encoded renditions, preview, JSON manifest, and `VideoVersion` rows, keeping the `upload.*` source file and the video row. */
export async function removeEncodeOutputs(source: VideoJob) {
    if (`${source.storageDir}/${source.fileName}`.split("/").includes("..")) return
    const directory = dirname(source.videopath)
    const keep = basename(source.videopath)
    try {
        const entries = await readdir(directory).catch(() => [] as string[])
        await Promise.all(
            entries
                .filter((name) => name !== keep && !name.startsWith("upload."))
                .map((name) => rm(join(directory, name), { recursive: true, force: true })),
        )
        await rm(join(process.cwd(), "data", "json", source.storageDir, `${source.fileName}.json`), { force: true })
    } catch (error) {
        log.error("Could not remove encode outputs", { videoId: source.videoId, err: error })
    }
    await db.videoVersion.deleteMany({ where: { videoId: source.videoId } })
}

/** Whether the uploaded source file for a video is still on disk, so its processing can be retried. */
export async function uploadSourceExists(source: VideoJob | null) {
    if (!source) return false
    try {
        await access(source.videopath)
        return true
    } catch {
        return false
    }
}
