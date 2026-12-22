/** Returns true when `error` is a Prisma error with the given code (e.g. `"P2025"` for record not found). */
export function isPrismaError(error: unknown, code: string): boolean {
    return typeof error === "object" && error !== null && "code" in error && (error as { code?: unknown }).code === code
}
