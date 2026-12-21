import { NextResponse, NextRequest } from 'next/server'
import { getToken } from 'next-auth/jwt'

export async function proxy(request: NextRequest) {
    const token = await getToken({ req: request })
    const { pathname, search } = request.nextUrl
    const isAdminLogin = pathname === '/admin/login' || pathname.startsWith('/admin/login/')
    const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/')
    const isAuthPage = pathname.startsWith('/login') ||
        pathname.startsWith('/register') ||
        pathname.startsWith('/forgot-password') ||
        pathname.startsWith('/reset-password') ||
        isAdminLogin

    if (isAuthPage) {
        if (token) {
            return NextResponse.redirect(new URL(isAdminLogin ? '/admin' : '/home', request.url))
        }
        return null
    }

    if (!token) {
        const from = `${pathname}${search}`
        const loginPath = isAdminRoute
            ? `/admin/login?from=${encodeURIComponent(from)}`
            : `/login?from=${encodeURIComponent(from)}`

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