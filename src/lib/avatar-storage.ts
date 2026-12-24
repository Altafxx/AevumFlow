import { mkdir, readdir, readFile, unlink, writeFile } from "fs/promises"
import path from "path"

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024 // 5 MB

export type AvatarFormat = {
    ext: "jpg" | "png" | "webp" | "gif"
    mime: "image/jpeg" | "image/png" | "image/webp" | "image/gif"
}

const MIME_BY_EXT: Record<string, AvatarFormat["mime"]> = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
}

/** Sniffs the image format (JPEG, PNG, GIF, or WebP) from magic bytes, returning null for unsupported or truncated data. */
export function detectAvatarFormat(bytes: Uint8Array): AvatarFormat | null {
    if (bytes.length < 12) return null
    // JPEG: FF D8 FF
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
        return { ext: "jpg", mime: "image/jpeg" }
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
        bytes[0] === 0x89 &&
        bytes[1] === 0x50 &&
        bytes[2] === 0x4e &&
        bytes[3] === 0x47 &&
        bytes[4] === 0x0d &&
        bytes[5] === 0x0a &&
        bytes[6] === 0x1a &&
        bytes[7] === 0x0a
    ) {
        return { ext: "png", mime: "image/png" }
    }
    // GIF: GIF87a or GIF89a
    if (
        bytes[0] === 0x47 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x38 &&
        (bytes[4] === 0x37 || bytes[4] === 0x39) &&
        bytes[5] === 0x61
    ) {
        return { ext: "gif", mime: "image/gif" }
    }
    // WebP: RIFF....WEBP
    if (
        bytes[0] === 0x52 &&
        bytes[1] === 0x49 &&
        bytes[2] === 0x46 &&
        bytes[3] === 0x46 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
    ) {
        return { ext: "webp", mime: "image/webp" }
    }
    return null
}

function safeUserId(userId: string): string | null {
    const trimmed = userId.trim()
    if (!trimmed || !/^[a-zA-Z0-9_-]+$/.test(trimmed)) return null
    return trimmed
}

/** Returns the directory where user avatar files are stored, honoring `AVATAR_STORAGE_DIR` when set. */
export function avatarDir(): string {
    const base = process.env.AVATAR_STORAGE_DIR?.trim()
    if (base) return path.resolve(base)
    return path.join(process.cwd(), "data", "previews", "avatars")
}

/** Removes all stored avatar files for a user across any file extension; ignores missing directories or invalid IDs. */
export async function deleteAvatarFiles(userId: string): Promise<void> {
    const safe = safeUserId(userId)
    if (!safe) return
    const dir = avatarDir()
    let entries: string[]
    try {
        entries = await readdir(dir)
    } catch {
        return
    }
    const prefix = `${safe}.`
    await Promise.all(
        entries
            .filter((entry) => entry.startsWith(prefix))
            .map((entry) => unlink(path.join(dir, entry)).catch(() => undefined))
    )
}

/** Validates size and image magic bytes, deletes any prior avatar for the user, and writes the new file to `avatarDir()`. */
export async function saveAvatarFile(userId: string, bytes: Uint8Array): Promise<AvatarFormat> {
    const safe = safeUserId(userId)
    if (!safe) {
        throw new Error("Invalid user id")
    }
    if (bytes.byteLength === 0) {
        throw new Error("Image file is empty")
    }
    if (bytes.byteLength > MAX_AVATAR_BYTES) {
        throw new Error("Profile picture must be 5 MB or smaller")
    }
    const format = detectAvatarFormat(bytes)
    if (!format) {
        throw new Error("Unsupported image format. Use JPEG, PNG, WebP, or GIF.")
    }
    const dir = avatarDir()
    await mkdir(dir, { recursive: true })
    await deleteAvatarFiles(safe)
    const filePath = path.join(dir, `${safe}.${format.ext}`)
    await writeFile(filePath, bytes)
    return format
}

/** Reads a user's stored avatar bytes and MIME type from `avatarDir()`, or returns null if none exists or the ID is invalid. */
export async function readAvatarFile(userId: string): Promise<{ bytes: Buffer; mime: AvatarFormat["mime"] } | null> {
    const safe = safeUserId(userId)
    if (!safe) return null
    const dir = avatarDir()
    let entries: string[]
    try {
        entries = await readdir(dir)
    } catch {
        return null
    }
    const prefix = `${safe}.`
    const match = entries.find((entry) => entry.startsWith(prefix))
    if (!match) return null
    const ext = path.extname(match).toLowerCase()
    const mime = MIME_BY_EXT[ext]
    if (!mime) return null
    try {
        const bytes = await readFile(path.join(dir, match))
        return { bytes, mime }
    } catch {
        return null
    }
}
