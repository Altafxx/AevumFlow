import { getServerTranslations } from "@/lib/i18n/server"
import { AuditScope, recordAuditLog } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"
import { randomUUID } from "crypto"
import { createWriteStream } from "fs"
import { mkdir, rm, writeFile } from "fs/promises"
import { Readable } from "stream"
import { pipeline } from "stream/promises"
import type { ReadableStream as NodeReadableStream } from "stream/web"
import { isDiskBackedUpload, moveIncomingUpload } from "@/lib/upload-stream"
import path, { join } from "path"
import { initializeMinio } from "@/lib/thumbnail-storage"
import { getActor } from "@/lib/access"
import { canCreateInWorkspace, getWorkspaceContext, isFolderMember } from "@/lib/workspace"
import { enqueueVideoJobs } from "@/lib/video-queue"
import { Permission } from "@/lib/permission-map"
import { zodError } from "@/lib/schemas/result"
import { createUploadFileSchema, uploadDetailsSchema } from "@/lib/schemas/video"
import { getSiteSettings } from "@/lib/site-settings"
import { isPrismaError } from "@/lib/prisma-errors"
import { collectVideoTags } from "@/lib/video-tags"
import { syncVideoTags } from "@/lib/video-tags-db"
import { allowedUserIdsFor, DEFAULT_VIDEO_VISIBILITY, visibilityError, VideoVisibility } from "@/lib/video-visibility"
import { allowedUsersError, failure, revalidateVideoLists } from "@/lib/video-action-helpers"

const log = createLogger("action:video")

export type VideoUploadInput = {
    title: string
    file: unknown
    description?: string
    folderID?: string
    visibility?: VideoVisibility
    allowedUsers?: string[]
    tags?: string
}

/** Returns the signed-in actor's id and current workspace id when they may upload videos there, or null otherwise. */
export async function resolveUploader() {
    const actor = await getActor()
    const context = await getWorkspaceContext(actor)
    if (!context || !actor.id || !canCreateInWorkspace(actor, context.current.role, Permission.VIDEO_CREATE)) return null
    return { actorId: actor.id, workspaceId: context.current.id }
}

/** Validates and stores an uploaded video under `<workspace-uuid>/<video-uuid>` with an initial manifest, creates the DB record, enqueues processing jobs, and cleans up files/rows on failure. */
export async function storeVideoUpload(input: VideoUploadInput) {
    const { t, locale } = await getServerTranslations()
    const { folderID, allowedUsers, tags } = input
    const visibility = input.visibility ?? DEFAULT_VIDEO_VISIBILITY
    const details = uploadDetailsSchema.safeParse({ title: input.title, description: input.description, folder: folderID })
    if (!details.success) return failure(zodError(details.error, locale))
    const { maxUploadSizeMb } = await getSiteSettings()
    const uploaded = createUploadFileSchema(maxUploadSizeMb).safeParse(input.file)
    if (!uploaded.success) return failure(zodError(uploaded.error, locale))
    const file = uploaded.data
    const title = details.data.title
    const description = details.data.description

    const uploader = await resolveUploader()
    if (!uploader) return failure(t("server.video.noUploadPermission"))
    const { actorId: ownerId, workspaceId } = uploader

    const folder = folderID
        ? await db.folder.findFirst({ where: { id: +folderID, workspaceId } })
        : null
    if (folderID && !folder) return failure(t("server.video.folderNotInWorkspace"))
    if (folder && !(await isFolderMember(ownerId, folder.id))) return failure(t("server.video.notFolderMember"))

    const invalid = visibilityError(visibility, folder?.id, t)
    if (invalid) return failure(invalid)
    const userIds = allowedUserIdsFor(visibility, allowedUsers)
    const unknown = await allowedUsersError(userIds, t)
    if (unknown) return failure(unknown)

    await initializeMinio()

    const ext = path.extname(file.name)
    const fileName = randomUUID()

    const storageDir = workspaceId
    const storedFolder = join(process.cwd(), "data/vod", storageDir, fileName)
    const jsonFolderPath = join(process.cwd(), "data/json", storageDir)

    await mkdir(storedFolder, { recursive: true })
    await mkdir(jsonFolderPath, { recursive: true })

    const jsonpath = join(jsonFolderPath, fileName + ".json")
    await writeFile(jsonpath, Buffer.from(JSON.stringify({ sequences: [{ clips: [] }] })))

    let video
    try {
        video = await db.video.create({
            data: {
                title,
                filename: file.name,
                path: `/video/${storageDir ? storageDir + '/' : ''}${fileName}.json/master.m3u8`,
                thumbnail: null,
                workspaceId,
                folderID: folder?.id,
                description: description || undefined,
                ownerId,
                visibility,
                allowedUsers: { create: userIds.map((userId) => ({ userId })) },
            },
            include: { allowedUsers: { select: { userId: true } } },
        })
        await recordAuditLog({
            scope: AuditScope.WORKSPACE,
            action: "video.upload",
            actorId: ownerId,
            workspaceId,
            targetType: "video",
            targetId: video.id,
            targetLabel: title,
            metadata: { visibility },
        })
    } catch (error) {
        await rm(storedFolder, { recursive: true, force: true }).catch(() => undefined)
        await rm(jsonpath, { force: true }).catch(() => undefined)
        if (isPrismaError(error, "P2003")) return failure(t("server.video.unknownAllowedUser"))
        throw error
    }

    try {
        const target = join(storedFolder, `upload${ext}`)
        if (isDiskBackedUpload(file)) {
            // Streamed uploads already sit on disk in the same volume, so moving them avoids a second full copy.
            await moveIncomingUpload(file.diskPath, target)
        } else {
            const sourceStream = Readable.fromWeb(file.stream() as unknown as NodeReadableStream)
            await pipeline(sourceStream, createWriteStream(target))
        }
    } catch (error) {
        await db.video.delete({ where: { id: video.id } }).catch(() => undefined)
        await rm(storedFolder, { recursive: true, force: true }).catch(() => undefined)
        await rm(jsonpath, { force: true }).catch(() => undefined)
        log.error("Could not store the upload", { err: error })
        return failure(t("server.video.storeFailed"))
    }

    const tagNames = collectVideoTags(tags, description)
    if (tagNames.length > 0) {
        await syncVideoTags(video.id, tagNames)
    }

    await enqueueVideoJobs(video.id)

    log.info("Video uploaded and queued", {
        event: "video.uploaded",
        userId: ownerId,
        workspaceId: video.workspaceId,
        videoId: video.id,
        visibility: video.visibility,
        folderId: video.folderID,
    })
    revalidateVideoLists()

    return {
        message: t("server.video.uploaded"),
        video,
    }
}
