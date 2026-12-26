import { appBaseUrl, renderEmail, type EmailInline } from "@/lib/email-template"
import { createLogger } from "@/lib/logger"
import { ROUTES } from "@/lib/routes"
import { mailDeliveryAvailable, sendMail } from "@/lib/smtp"

const log = createLogger("ban-notice")

/** Whether a notice was asked for and, if so, whether it went out. A failed send never undoes the ban change itself. */
export type BanNoticeResult = "not-requested" | "sent" | "unavailable" | "failed"

type NoticeRecipient = { id: string; email: string | null; emailVerified: Date | null }

/** Formats a suspension end time for an English email, in UTC so it reads the same in every inbox, for example "Dec 26, 2026, 4:00 AM UTC". */
export function formatBanEnd(date: Date) {
    return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(date) + " UTC"
}

const MISTAKE_NOTE = "If you think this is a mistake, contact the people who run this AevumFlow server."

/**
 * Builds the email telling a user their account was banned. A temporary ban (a suspension) puts its fixed end time on the
 * expiry timeline, like the end of an invite or code; the reason staff gave, if any, follows the opening line.
 */
export function banNoticeMessage(input: { reason: string | null; expiresAt: Date | null }) {
    const temporary = input.expiresAt !== null
    const paragraphs: EmailInline[][] = [
        temporary
            ? ["A staff member suspended your AevumFlow account. Until it ends, you can't sign in and your personal API keys don't work. Your videos aren't deleted."]
            : ["A staff member banned your AevumFlow account. You can't sign in, and your personal API keys no longer work. Your videos aren't deleted."],
    ]
    if (input.reason) paragraphs.push(["Reason: ", { strong: input.reason }])

    return {
        subject: temporary ? "Your AevumFlow account is suspended" : "Your AevumFlow account is banned",
        ...renderEmail({
            preheader: temporary
                ? `You can sign in again after ${formatBanEnd(input.expiresAt!)}.`
                : "You can no longer sign in to AevumFlow.",
            heading: temporary ? "Your account is suspended" : "Your account is banned",
            paragraphs,
            expires: temporary ? `Ends ${formatBanEnd(input.expiresAt!)}` : undefined,
            note: MISTAKE_NOTE,
            reason: temporary
                ? "You're getting this because staff suspended your AevumFlow account."
                : "You're getting this because staff banned your AevumFlow account.",
        }),
    }
}

/** Builds the email telling a user their ban was lifted early by staff, with a button back to sign in. */
export function unbanNoticeMessage() {
    return {
        subject: "Your AevumFlow account is active again",
        ...renderEmail({
            preheader: "You can sign in to AevumFlow again.",
            heading: "Your account is active again",
            paragraphs: [["A staff member lifted the ban on your AevumFlow account. You can sign in again, and your personal API keys work again."]],
            action: { label: "Sign in", url: `${appBaseUrl()}${ROUTES.login}` },
            note: "If you've forgotten your password, choose Forgot password on the sign-in page.",
            reason: "You're getting this because staff lifted the ban on your AevumFlow account.",
        }),
    }
}

/** Whether a user can be sent a ban notice: only to a verified address, so a notice never goes to an address nobody proved they own. */
export function canNotify(user: { email: string | null; emailVerified: Date | null }) {
    return Boolean(user.email && user.emailVerified)
}

/**
 * Emails a ban or unban notice when staff asked for one, SMTP is on, and the account has a verified address.
 * Never throws: delivery problems are logged and reported as `failed` so the caller can warn staff.
 */
export async function sendBanNotice(
    user: NoticeRecipient,
    notice: { kind: "ban"; reason: string | null; expiresAt: Date | null } | { kind: "unban" },
    requested: boolean,
): Promise<BanNoticeResult> {
    if (!requested) return "not-requested"
    if (!canNotify(user) || !await mailDeliveryAvailable()) return "unavailable"

    const message = notice.kind === "ban" ? banNoticeMessage(notice) : unbanNoticeMessage()
    try {
        await sendMail({ to: user.email!, subject: message.subject, text: message.text, html: message.html })
        log.info("Ban notice sent", { event: `admin.${notice.kind}_notice_sent`, targetUserId: user.id })
        return "sent"
    } catch (error) {
        log.error("Could not send ban notice", { event: `admin.${notice.kind}_notice_failed`, targetUserId: user.id, err: error })
        return "failed"
    }
}
