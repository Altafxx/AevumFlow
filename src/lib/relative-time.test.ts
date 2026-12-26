import { describe, expect, it } from "vitest"
import { relativeTimeLabel } from "./relative-time"

const now = new Date("2026-12-23T12:00:00Z").getTime()
const ago = (seconds: number) => new Date(now - seconds * 1000)

describe("relativeTimeLabel", () => {
    it("says just now under a minute", () => {
        expect(relativeTimeLabel(ago(30), now)).toBe("Just now")
    })

    it("uses the largest whole unit", () => {
        expect(relativeTimeLabel(ago(5 * 60), now)).toBe("5 minutes ago")
        expect(relativeTimeLabel(ago(90 * 60), now)).toBe("1 hour ago")
        expect(relativeTimeLabel(ago(3 * 24 * 60 * 60), now)).toBe("3 days ago")
        expect(relativeTimeLabel(ago(14 * 24 * 60 * 60), now)).toBe("2 weeks ago")
        expect(relativeTimeLabel(ago(400 * 24 * 60 * 60), now)).toBe("last year")
    })

    it("says yesterday for one day", () => {
        expect(relativeTimeLabel(ago(26 * 60 * 60), now)).toBe("yesterday")
    })

    it("accepts ISO strings", () => {
        expect(relativeTimeLabel(new Date(now - 2 * 60 * 60 * 1000).toISOString(), now)).toBe("2 hours ago")
    })

    it("formats in Bahasa Melayu", () => {
        expect(relativeTimeLabel(ago(30), now, "ms")).toBe("Baru sahaja")
        expect(relativeTimeLabel(ago(3 * 24 * 60 * 60), now, "ms")).toBe(
            new Intl.RelativeTimeFormat("ms", { numeric: "auto" }).format(-3, "day"),
        )
        expect(relativeTimeLabel(ago(3 * 24 * 60 * 60), now, "ms")).not.toBe("3 days ago")
    })
})
