/** Formats a byte count as MB with one decimal, or as whole KB (at least 1) below 1 MB. */
export function formatSize(bytes: number) {
    return bytes >= 1024 * 1024
        ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
        : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Derives a default video title from a file name: drops the extension, turns underscores/dashes into spaces, and caps it at 50 characters. */
export function titleFromFileName(name: string) {
    return name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 50);
}
