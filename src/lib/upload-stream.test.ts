import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { discardIncomingUpload, incomingUploadDir, isDiskBackedUpload, moveIncomingUpload, readVideoUpload, UploadTooLargeError } from "./upload-stream"

let root: string

beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "aevumflow-upload-"))
    vi.spyOn(process, "cwd").mockReturnValue(root)
})

afterAll(() => {
    vi.restoreAllMocks()
    rmSync(root, { recursive: true, force: true })
})

/** Serializes a FormData the way a browser would, as a Request with a correct multipart Content-Type. */
async function multipartRequest(form: FormData) {
    const serialized = new Response(form)
    const body = Buffer.from(await serialized.arrayBuffer())
    return new Request("http://localhost/api/upload", {
        method: "POST",
        headers: { "content-type": serialized.headers.get("content-type") ?? "", "content-length": String(body.length) },
        body,
    })
}

function incomingFiles() {
    const dir = incomingUploadDir()
    return existsSync(dir) ? readdirSync(dir) : []
}

describe("readVideoUpload", () => {
    it("collects text fields (including repeated ones) and streams the video to a temporary file", async () => {
        const form = new FormData()
        form.append("title", "Launch")
        form.append("visibility", "PRIVATE")
        form.append("allowedUsers", "user-a")
        form.append("allowedUsers", "user-b")
        form.append("video", new File([Buffer.from("video-bytes")], "launch.mp4", { type: "video/mp4" }))

        const upload = await readVideoUpload(await multipartRequest(form), 1024)

        expect(upload.fields).toEqual({ title: ["Launch"], visibility: ["PRIVATE"], allowedUsers: ["user-a", "user-b"] })
        expect(upload.file).toMatchObject({ name: "launch.mp4", type: "video/mp4", size: "video-bytes".length })
        expect(isDiskBackedUpload(upload.file)).toBe(true)
        expect(readFileSync(upload.file!.diskPath, "utf8")).toBe("video-bytes")
        expect(await upload.file!.arrayBuffer()).toHaveProperty("byteLength", "video-bytes".length)

        await discardIncomingUpload(upload.file)
        expect(incomingFiles()).toEqual([])
    })

    it("rejects a video over the limit and leaves no partial file behind", async () => {
        const form = new FormData()
        form.append("title", "Too big")
        form.append("video", new File([Buffer.alloc(4096, 1)], "big.mp4", { type: "video/mp4" }))

        await expect(readVideoUpload(await multipartRequest(form), 1024)).rejects.toBeInstanceOf(UploadTooLargeError)
        expect(incomingFiles()).toEqual([])
    })

    it("discards extra file parts and ignores a form without a video", async () => {
        const form = new FormData()
        form.append("title", "Only text")
        form.append("cover", new File([Buffer.from("png")], "cover.png", { type: "image/png" }))

        const upload = await readVideoUpload(await multipartRequest(form), 1024)
        expect(upload.file).toBeNull()
        expect(upload.fields.title).toEqual(["Only text"])
        expect(incomingFiles()).toEqual([])
    })

    it("moves a streamed upload into its final path", async () => {
        const form = new FormData()
        form.append("video", new File([Buffer.from("moved")], "move.webm", { type: "video/webm" }))
        const upload = await readVideoUpload(await multipartRequest(form), 1024)

        const target = join(root, "final", "upload.webm")
        mkdirSync(join(root, "final"), { recursive: true })
        await moveIncomingUpload(upload.file!.diskPath, target)
        expect(readFileSync(target, "utf8")).toBe("moved")
        expect(existsSync(upload.file!.diskPath)).toBe(false)
    })
})
