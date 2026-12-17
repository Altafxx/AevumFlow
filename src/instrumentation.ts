export async function register() {
    if (process.env.NEXT_RUNTIME === "nodejs") {
        const { resumeVideoQueue } = await import("@/lib/video-queue")
        resumeVideoQueue()
    }
}
