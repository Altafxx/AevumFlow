import { rm } from "fs/promises"
import { join } from "path"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"

const log = createLogger("folder-release")
import { previewGifFile, videoStorageKey } from "@/lib/video-preview-files"
import { VideoVisibility } from "@/lib/video-visibility"
import { translateEnglish, type Translate } from "@/lib/i18n/translator"

/**
 * Deleting a folder takes its videos out of it and leaves their files where they are. Storage is
 * keyed by workspace and video, so playback paths do not change. Videos uploaded under the older
 * `<workspace>/<folder>/<video>` layout keep that path, which is why folder directories stay.
 * Error messages are worded by `t` (English by default).
 */
export async function deleteFolderAndReleaseVideos(
    folderId: number,
    t: Translate = translateEnglish,
): Promise<{ error: string } | { ok: true; folderPublicId: string; videoPublicIds: string[] }> {
    const folder = await db.folder.findUnique({
        where: { id: folderId },
        include: { Video: { select: { id: true, publicId: true } } },
    })
    if (!folder) return { error: t("server.common.folderNotFound") }

    const videoIds = folder.Video.map((video) => video.id)
    try {
        await db.$transaction(async (tx) => {
            // A folder-wide video has no folder audience left, so it falls back to its uploader.
            await tx.video.updateMany({
                where: { id: { in: videoIds }, visibility: VideoVisibility.FOLDER },
                data: { visibility: VideoVisibility.PRIVATE },
            })
            await tx.video.updateMany({ where: { id: { in: videoIds } }, data: { folderID: null } })
            await tx.folder.delete({ where: { id: folderId } })
        })
    } catch (error) {
        log.error("Could not delete folder", { folderId, err: error })
        return { error: t("server.folder.releaseFailed") }
    }

    return { ok: true as const, folderPublicId: folder.publicId, videoPublicIds: folder.Video.map((video) => video.publicId) }
}

/** Deletes a video's local VOD directory, JSON manifest, and preview GIF from disk; ignores unsafe paths and missing files. */
export async function removeStoredVideo(path: string) {
    const storageKey = videoStorageKey(path)
    if (!storageKey || storageKey.includes("..") || storageKey.startsWith("/")) return

    const warnRemove = (target: string) => (err: unknown) => {
        log.warn("Could not remove stored video artifact", { target, err })
    }
    const vodDir = join(process.cwd(), "data", "vod", storageKey)
    const jsonFile = join(process.cwd(), "data", "json", `${storageKey}.json`)
    await rm(vodDir, { recursive: true, force: true }).catch(warnRemove(vodDir))
    await rm(jsonFile, { force: true }).catch(warnRemove(jsonFile))
    const gif = previewGifFile(storageKey)
    if (gif) await rm(gif, { force: true }).catch(warnRemove(gif))
}
