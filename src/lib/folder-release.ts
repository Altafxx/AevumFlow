import { mkdir, readFile, rename, rm, stat, writeFile } from "fs/promises"
import { dirname, join } from "path"
import { db } from "@/lib/db-client"
import { previewGifFile, videoStorageKey } from "@/lib/video-preview-files"

type Undo = () => Promise<void>

async function exists(path: string) {
    try {
        await stat(path)
        return true
    } catch {
        return false
    }
}

async function relocate(from: string, to: string, undos: Undo[]) {
    if (!(await exists(from))) return "missing" as const
    if (await exists(to)) return "taken" as const
    await mkdir(dirname(to), { recursive: true })
    await rename(from, to)
    undos.push(async () => {
        await mkdir(dirname(from), { recursive: true }).catch(() => undefined)
        await rename(to, from).catch(() => undefined)
    })
    return "moved" as const
}

async function undoAll(undos: Undo[]) {
    for (const undo of [...undos].reverse()) {
        await undo()
    }
}

async function moveVideoToWorkspaceRoot(path: string, slug: string, workspaceId: string, undos: Undo[]): Promise<{ error: string } | { path: string }> {
    const storageKey = videoStorageKey(path)
    if (!storageKey || storageKey.includes("..") || storageKey.startsWith("/")) {
        return { error: "A video in this folder has a path that cannot be moved" }
    }

    const mediaId = storageKey.split("/").pop()
    if (!mediaId || mediaId.includes("..")) {
        return { error: "A video in this folder has a path that cannot be moved" }
    }

    const nextKey = `${workspaceId}/${mediaId}`
    const nextPath = `/video/${nextKey}.json/master.m3u8`
    if (!storageKey.startsWith(`${slug}/`)) return { path: nextPath }

    const vod = await relocate(
        join(process.cwd(), "data", "vod", storageKey),
        join(process.cwd(), "data", "vod", nextKey),
        undos,
    )
    if (vod === "taken") {
        return { error: "A video file with the same name already exists outside the folder" }
    }

    const jsonFrom = join(process.cwd(), "data", "json", `${storageKey}.json`)
    const jsonTo = join(process.cwd(), "data", "json", `${nextKey}.json`)
    const json = await relocate(jsonFrom, jsonTo, undos)
    if (json === "taken") {
        return { error: "A video manifest with the same name already exists outside the folder" }
    }

    if (json === "moved") {
        const original = await readFile(jsonTo, "utf8")
        const rewritten = original.split(`/${slug}/`).join(`/${workspaceId}/`)
        if (rewritten !== original) {
            await writeFile(jsonTo, rewritten)
            undos.push(async () => {
                await writeFile(jsonTo, original).catch(() => undefined)
            })
        }
    }

    return { path: nextPath }
}

function isSafeRelativePath(value: string) {
    const segments = value.split("/")
    return segments.length > 0 && segments.every((segment) => segment.length > 0 && segment !== "." && segment !== "..")
}

export async function deleteFolderAndReleaseVideos(folderId: number): Promise<{ error: string } | { ok: true; videoIds: number[] }> {
    const folder = await db.folder.findUnique({
        where: { id: folderId },
        include: { Video: { select: { id: true, path: true, isProcessing: true } } },
    })
    if (!folder) return { error: "Folder not found" as const }
    if (folder.Video.some((video) => video.isProcessing)) {
        return { error: "Wait for videos in this folder to finish processing before deleting it" as const }
    }

    const slug = folder.path.replace(/^\//, "")
    if (!isSafeRelativePath(slug)) {
        return { error: "This folder cannot be deleted safely" as const }
    }

    const undos: Undo[] = []
    const updates: { id: number; path: string }[] = []

    try {
        for (const video of folder.Video) {
            const moved = await moveVideoToWorkspaceRoot(video.path, slug, folder.workspaceId, undos)
            if ("error" in moved) {
                await undoAll(undos)
                return { error: moved.error }
            }
            updates.push({ id: video.id, path: moved.path })
        }

        await db.$transaction(async (tx) => {
            for (const update of updates) {
                await tx.video.update({
                    where: { id: update.id },
                    data: { folderID: null, path: update.path },
                })
            }
            // A folder-wide video has no folder audience left, so it falls back to its uploader.
            await tx.video.updateMany({
                where: { id: { in: updates.map((update) => update.id) }, visibility: "FOLDER" },
                data: { visibility: "PRIVATE" },
            })
            await tx.folder.delete({ where: { id: folderId } })
        })
    } catch (error) {
        await undoAll(undos)
        console.error("Could not delete folder", error)
        return { error: "Could not delete the folder" as const }
    }

    await rm(join(process.cwd(), "data", "vod", slug), { recursive: true, force: true }).catch(() => undefined)
    await rm(join(process.cwd(), "data", "json", slug), { recursive: true, force: true }).catch(() => undefined)
    return { ok: true as const, videoIds: updates.map((update) => update.id) }
}

export async function removeStoredVideo(path: string) {
    const storageKey = videoStorageKey(path)
    if (!storageKey || storageKey.includes("..") || storageKey.startsWith("/")) return

    await rm(join(process.cwd(), "data", "vod", storageKey), { recursive: true, force: true }).catch(() => undefined)
    await rm(join(process.cwd(), "data", "json", `${storageKey}.json`), { force: true }).catch(() => undefined)
    const gif = previewGifFile(storageKey)
    if (gif) await rm(gif, { force: true }).catch(() => undefined)
}
