export const HOME_HOVER_PREVIEWS = ["zoom", "gif", "video"] as const

export type HomeHoverPreview = (typeof HOME_HOVER_PREVIEWS)[number]

export const HOME_HOVER_OPTIONS: { value: HomeHoverPreview; label: string; description: string }[] = [
    {
        value: "zoom",
        label: "Zoom thumbnail",
        description: "The still image scales up and a play icon appears.",
    },
    {
        value: "gif",
        label: "Animated GIF",
        description: "A short animation plays on top of the thumbnail.",
    },
    {
        value: "video",
        label: "Muted video",
        description: "The smallest rendition plays with the sound off.",
    },
]

/** Type guard checking whether a string is a valid home hover-preview mode (`"zoom"`, `"gif"`, or `"video"`). */
export function isHomeHoverPreview(value: string): value is HomeHoverPreview {
    return (HOME_HOVER_PREVIEWS as readonly string[]).includes(value)
}
