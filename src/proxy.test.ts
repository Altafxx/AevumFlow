import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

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
        expect(await location("/upload")).toBe("http://localhost:3000/login?from=%2Fupload")
        expect(await location("/workspace?tab=members")).toBe("http://localhost:3000/login?from=%2Fworkspace%3Ftab%3Dmembers")
        expect(await location("/statistics")).toBe("http://localhost:3000/login?from=%2Fstatistics")
    })

    it("sends signed-out admin visitors to /admin/login", async () => {
        expect(await location("/admin/statistics")).toBe("http://localhost:3000/admin/login?from=%2Fadmin%2Fstatistics")
    })

    it("lets signed-out visitors open the auth pages", async () => {
        for (const path of ["/login", "/register", "/forgot-password", "/reset-password?token=x", "/admin/login"]) {
            expect(await visit(path)).toBeNull()
        }
    })

    it("moves signed-in users off the auth pages", async () => {
        state.token = { sub: "user-1" }
        expect(await location("/login")).toBe("http://localhost:3000/home")
        expect(await location("/forgot-password")).toBe("http://localhost:3000/home")
        expect(await location("/admin/login")).toBe("http://localhost:3000/admin")
    })

    it("lets signed-in users through protected pages", async () => {
        state.token = { sub: "user-1" }
        expect(await visit("/upload")).toBeUndefined()
        expect(await visit("/admin")).toBeUndefined()
    })

    it("protects the home, workspace, statistics and settings pages", () => {
        for (const path of ["/home", "/workspace", "/statistics", "/settings", "/api-keys", "/upload/:path*", "/folders/:path*"]) {
            expect(config.matcher).toContain(path)
        }
    })
})
