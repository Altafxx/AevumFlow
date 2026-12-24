import { cn } from "@/lib/utils"

type AvatarSize = "sm" | "md" | "lg" | "xl"

const SIZE_CLASSES: Record<AvatarSize, string> = {
    sm: "h-7 w-7 text-xs",
    md: "h-10 w-10 text-sm",
    lg: "h-16 w-16 text-lg",
    xl: "h-24 w-24 text-2xl",
}

/** Derives two-letter uppercase initials from a display name, falling back to the username or "U". */
function initialsFor(name?: string | null, username?: string | null): string {
    const trimmed = name?.trim()
    if (trimmed) {
        const parts = trimmed.split(/\s+/).filter(Boolean)
        if (parts.length >= 2) {
            return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
        }
        return trimmed.slice(0, 2).toUpperCase()
    }
    const handle = username?.trim()
    if (handle) {
        return handle.slice(0, 2).toUpperCase()
    }
    return "U"
}

/** Renders a circular user avatar image, falling back to derived initials when no image is set. */
export function UserAvatar({
    name,
    username,
    image,
    size = "md",
    className,
}: {
    name?: string | null
    username?: string | null
    image?: string | null
    size?: AvatarSize
    className?: string
}) {
    const label = name?.trim() || (username ? `@${username}` : "User")

    return (
        <span
            className={cn(
                "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted font-medium text-muted-foreground select-none",
                SIZE_CLASSES[size],
                className,
            )}
            aria-label={label}
        >
            {image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                    src={image}
                    alt={label}
                    className="h-full w-full object-cover"
                />
            ) : (
                <span>{initialsFor(name, username)}</span>
            )}
        </span>
    )
}
