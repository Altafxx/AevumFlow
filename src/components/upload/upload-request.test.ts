import { afterEach, describe, expect, it, vi } from "vitest"
import { postVideoUpload, videoUploadForm } from "@/components/upload/upload-request"
import { VideoVisibility } from "@/lib/video-visibility"

const video = new File([new Uint8Array(4)], "clip.mp4", { type: "video/mp4" })
const fields = {
    title: "My clip",
    video,
    description: "About",
    visibility: VideoVisibility.PRIVATE,
    allowedUsers: ["a", "b"],
    tags: "#demo",
}

afterEach(() => {
    vi.unstubAllGlobals()
})

describe("videoUploadForm", () => {
    it("sends every field the upload route reads, leaving out an empty folder", () => {
        const form = videoUploadForm(fields)
        expect(form.get("title")).toBe("My clip")
        expect((form.get("video") as File).name).toBe("clip.mp4")
        expect(form.get("description")).toBe("About")
        expect(form.get("visibility")).toBe(VideoVisibility.PRIVATE)
        expect(form.getAll("allowedUsers")).toEqual(["a", "b"])
        expect(form.get("tags")).toBe("#demo")
        expect(form.has("folder")).toBe(false)
        expect(videoUploadForm({ ...fields, folder: "7" }).get("folder")).toBe("7")
    })
})

describe("postVideoUpload", () => {
    it("returns the route's message or error, and a status error for a non-JSON reply", async () => {
        const reply = (body: string, status: number) => vi.fn(async () => new Response(body, { status }))
        const statusError = (status: number) => `HTTP ${status}`

        vi.stubGlobal("fetch", reply(JSON.stringify({ message: "Video uploaded", publicId: "x" }), 200))
        expect(await postVideoUpload(fields, statusError)).toEqual({ message: "Video uploaded" })

        vi.stubGlobal("fetch", reply(JSON.stringify({ error: "Video size must be less than 100MB." }), 413))
        expect(await postVideoUpload(fields, statusError)).toEqual({ error: "Video size must be less than 100MB." })

        vi.stubGlobal("fetch", reply("<html>413 Request Entity Too Large</html>", 413))
        expect(await postVideoUpload(fields, statusError)).toEqual({ error: "HTTP 413" })
    })
})
