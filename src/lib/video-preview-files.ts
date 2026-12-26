import { access } from "fs/promises"
import { join } from "path"

/** Extracts the `<workspace-uuid>/<video-uuid>` storage key from a stored manifest path, or null if malformed. */
export function videoStorageKey(path: string) {
    const match = path.match(/^\/video\/(.+)\.json\/master\.m3u8$/)
    return match?.[1] ?? null
}

/** Returns the video UUID segment at the end of a storage key, or null if empty. */
export function previewMediaId(storageKey: string) {
    const id = storageKey.split("/").pop()
    return id || null
}

/** Resolves the on-disk path to a video's muted `preview.mp4` file under `data/vod/`. */
export function previewVideoFile(storageKey: string) {
    return join(process.cwd(), "data", "vod", storageKey, "preview.mp4")
}

/** Resolves the on-disk path to a video's animated GIF preview under `data/previews/`, or null if the key has no ID. */
export function previewGifFile(storageKey: string) {
    const id = previewMediaId(storageKey)
    if (!id) return null
    return join(process.cwd(), "data", "previews", `${id}.gif`)
}

/** Checks whether the animated GIF and muted video hover previews exist on disk for a video's manifest path. */
export async function hoverMediaAvailable(path: string) {
    const storageKey = videoStorageKey(path)
    const gifFile = storageKey ? previewGifFile(storageKey) : null
    if (!storageKey || !gifFile) return { gif: false, video: false }

    const [gif, video] = await Promise.all([
        access(gifFile).then(() => true).catch(() => false),
        access(previewVideoFile(storageKey)).then(() => true).catch(() => false),
    ])

    return { gif, video }
}
