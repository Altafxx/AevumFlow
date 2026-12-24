import Busboy from "busboy"
import { randomUUID } from "crypto"
import { createReadStream, createWriteStream } from "fs"
import { copyFile, mkdir, readFile, rename, rm } from "fs/promises"
import { Readable } from "stream"
import { pipeline } from "stream/promises"
import type { ReadableStream as NodeReadableStream } from "stream/web"
import { join } from "path"

/** Temporary home for streamed uploads. It sits under `data/vod` so the final move is a rename on the same volume. */
export function incomingUploadDir() {
    return join(process.cwd(), "data", "vod", ".incoming")
}

/** A video file written to disk while its multipart body was streamed. Matches the `File` shape the upload schema accepts. */
export type IncomingVideo = {
    name: string
    size: number
    type: string
    diskPath: string
    stream: () => ReadableStream<Uint8Array>
    arrayBuffer: () => Promise<ArrayBuffer>
}

export type ParsedVideoUpload = {
    /** Text fields by name; repeated fields (such as `allowedUsers`) keep every value in order. */
    fields: Record<string, string[]>
    file: IncomingVideo | null
}

export class UploadTooLargeError extends Error {
    constructor() {
        super("Upload exceeds the configured size")
    }
}

/** Reads the first value of a text field, or undefined when it is absent. */
export function firstField(upload: ParsedVideoUpload, name: string) {
    return upload.fields[name]?.[0]
}

/**
 * Streams a multipart upload to disk without buffering the file in memory. Text fields are collected, the `video` part is
 * written to a temporary file, and any other file part is discarded. Rejects with `UploadTooLargeError` when the file exceeds `maxFileBytes`.
 */
export async function readVideoUpload(request: Request, maxFileBytes: number): Promise<ParsedVideoUpload> {
    if (!request.body) throw new Error("Upload body is missing")
    await mkdir(incomingUploadDir(), { recursive: true })

    const fields: Record<string, string[]> = {}
    const writes: Promise<void>[] = []
    // Written from stream callbacks; a holder keeps TypeScript from narrowing these to their initial values.
    const state: { file: IncomingVideo | null; tooLarge: boolean } = { file: null, tooLarge: false }

    await new Promise<void>((resolve, reject) => {
        const parser = Busboy({
            headers: { "content-type": request.headers.get("content-type") ?? "" },
            limits: { files: 1, fields: 20, fieldSize: 64 * 1024, fileSize: maxFileBytes },
        })

        parser.on("field", (name, value) => {
            ;(fields[name] ??= []).push(value)
        })

        parser.on("file", (name, stream, info) => {
            if (name !== "video" || state.file) {
                stream.resume()
                return
            }
            const diskPath = join(incomingUploadDir(), randomUUID())
            const sink = createWriteStream(diskPath)
            writes.push(
                pipeline(stream, sink).then(async () => {
                    if (stream.truncated) {
                        state.tooLarge = true
                        await rm(diskPath, { force: true })
                        return
                    }
                    state.file = {
                        name: info.filename ?? "",
                        size: sink.bytesWritten,
                        type: info.mimeType,
                        diskPath,
                        stream: () => Readable.toWeb(createReadStream(diskPath)) as ReadableStream<Uint8Array>,
                        arrayBuffer: async () => {
                            const bytes = await readFile(diskPath)
                            return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
                        },
                    }
                }),
            )
        })

        parser.on("error", reject)
        parser.on("close", () => {
            Promise.all(writes).then(() => resolve(), reject)
        })

        Readable.fromWeb(request.body as unknown as NodeReadableStream).on("error", reject).pipe(parser)
    })

    if (state.tooLarge) throw new UploadTooLargeError()
    return { fields, file: state.file }
}

/** Deletes a streamed upload's temporary file if it was not moved into place. Safe to call after a successful move. */
export async function discardIncomingUpload(file: IncomingVideo | null | undefined) {
    if (!file) return
    await rm(file.diskPath, { force: true }).catch(() => undefined)
}

/** Whether a file came from the streaming parser and can be moved instead of re-read. */
export function isDiskBackedUpload(file: unknown): file is IncomingVideo {
    return typeof file === "object" && file !== null && typeof (file as { diskPath?: unknown }).diskPath === "string"
}

/** Moves a streamed upload to its final path, copying across devices when a rename is not possible. */
export async function moveIncomingUpload(diskPath: string, targetPath: string) {
    try {
        await rename(diskPath, targetPath)
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error
        await copyFile(diskPath, targetPath)
        await rm(diskPath, { force: true })
    }
}
