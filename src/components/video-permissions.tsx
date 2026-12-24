"use client"

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { updateVideoPermissions } from "@/app/action/video-edit";
import { VideoVisibility } from "@/lib/video-visibility";
import { AllowedUserIdsField, VISIBILITY_ICONS, VisibilityChoice } from "@/components/visibility-choice";
import { useI18n } from "@/components/i18n-provider";
import { toast } from "sonner";

interface VideoPermissionsProps {
    videoId: number;
    visibility: VideoVisibility;
    inFolder: boolean;
    allowedUsers?: string[];
    isOwner: boolean;
}

/** Renders a video's visibility controls on the watch page, allowing the uploader to update scope and Private allowed user IDs via `updateVideoPermissions`. */
export default function VideoPermissions({ videoId, visibility, inFolder, allowedUsers = [], isOwner }: VideoPermissionsProps) {
    const { t } = useI18n();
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
                    <p className="text-sm font-medium">{t(`visibility.${visibility}.label`)}</p>
                    <p className="text-sm text-muted-foreground">{t(`visibility.${visibility}.description`)} {t("media.permissions.ownerOnly")}</p>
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
                toast.success(t("media.permissions.saved", { scope: t(`visibility.${scope}.label`) }));
            }
        } catch {
            toast.error(t("media.permissions.failed"));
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
                    {isLoading ? t("common.saving") : t("media.saveChanges")}
                </Button>
            ) : null}
        </div>
    );
}
