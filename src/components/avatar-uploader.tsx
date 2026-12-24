"use client"

import { removeAccountAvatar, uploadAccountAvatar } from "@/app/action/account"
import { Button } from "@/components/ui/button"
import { UserAvatar } from "@/components/user-avatar"
import { Camera, Loader2, Trash2 } from "lucide-react"
import { useSession } from "next-auth/react"
import { useRouter } from "next/navigation"
import { useRef, useState } from "react"
import { toast } from "sonner"

/** Renders an avatar preview with upload and removal controls backed by `uploadAccountAvatar` and `removeAccountAvatar`. */
export function AvatarUploader({
    name,
    username,
    initialImage,
    size = "lg",
    compact = false,
    className,
}: {
    name?: string | null
    username?: string | null
    initialImage: string | null
    size?: "lg" | "xl"
    compact?: boolean
    className?: string
}) {
    const { update } = useSession()
    const router = useRouter()
    const inputRef = useRef<HTMLInputElement>(null)
    const [image, setImage] = useState<string | null>(initialImage)
    const [busy, setBusy] = useState(false)

    async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
        const file = event.target.files?.[0]
        event.target.value = ""
        if (!file) return

        const formData = new FormData()
        formData.append("file", file)

        try {
            setBusy(true)
            const result = await uploadAccountAvatar(formData)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setImage(result.image)
            await update()
            router.refresh()
            toast.success("Profile picture updated")
        } catch {
            toast.error("Could not upload profile picture")
        } finally {
            setBusy(false)
        }
    }

    async function handleRemove() {
        try {
            setBusy(true)
            const result = await removeAccountAvatar()
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setImage(null)
            await update()
            router.refresh()
            toast.success("Profile picture removed")
        } catch {
            toast.error("Could not remove profile picture")
        } finally {
            setBusy(false)
        }
    }

    const fileInput = (
        <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(event) => void handleFileChange(event)}
            disabled={busy}
        />
    )

    if (compact) {
        return (
            <div className="relative inline-flex shrink-0">
                <UserAvatar name={name} username={username} image={image} size={size} className={className} />
                {fileInput}
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => inputRef.current?.click()}
                    title={image ? "Change photo" : "Upload photo"}
                    className="absolute -bottom-0.5 -right-0.5 inline-flex h-9 w-9 items-center justify-center rounded-full border-4 border-background bg-foreground text-background transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Camera className="h-4 w-4" aria-hidden />}
                    <span className="sr-only">{image ? "Change photo" : "Upload photo"}</span>
                </button>
            </div>
        )
    }

    return (
        <div className="flex flex-wrap items-center gap-4">
            <UserAvatar name={name} username={username} image={image} size={size} className={className} />
            <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                    {fileInput}
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => inputRef.current?.click()}
                    >
                        <Camera className="mr-2 h-4 w-4" />
                        {busy ? "Saving…" : image ? "Change photo" : "Upload photo"}
                    </Button>
                    {image ? (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => void handleRemove()}
                        >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Remove
                        </Button>
                    ) : null}
                </div>
                <p className="text-xs text-muted-foreground">
                    JPEG, PNG, WebP, or GIF up to 5 MB.
                </p>
            </div>
        </div>
    )
}
