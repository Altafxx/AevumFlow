import path from "node:path"
import { describe, expect, it } from "vitest"
import { DEFAULT_DATABASE_URL, resolveDatabaseUrl } from "./database-url"

describe("resolveDatabaseUrl", () => {
    it("defaults to the data/sqlite file", () => {
        expect(DEFAULT_DATABASE_URL).toBe("file:../data/sqlite/data.db")
        expect(resolveDatabaseUrl("")).toBe(`file:${path.join(process.cwd(), "data", "sqlite", "data.db")}`)
    })

    it("resolves relative paths against prisma/", () => {
        expect(resolveDatabaseUrl("file:./dev.db")).toBe(`file:${path.join(process.cwd(), "prisma", "dev.db")}`)
    })

    it("keeps absolute paths as they are", () => {
        expect(resolveDatabaseUrl("file:/data/sqlite/data.db")).toBe("file:/data/sqlite/data.db")
        expect(resolveDatabaseUrl("file:///data/sqlite/data.db?x=1")).toBe("file:/data/sqlite/data.db")
    })
})
