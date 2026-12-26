import { ROUTES } from "@/lib/routes"
import { NextResponse, NextRequest } from 'next/server'
import { getToken } from 'next-auth/jwt'

/** Redirects authenticated users away from auth pages and unauthenticated users away from protected routes. */
export async function proxy(request: NextRequest) {
    const token = await getToken({ req: request })
    const { pathname, search } = request.nextUrl
    const isAdminLogin = pathname === ROUTES.adminLogin || pathname.startsWith('/admin/login/')
    const isAdminRoute = pathname === ROUTES.admin || pathname.startsWith('/admin/')
    const isAuthPage = pathname.startsWith(ROUTES.login) ||
        pathname.startsWith(ROUTES.register) ||
        pathname.startsWith(ROUTES.forgotPassword) ||
        pathname.startsWith(ROUTES.resetPassword) ||
        isAdminLogin

    if (isAuthPage) {
        if (token) {
            return NextResponse.redirect(new URL(isAdminLogin ? ROUTES.admin : ROUTES.home, request.url))
        }
        return null
    }

    if (!token) {
        const from = `${pathname}${search}`
        const loginPath = isAdminRoute
            ? ROUTES.adminLoginFrom(from)
            : ROUTES.loginFrom(from)

        return NextResponse.redirect(new URL(loginPath, request.url))
    }
}

export const config = {
    matcher: [
        '/home',
        '/upload/:path*',
        '/folders/:path*',
        '/api-keys',
        '/api-keys/:path*',
        '/settings',
        '/settings/:path*',
        '/statistics',
        '/statistics/:path*',
        '/workspace',
        '/workspace/:path*',
        '/login',
        '/register',
        '/forgot-password',
        '/forgot-password/:path*',
        '/reset-password',
        '/reset-password/:path*',
        '/admin',
        '/admin/:path*',
    ]
}