"use client"

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { X, Plus, Lock, Globe } from "lucide-react";
import { updateVideoPermissions } from "@/app/action/video";
import { toast } from "sonner";

interface VideoPermissionsProps {
    videoId: number;
    isPublic: boolean;
    allowedUsers?: string[];
    isOwner: boolean;
}

export default function VideoPermissions({ videoId, isPublic, allowedUsers = [], isOwner }: VideoPermissionsProps) {
    const [isVideoPublic, setIsVideoPublic] = useState(isPublic);
    const [userList, setUserList] = useState<string[]>(allowedUsers);
    const [newUser, setNewUser] = useState("");
    const [isLoading, setIsLoading] = useState(false);

    if (!isOwner) {
        return (
            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        {isPublic ? <Globe className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
                        Video Access
                    </CardTitle>
                </CardHeader>
                <CardContent>
                    <p className="text-sm text-muted-foreground">
                        This video is {isPublic ? "public" : "private"}. Only the owner can modify permissions.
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
            const result = await updateVideoPermissions(videoId, isVideoPublic, userList);
            if (result instanceof Error) {
                toast.error(result.message);
            } else {
                toast.success("Video permissions updated successfully");
            }
        } catch (error) {
            toast.error("Failed to update permissions");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle className="flex items-center gap-2">
                    {isVideoPublic ? <Globe className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
                    Video Permissions
                </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
                <div className="flex items-center space-x-2">
                    <Switch
                        id="public-video"
                        checked={isVideoPublic}
                        onCheckedChange={setIsVideoPublic}
                    />
                    <Label htmlFor="public-video">
                        Make this video public
                    </Label>
                </div>

                {!isVideoPublic && (
                    <div className="space-y-4">
                        <Label>Allowed Users (User IDs or emails)</Label>
                        <div className="flex gap-2">
                            <Input
                                placeholder="Enter user ID or email"
                                value={newUser}
                                onChange={(e) => setNewUser(e.target.value)}
                                onKeyPress={(e) => e.key === 'Enter' && addUser()}
                            />
                            <Button onClick={addUser} size="sm">
                                <Plus className="h-4 w-4" />
                            </Button>
                        </div>
                        
                        {userList.length > 0 && (
                            <div className="space-y-2">
                                <Label>Allowed Users:</Label>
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
