import NextAuth from "next-auth"
import { NextRequest, NextResponse } from "next/server"
import { authOptions } from "@/lib/auth-options"
import { ROUTES } from "@/lib/routes"

const handler = NextAuth(authOptions)

type RouteContext = {
    params: Promise<{ nextauth: string[] }>
}

/** Handles NextAuth GET requests, redirecting `/api/auth/signout` to the custom sign-out page. */
export async function GET(req: NextRequest, context: RouteContext) {
    const { nextauth } = await context.params
    if (nextauth.length === 1 && nextauth[0] === "signout") {
        return new NextResponse(null, {
            status: 307,
            headers: { Location: ROUTES.signOut },
        })
    }
    return handler(req, context)
}

export { handler as POST }
