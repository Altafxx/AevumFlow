import { readAvatarFile } from "@/lib/avatar-storage"
import { NextRequest, NextResponse } from "next/server"

export const dynamic = "force-dynamic"

/** Serves a user's stored avatar image with long-lived immutable caching when versioned via `?v=`. */
export async function GET(request: NextRequest, context: { params: Promise<{ userId: string }> }) {
    const { userId } = await context.params
    const avatar = await readAvatarFile(userId)
    if (!avatar) {
        return new NextResponse(null, { status: 404 })
    }

    const versioned = request.nextUrl.searchParams.has("v")
    return new NextResponse(new Uint8Array(avatar.bytes), {
        headers: {
            "Content-Type": avatar.mime,
            "Cache-Control": versioned ? "public, max-age=31536000, immutable" : "public, max-age=60",
        },
    })
}
