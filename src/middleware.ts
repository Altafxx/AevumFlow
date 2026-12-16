import { NextResponse, NextRequest } from 'next/server'
import { getToken } from 'next-auth/jwt'

function isStaffRole(role: unknown) {
    return role === 'SUPER_ADMIN' || role === 'ADMIN'
}

export async function middleware(request: NextRequest) {
    const token = await getToken({ req: request })
    const { pathname, search } = request.nextUrl
    const isAdminLogin = pathname === '/admin/login' || pathname.startsWith('/admin/login/')
    const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/')
    const isAuthPage = pathname.startsWith('/login') ||
        pathname.startsWith('/register') ||
        isAdminLogin

    if (isAuthPage) {
        if (token) {
            if (isAdminLogin && !isStaffRole(token.role)) {
                return NextResponse.redirect(new URL('/', request.url))
            }
            return NextResponse.redirect(new URL(isAdminLogin ? '/admin' : '/', request.url))
        }
        return null
    }

    if (isAdminRoute && token && token.role && !isStaffRole(token.role)) {
        return NextResponse.redirect(new URL('/', request.url))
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
        '/upload/:path*',
        '/folders/:path*',
        '/api-keys',
        '/api-keys/:path*',
        '/login',
        '/register',
        '/admin',
        '/admin/:path*',
    ]
}