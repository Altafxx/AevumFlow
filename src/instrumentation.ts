/** Next.js server instrumentation hook that ensures the private MinIO thumbnail bucket is initialized on Node.js startup. */
export async function register() {
    if (process.env.NEXT_RUNTIME === "nodejs") {
        const { initializeMinio } = await import("@/lib/thumbnail-storage")
        void initializeMinio()
    }
}
