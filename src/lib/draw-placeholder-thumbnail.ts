"use client"

import { savePlaceholderThumbnail } from "@/app/action/placeholder"
import { placeholderThumbnailUrl } from "@/lib/placeholder-thumbnail-path"

const LABEL = "AevumFlow"

/** Renders the branded 1280x720 placeholder thumbnail on an offscreen canvas using the page's loaded font and encodes it as WebP (or PNG fallback). */
export async function drawPlaceholderThumbnail() {
    await document.fonts.ready

    const probe = document.createElement("span")
    probe.className = "text-xl font-bold"
    probe.textContent = LABEL
    probe.setAttribute("aria-hidden", "true")
    probe.style.position = "absolute"
    probe.style.left = "-9999px"
    document.body.appendChild(probe)
    const brand = getComputedStyle(probe)
    const family = brand.fontFamily
    const weight = brand.fontWeight || "700"
    probe.remove()

    const width = 1280
    const height = 720
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext("2d")
    if (!context) throw new Error("Could not draw the placeholder thumbnail")

    context.fillStyle = "#000000"
    context.fillRect(0, 0, width, height)
    context.fillStyle = "#ffffff"
    context.textAlign = "center"
    context.textBaseline = "middle"

    let size = Math.round(width * 0.11)
    const maxWidth = width * 0.72
    context.font = `${weight} ${size}px ${family}`
    while (size > 32 && context.measureText(LABEL).width > maxWidth) {
        size -= 2
        context.font = `${weight} ${size}px ${family}`
    }
    context.fillText(LABEL, width / 2, height / 2)

    const webp = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((result) => resolve(result), "image/webp", 0.92)
    })
    if (webp) return webp

    const png = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((result) => resolve(result), "image/png")
    })
    if (!png) throw new Error("Could not encode the placeholder thumbnail")
    return png
}

/** Draws a fresh placeholder thumbnail in the browser and uploads it to the server via `savePlaceholderThumbnail`. */
async function saveDrawnThumbnail() {
    const blob = await drawPlaceholderThumbnail()
    const body = new FormData()
    body.set("thumbnail", new File([blob], "thumbnail.webp", { type: blob.type || "image/webp" }))
    const saved = await savePlaceholderThumbnail(body)
    if ("error" in saved && saved.error) throw new Error(saved.error)
}

/** Generates and uploads a new placeholder thumbnail, overwriting any existing one on the server. */
export async function createPlaceholderThumbnail() {
    await saveDrawnThumbnail()
}

/** Checks whether the server already has a placeholder thumbnail and generates one only if missing. */
export async function ensurePlaceholderThumbnail() {
    const existing = await fetch(placeholderThumbnailUrl, { method: "HEAD", cache: "no-store" })
    if (existing.ok) return
    await saveDrawnThumbnail()
}
