import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { ROUTES } from "@/lib/routes"

const state = vi.hoisted(() => ({ token: null as null | { sub: string } }))
vi.mock("next-auth/jwt", () => ({ getToken: async () => state.token }))

const { proxy, config } = await import("./proxy")

function visit(path: string) {
    return proxy(new NextRequest(`http://localhost:3000${path}`))
}

async function location(path: string) {
    const response = await visit(path)
    return response ? response.headers.get("location") : null
}

beforeEach(() => {
    state.token = null
})

describe("proxy", () => {
    it("sends signed-out visitors to /login with the original path", async () => {
        expect(await location(ROUTES.upload)).toBe(`http://localhost:3000${ROUTES.loginFrom(ROUTES.upload)}`)
        expect(await location(`${ROUTES.workspace}?tab=members`)).toBe(`http://localhost:3000${ROUTES.loginFrom(`${ROUTES.workspace}?tab=members`)}`)
        expect(await location(ROUTES.statistics)).toBe(`http://localhost:3000${ROUTES.loginFrom(ROUTES.statistics)}`)
    })

    it("sends signed-out admin visitors to /admin/login", async () => {
        expect(await location(ROUTES.adminStatistics)).toBe(`http://localhost:3000${ROUTES.adminLoginFrom(ROUTES.adminStatistics)}`)
    })

    it("lets signed-out visitors open the auth pages", async () => {
        for (const path of [ROUTES.login, ROUTES.register, ROUTES.forgotPassword, `${ROUTES.resetPassword}?token=x`, ROUTES.adminLogin]) {
            expect(await visit(path)).toBeNull()
        }
    })

    it("moves signed-in users off the auth pages", async () => {
        state.token = { sub: "user-1" }
        expect(await location(ROUTES.login)).toBe(`http://localhost:3000${ROUTES.home}`)
        expect(await location(ROUTES.forgotPassword)).toBe(`http://localhost:3000${ROUTES.home}`)
        expect(await location(ROUTES.adminLogin)).toBe(`http://localhost:3000${ROUTES.admin}`)
    })

    it("lets signed-in users through protected pages", async () => {
        state.token = { sub: "user-1" }
        expect(await visit(ROUTES.upload)).toBeUndefined()
        expect(await visit(ROUTES.admin)).toBeUndefined()
    })

    it("protects the home, workspace, statistics and settings pages", () => {
        for (const path of ["/home", "/workspace", "/statistics", "/settings", "/api-keys", "/upload/:path*", "/folders/:path*"]) {
            expect(config.matcher).toContain(path)
        }
    })
})
