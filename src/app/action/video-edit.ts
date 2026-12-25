"use server"
import { ROUTES } from "@/lib/routes"
import { getServerTranslations } from "@/lib/i18n/server"

import { AuditScope, recordVideoAuditLog } from "@/lib/audit-log"
import { db } from "@/lib/db-client"
import { createLogger } from "@/lib/logger"

const log = createLogger("action:video");
import { revalidatePath } from "next/cache";
import { getActor } from "@/lib/access";
import { canManageItem, isContributingOwner, workspaceRoleFor } from "@/lib/workspace";
import { Permission, roleHasPermission } from "@/lib/permission-map";
import { zodError } from "@/lib/schemas/result";
import { ownerVideoSchema } from "@/lib/schemas/video";
import { isPrismaError } from "@/lib/prisma-errors";
import { collectVideoTags } from "@/lib/video-tags";
import { syncVideoTags } from "@/lib/video-tags-db";
import { allowedUserIdsFor, visibilityError, VideoVisibility } from "@/lib/video-visibility";
import { allowedUsersError, failure, revalidateVideoLists } from "@/lib/video-action-helpers";

/** Updates a video's title, description, and `#tags` for users who can manage the item in its workspace, then revalidates video lists and the watch page. */
export async function updateVideoDetails(videoId: number, title: string, description?: string, tags?: string) {
    const { t, locale } = await getServerTranslations()
    const parsed = ownerVideoSchema.safeParse({ title, description, tags })
    if (!parsed.success) return failure(zodError(parsed.error, locale))
    const trimmedTitle = parsed.data.title
    const nextDescription = parsed.data.description

    const actor = await getActor()
    const video = await db.video.findUnique({ where: { id: videoId } })
    if (!video || !(await canManageItem(actor, video, Permission.VIDEO_UPDATE))) {
        return failure(t("server.common.permissionDenied"))
    }

    let updated
    try {
        updated = await db.video.update({
            where: { id: videoId },
            data: {
                title: trimmedTitle,
                description: nextDescription,
            },
        })
    } catch (error) {
        if (isPrismaError(error, "P2025")) return failure(t("server.common.videoNotFound"))
        throw error
    }

    if (tags !== undefined) {
        await syncVideoTags(videoId, collectVideoTags(tags, nextDescription))
    }

    await recordVideoAuditLog(AuditScope.WORKSPACE, "video.update", actor.id, updated)
    log.info("Video updated", { event: "video.updated", userId: actor.id, videoId, workspaceId: video.workspaceId })
    revalidateVideoLists()
    revalidatePath(ROUTES.video(video.publicId))
    return { message: t("server.video.updated"), video: updated }
}

/** Updates a video's visibility scope and Private allowed-user list; restricted to the video's owner while they can still create content in its workspace, then revalidates video pages. */
export async function updateVideoPermissions(videoId: number, visibility: VideoVisibility, allowedUsers?: string[]) {
    const { t } = await getServerTranslations()
    const actor = await getActor()

    if (!actor.id) {
        return failure(t("server.video.authRequired"));
    }

    const video = await db.video.findUnique({
        where: { id: videoId }
    });

    const role = video ? await workspaceRoleFor(actor.id, video.workspaceId) : null
    if (!video || !isContributingOwner(actor, video, role) || !roleHasPermission(actor.role, Permission.VIDEO_UPDATE)) {
        return failure(t("server.common.permissionDenied"));
    }

    const invalid = visibilityError(visibility, video.folderID, t)
    if (invalid) return failure(invalid)
    const userIds = allowedUserIdsFor(visibility, allowedUsers)
    const unknown = await allowedUsersError(userIds, t)
    if (unknown) return failure(unknown)

    let updatedVideo
    try {
        updatedVideo = await db.video.update({
            where: { id: videoId },
            data: {
                visibility,
                allowedUsers: { deleteMany: {}, create: userIds.map((userId) => ({ userId })) },
            },
            include: { allowedUsers: { select: { userId: true } } },
        });
    } catch (error) {
        if (isPrismaError(error, "P2025")) return failure(t("server.common.videoNotFound"))
        if (isPrismaError(error, "P2003")) return failure(t("server.video.unknownAllowedUser"))
        throw error
    }

    if (video.visibility !== visibility || userIds.length > 0) {
        await recordVideoAuditLog(AuditScope.WORKSPACE, "video.visibility_change", actor.id, video, {
            visibility,
            from: video.visibility,
            allowedUsers: userIds.length,
        })
    }
    log.info("Video permissions updated", { event: "video.permissions_updated", userId: actor.id, videoId, visibility })
    revalidateVideoLists()
    revalidatePath(ROUTES.video(video.publicId))
    return { message: t("server.video.permissionsUpdated"), video: updatedVideo };
}
