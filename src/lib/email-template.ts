/** A run of paragraph text; `{ strong }` renders bold in HTML and plain in the text part. */
export type EmailInline = string | { strong: string }

export type EmailContent = {
    /** Inbox preview line shown after the subject in most clients. */
    preheader: string
    heading: string
    paragraphs: EmailInline[][]
    /** Primary button; the URL is also printed as a copyable fallback. */
    action?: { label: string; url: string }
    /** One-time code shown on the navy panel. Kept unspaced so copy and paste works. */
    code?: string
    /** Shown on the expiry timeline under the action or code, for example "Expires in 10 minutes". */
    expires?: string
    /** Safety note under the divider, for example what to do if the reader didn't ask for this. */
    note?: string
    /** Why the reader got this email, printed in the footer. */
    reason: string
}

const COLORS = {
    canvas: "#F3F4F8",
    card: "#FFFFFF",
    ink: "#1B1F3A",
    body: "#4A4F6A",
    muted: "#8A8FA8",
    rule: "#E3E5EE",
    primary: "#2563EB",
    amber: "#F5A524",
}

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"

/** Escapes text for safe interpolation into email HTML (element content and double-quoted attributes). */
export function escapeHtml(value: string) {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;")
}

/** Returns the app's public base URL from `NEXTAUTH_URL` without a trailing slash. */
export function appBaseUrl() {
    return (process.env.NEXTAUTH_URL?.trim() || "http://localhost:3000").replace(/\/+$/, "")
}

function inlineHtml(parts: EmailInline[]) {
    return parts
        .map((part) => typeof part === "string"
            ? escapeHtml(part)
            : `<strong style="color:${COLORS.ink};font-weight:600;">${escapeHtml(part.strong)}</strong>`)
        .join("")
}

function inlineText(parts: EmailInline[]) {
    return parts.map((part) => (typeof part === "string" ? part : part.strong)).join("")
}

function buttonHtml(action: { label: string; url: string }) {
    const url = escapeHtml(action.url)
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 0;"><tr><td align="center">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;"><tr>
<td align="center" style="border-radius:6px;background:${COLORS.primary};">
<a href="${url}" style="display:inline-block;padding:13px 22px;font-family:${FONT};font-size:15px;font-weight:600;line-height:20px;color:#FFFFFF;text-decoration:none;border-radius:6px;">${escapeHtml(action.label)}</a>
</td></tr></table>
</td></tr></table>`
}

function codeHtml(code: string) {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 0;"><tr>
<td align="center" style="background:${COLORS.ink};border-radius:8px;padding:22px 24px 22px 34px;text-align:center;font-family:${FONT};font-size:34px;line-height:40px;font-weight:700;letter-spacing:10px;color:#FFFFFF;font-variant-numeric:tabular-nums;">${escapeHtml(code)}</td>
</tr></table>`
}

/** The signature element: a playback-style scrubber with the playhead at the start, labelled with how long the action stays valid. */
function timelineHtml(label: string) {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0 0;"><tr>
<td width="10" style="width:10px;padding:0;"><div style="width:10px;height:10px;border-radius:5px;background:${COLORS.amber};font-size:0;line-height:0;">&nbsp;</div></td>
<td width="100%" style="width:100%;padding:0 0 0 6px;"><div style="height:2px;background:${COLORS.rule};font-size:0;line-height:0;">&nbsp;</div></td>
<td width="1%" style="width:1%;padding:0 0 0 12px;white-space:nowrap;font-family:${FONT};font-size:13px;line-height:18px;color:${COLORS.muted};">${escapeHtml(label)}</td>
</tr></table>`
}

/** Renders a transactional email in the AevumFlow layout, returning matching HTML and plain-text parts. */
export function renderEmail(content: EmailContent): { html: string; text: string } {
    const host = appBaseUrl().replace(/^https?:\/\//, "")
    const paragraphs = content.paragraphs
        .map((parts) => `<p style="margin:12px 0 0;font-family:${FONT};font-size:15px;line-height:24px;color:${COLORS.body};">${inlineHtml(parts)}</p>`)
        .join("")
    const fallback = content.action
        ? `<p style="margin:20px 0 0;font-family:${FONT};font-size:13px;line-height:20px;color:${COLORS.muted};">If the button doesn't work, paste this link into your browser:<br><a href="${escapeHtml(content.action.url)}" style="color:${COLORS.primary};word-break:break-all;">${escapeHtml(content.action.url)}</a></p>`
        : ""
    const note = content.note
        ? `<tr><td class="af-pad" style="padding:0 40px;"><div style="height:1px;background:${COLORS.rule};font-size:0;line-height:0;">&nbsp;</div></td></tr>
<tr><td class="af-pad" style="padding:20px 40px 36px;font-family:${FONT};font-size:13px;line-height:20px;color:${COLORS.muted};">${escapeHtml(content.note)}</td></tr>`
        : `<tr><td style="padding:0 0 36px;font-size:0;line-height:0;">&nbsp;</td></tr>`

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(content.heading)}</title>
<style>@media (max-width: 480px) { .af-pad { padding-left: 24px !important; padding-right: 24px !important; } }</style>
</head>
<body style="margin:0;padding:0;background:${COLORS.canvas};-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(content.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.canvas};">
<tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
<tr><td style="padding:0 4px 20px;font-family:${FONT};font-size:17px;line-height:22px;font-weight:700;color:${COLORS.ink};">
<span style="color:${COLORS.primary};">&#9679;</span>&nbsp;AevumFlow
</td></tr>
<tr><td style="background:${COLORS.card};border:1px solid ${COLORS.rule};border-radius:10px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td class="af-pad" style="padding:36px 40px 28px;">
<h1 style="margin:0;font-family:${FONT};font-size:22px;line-height:28px;font-weight:700;color:${COLORS.ink};">${escapeHtml(content.heading)}</h1>
${paragraphs}
${content.code ? codeHtml(content.code) : ""}
${content.action ? buttonHtml(content.action) : ""}
${content.expires ? timelineHtml(content.expires) : ""}
${fallback}
</td></tr>
${note}
</table>
</td></tr>
<tr><td style="padding:20px 4px 0;font-family:${FONT};font-size:12px;line-height:18px;color:${COLORS.muted};">
${escapeHtml(content.reason)}<br>Sent by AevumFlow at ${escapeHtml(host)}.
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`

    const text = [
        content.heading,
        "",
        ...content.paragraphs.map(inlineText).flatMap((line) => [line, ""]),
        ...(content.code ? [content.code, ""] : []),
        ...(content.action ? [`${content.action.label}: ${content.action.url}`, ""] : []),
        ...(content.expires ? [`${content.expires}.`, ""] : []),
        ...(content.note ? [content.note, ""] : []),
        "--",
        content.reason,
        `Sent by AevumFlow at ${host}.`,
    ].join("\n")

    return { html, text }
}
