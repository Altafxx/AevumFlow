import { execFile } from "child_process"
import { randomUUID } from "crypto"
import { access, mkdir, rename, unlink, writeFile } from "fs/promises"
import path from "path"
import { promisify } from "util"

const execFileAsync = promisify(execFile)

export function storedPlaceholderThumbnailPath() {
    return path.join(process.cwd(), "data", "placeholder", "thumbnail.webp")
}

export async function placeholderThumbnailExists() {
    try {
        await access(storedPlaceholderThumbnailPath())
        return true
    } catch {
        return false
    }
}

function isWebp(bytes: Buffer) {
    return bytes.length > 12
        && bytes.toString("ascii", 0, 4) === "RIFF"
        && bytes.toString("ascii", 8, 12) === "WEBP"
}

function isPng(bytes: Buffer) {
    return bytes.length > 8 && bytes[0] === 0x89 && bytes.toString("ascii", 1, 4) === "PNG"
}

export async function storePlaceholderThumbnail(bytes: Buffer, overwrite: boolean) {
    const target = storedPlaceholderThumbnailPath()
    if (!overwrite && await placeholderThumbnailExists()) return

    const directory = path.dirname(target)
    await mkdir(directory, { recursive: true })
    const tempWebp = path.join(directory, `.${randomUUID()}.webp`)

    if (isWebp(bytes)) {
        await writeFile(tempWebp, bytes)
    } else if (isPng(bytes)) {
        const tempPng = path.join(directory, `.${randomUUID()}.png`)
        await writeFile(tempPng, bytes)
        try {
            await execFileAsync("ffmpeg", ["-y", "-i", tempPng, "-frames:v", "1", tempWebp])
        } finally {
            await unlink(tempPng).catch(() => undefined)
        }
    } else {
        throw new Error("Unsupported thumbnail image")
    }

    if (!overwrite && await placeholderThumbnailExists()) {
        await unlink(tempWebp).catch(() => undefined)
        return
    }

    await rename(tempWebp, target)
}
