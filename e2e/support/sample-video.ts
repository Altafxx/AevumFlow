import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync } from "node:fs"
import { dirname, resolve } from "node:path"

const SAMPLE_PATH = resolve("playwright/.cache/e2e-sample.mp4")
const CONTAINER_PATH = "/tmp/e2e-sample.mp4"

function compose(args: string[]) {
    const env: NodeJS.ProcessEnv = { ...process.env }
    delete env.DATABASE_URL
    execFileSync("docker", ["compose", "-f", "docker-compose.yml", "-f", "docker-compose.dev.yml", ...args], { env, stdio: "pipe" })
}

/** Returns the path to a 3-second 320x180 test-pattern MP4, generating it once with the `worker-encode` container's ffmpeg. */
export function sampleVideoPath(): string {
    if (existsSync(SAMPLE_PATH)) return SAMPLE_PATH
    mkdirSync(dirname(SAMPLE_PATH), { recursive: true })
    compose([
        "exec", "-T", "worker-encode", "ffmpeg", "-y", "-loglevel", "error",
        "-f", "lavfi", "-i", "testsrc=size=320x180:rate=24:duration=3",
        "-f", "lavfi", "-i", "sine=frequency=440:duration=3",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", CONTAINER_PATH,
    ])
    compose(["cp", `worker-encode:${CONTAINER_PATH}`, SAMPLE_PATH])
    return SAMPLE_PATH
}
