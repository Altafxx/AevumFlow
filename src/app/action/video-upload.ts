"use server"
import { DEFAULT_VIDEO_VISIBILITY, VideoVisibility } from "@/lib/video-visibility";
import { storeVideoUpload } from "@/lib/video-upload";

/** Server-action entry to `storeVideoUpload` for small bodies; the `/upload` page posts large files to `/api/upload` instead. */
export async function uploadVideo(
    title: string,
    file: File,
    description?: string,
    folderID?: string,
    visibility: VideoVisibility = DEFAULT_VIDEO_VISIBILITY,
    allowedUsers?: string[],
    tags?: string,
) {
    return storeVideoUpload({ title, file, description, folderID, visibility, allowedUsers, tags })
}
