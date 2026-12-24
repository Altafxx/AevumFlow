"use client"

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { updateVideoPermissions } from "@/app/action/video";
import { formatVideoVisibility, VIDEO_VISIBILITY_OPTIONS, VideoVisibility } from "@/lib/video-visibility";
import { AllowedUserIdsField, VISIBILITY_ICONS, VisibilityChoice } from "@/components/visibility-choice";
import { toast } from "sonner";

interface VideoPermissionsProps {
    videoId: number;
    visibility: VideoVisibility;
    inFolder: boolean;
    allowedUsers?: string[];
    isOwner: boolean;
}

function describe(visibility: VideoVisibility) {
    return VIDEO_VISIBILITY_OPTIONS.find((option) => option.value === visibility)?.description ?? ""
}

/** Renders a video's visibility controls on the watch page, allowing the uploader to update scope and Private allowed user IDs via `updateVideoPermissions`. */
export default function VideoPermissions({ videoId, visibility, inFolder, allowedUsers = [], isOwner }: VideoPermissionsProps) {
    const [saved, setSaved] = useState<{ scope: VideoVisibility; users: string[] }>({ scope: visibility, users: allowedUsers });
    const [scope, setScope] = useState<VideoVisibility>(visibility);
    const [userList, setUserList] = useState<string[]>(allowedUsers);
    const [isLoading, setIsLoading] = useState(false);

    if (!isOwner) {
        const Icon = VISIBILITY_ICONS[visibility]
        return (
            <div className="flex items-start gap-3">
                <Icon size={16} aria-hidden className="mt-0.5 shrink-0 text-muted-foreground" />
                <div>
                    <p className="text-sm font-medium">{formatVideoVisibility(visibility)}</p>
                    <p className="text-sm text-muted-foreground">{describe(visibility)} Only the uploader can change this.</p>
                </div>
            </div>
        );
    }

    const nextUsers = scope === VideoVisibility.PRIVATE ? userList : []
    const dirty = scope !== saved.scope || nextUsers.join("\n") !== (saved.scope === VideoVisibility.PRIVATE ? saved.users : []).join("\n")

    const handleSave = async () => {
        setIsLoading(true);
        try {
            const result = await updateVideoPermissions(videoId, scope, nextUsers);
            if ("error" in result) {
                toast.error(result.error);
            } else {
                setSaved({ scope, users: nextUsers })
                toast.success(`Now visible to: ${formatVideoVisibility(scope)}`);
            }
        } catch {
            toast.error("Could not update who can watch");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="space-y-4">
            <VisibilityChoice
                name={`video-scope-${videoId}`}
                value={scope}
                onChange={setScope}
                inFolder={inFolder}
                disabled={isLoading}
            />

            {scope === VideoVisibility.PRIVATE && (
                <AllowedUserIdsField id={`allow-user-${videoId}`} value={userList} onChange={setUserList} />
            )}

            {dirty ? (
                <Button type="button" size="sm" onClick={() => void handleSave()} disabled={isLoading}>
                    {isLoading ? "Saving…" : "Save changes"}
                </Button>
            ) : null}
        </div>
    );
}
