import { revalidatePath } from "next/cache";

/** Revalidates the Next.js cache for the given route path. */
export function revalidatePage(page: string) {
    revalidatePath(page)
}