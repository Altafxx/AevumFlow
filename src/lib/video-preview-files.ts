import { access } from "fs/promises"
import { join } from "path"

export function videoStorageKey(path: string) {
    const match = path.match(/^\/video\/(.+)\.json\/master\.m3u8$/)
    return match?.[1] ?? null
}

export function previewMediaId(storageKey: string) {
    const id = storageKey.split("/").pop()
    return id || null
}

export function previewVideoFile(storageKey: string) {
    return join(process.cwd(), "data", "vod", storageKey, "preview.mp4")
}

export function previewGifFile(storageKey: string) {
    const id = previewMediaId(storageKey)
    if (!id) return null
    return join(process.cwd(), "data", "previews", `${id}.gif`)
}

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
