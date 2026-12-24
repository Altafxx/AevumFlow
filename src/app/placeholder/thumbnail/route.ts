import { readFile } from "fs/promises"
import { storedPlaceholderThumbnailPath } from "@/lib/placeholder-thumbnail"
import { NextResponse } from "next/server"

export const dynamic = "force-dynamic"

/** Serves the custom WebP placeholder thumbnail if one has been uploaded, or 404 otherwise. */
export async function GET() {
    try {
        const bytes = await readFile(storedPlaceholderThumbnailPath())
        return new NextResponse(bytes, {
            headers: {
                "Content-Type": "image/webp",
                "Cache-Control": "public, max-age=86400",
            },
        })
    } catch {
        return new NextResponse(null, {
            status: 404,
            headers: { "Cache-Control": "no-store" },
        })
    }
}
