export async function register() {
    if (process.env.NEXT_RUNTIME === "nodejs") {
        const { initializeMinio } = await import("@/lib/thumbnail-storage")
        void initializeMinio()
    }
}
