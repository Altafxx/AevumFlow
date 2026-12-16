export function formatCreatedAt(iso: string) {
    return new Intl.DateTimeFormat("en", {
        dateStyle: "medium",
        timeStyle: "short",
    }).format(new Date(iso))
}

export function displayName(name: string | null | undefined) {
    return name?.trim() ? name : "—"
}
