"use client"

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { X, Plus, Lock, Globe } from "lucide-react";
import { updateVideoPermissions } from "@/app/action/video";
import { VisibilitySelect } from "@/components/visibility-select";
import { formatVideoVisibility, VIDEO_VISIBILITY_OPTIONS, VideoVisibility } from "@/lib/video-visibility";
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

export default function VideoPermissions({ videoId, visibility, inFolder, allowedUsers = [], isOwner }: VideoPermissionsProps) {
    const [scope, setScope] = useState<VideoVisibility>(visibility);
    const [userList, setUserList] = useState<string[]>(allowedUsers);
    const [newUser, setNewUser] = useState("");
    const [isLoading, setIsLoading] = useState(false);

    if (!isOwner) {
        return (
            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        {visibility === VideoVisibility.PUBLIC ? <Globe className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
                        Video Access
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    <p className="text-sm text-muted-foreground">
                        {formatVideoVisibility(visibility)}: {describe(visibility)} Only the owner can change this.
                    </p>
                </CardContent>
            </Card>
        );
    }

    const addUser = () => {
        if (newUser.trim() && !userList.includes(newUser.trim())) {
            setUserList([...userList, newUser.trim()]);
            setNewUser("");
        }
    };

    const removeUser = (userToRemove: string) => {
        setUserList(userList.filter(user => user !== userToRemove));
    };

    const handleSave = async () => {
        setIsLoading(true);
        try {
            const result = await updateVideoPermissions(
                videoId,
                scope,
                scope === VideoVisibility.PRIVATE ? userList : [],
            );
            if ("error" in result) {
                toast.error(result.error);
            } else {
                toast.success("Video permissions updated successfully");
            }
        } catch {
            toast.error("Failed to update permissions");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    {scope === VideoVisibility.PUBLIC ? <Globe className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
                    Video Permissions
                </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
                <div className="space-y-2">
                    <Label htmlFor="video-visibility">Who can watch</Label>
                    <VisibilitySelect id="video-visibility" value={scope} onChange={setScope} inFolder={inFolder} />
                </div>

                {scope === VideoVisibility.PRIVATE && (
                    <div className="space-y-4">
                        <Label>Also allow these user IDs</Label>
                        <div className="flex gap-2">
                            <Input
                                placeholder="Enter a user ID"
                                value={newUser}
                                onChange={(e) => setNewUser(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && addUser()}
                            />
                            <Button onClick={addUser} size="sm" aria-label="Add user">
                                <Plus className="h-4 w-4" />
                            </Button>
                        </div>

                        {userList.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                                {userList.map((user) => (
                                    <Badge key={user} variant="secondary" className="flex items-center gap-1">
                                        {user}
                                        <X
                                            className="h-3 w-3 cursor-pointer"
                                            onClick={() => removeUser(user)}
                                        />
                                    </Badge>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                <Button onClick={handleSave} disabled={isLoading}>
                    {isLoading ? "Saving..." : "Save Permissions"}
                </Button>
            </CardContent>
        </Card>
    );
}
