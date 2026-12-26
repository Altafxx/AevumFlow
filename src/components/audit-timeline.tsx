"use client"

import { Fragment, useState, useSyncExternalStore, useTransition, type ReactNode } from "react"
import {
    ArrowLeftRight,
    Activity,
    Eye,
    Folder,
    History,
    ImageIcon,
    Key,
    KeyRound,
    Link2,
    LogIn,
    LogOut,
    Mail,
    MailCheck,
    MonitorSmartphone,
    Pencil,
    RefreshCw,
    RotateCcw,
    Send,
    Settings,
    ShieldBan,
    ShieldCheck,
    Trash2,
    Upload,
    UserCog,
    UserMinus,
    UserPlus,
    UserRound,
    Users,
    type LucideIcon,
} from "lucide-react"
import { toast } from "sonner"
import type { AuditLogEntry, AuditLogPage } from "@/app/action/audit-reads"
import { useI18n } from "@/components/i18n-provider"
import { Button } from "@/components/ui/button"
import { AuditScope } from "@/generated/prisma/enums"
import type { AuditAction } from "@/lib/audit-log"
import type { TranslationKey } from "@/lib/i18n/messages"
import { cn } from "@/lib/utils"

type ScopeFilter = "ALL" | AuditScope
type AuditView = "admin" | "workspace" | "user"
type Translate = ReturnType<typeof useI18n>["t"]

const SCOPE_OPTIONS: ScopeFilter[] = ["ALL", AuditScope.ADMIN, AuditScope.WORKSPACE, AuditScope.USER]

type EventStyle = { key: TranslationKey; selfKey?: TranslationKey; icon: LucideIcon; attention?: boolean }

const EVENTS: Record<AuditAction, EventStyle> = {
    "auth.register": { key: "audit.event.auth.register", icon: UserPlus },
    "auth.login": { key: "audit.event.auth.login", icon: LogIn },
    "auth.login_failed": {
        key: "audit.event.auth.login_failed",
        selfKey: "audit.event.auth.login_failed.self",
        icon: KeyRound,
        attention: true,
    },
    "auth.email_verify": { key: "audit.event.auth.email_verify", selfKey: "audit.event.auth.email_verify.self", icon: MailCheck },
    "auth.verification_resend": {
        key: "audit.event.auth.verification_resend",
        selfKey: "audit.event.auth.verification_resend.self",
        icon: Mail,
    },
    "auth.password_reset_request": {
        key: "audit.event.auth.password_reset_request",
        selfKey: "audit.event.auth.password_reset_request.self",
        icon: KeyRound,
    },
    "auth.two_factor_code_sent": {
        key: "audit.event.auth.two_factor_code_sent",
        selfKey: "audit.event.auth.two_factor_code_sent.self",
        icon: ShieldCheck,
    },
    "auth.logout": { key: "audit.event.auth.logout", icon: LogOut },
    "auth.password_reset": { key: "audit.event.auth.password_reset", selfKey: "audit.event.auth.password_reset.self", icon: KeyRound },
    "profile.update": { key: "audit.event.profile.update", selfKey: "audit.event.profile.update.self", icon: UserRound },
    "profile.password_change": {
        key: "audit.event.profile.password_change",
        selfKey: "audit.event.profile.password_change.self",
        icon: KeyRound,
    },
    "profile.email_change": { key: "audit.event.profile.email_change", selfKey: "audit.event.profile.email_change.self", icon: Mail },
    "profile.privacy_change": { key: "audit.event.profile.private", icon: UserRound },
    "profile.two_factor_change": { key: "audit.event.profile.two_factor_on", icon: ShieldCheck },
    "profile.two_factor_setup_start": {
        key: "audit.event.profile.two_factor_setup_start",
        selfKey: "audit.event.profile.two_factor_setup_start.self",
        icon: ShieldCheck,
    },
    "profile.code_sent": { key: "audit.event.profile.code_sent", selfKey: "audit.event.profile.code_sent.self", icon: Mail },
    "profile.code_verified": {
        key: "audit.event.profile.code_verified",
        selfKey: "audit.event.profile.code_verified.self",
        icon: ShieldCheck,
    },
    "profile.change_cancelled": {
        key: "audit.event.profile.change_cancelled",
        selfKey: "audit.event.profile.change_cancelled.self",
        icon: RotateCcw,
    },
    "session.revoke": { key: "audit.event.session.revoke", icon: MonitorSmartphone },
    "session.revoke_others": { key: "audit.event.session.revoke_others", icon: MonitorSmartphone },
    "api_key.create": { key: "audit.event.api_key.create", icon: Key },
    "api_key.revoke": { key: "audit.event.api_key.revoke", icon: Key },
    "api_key.update": { key: "audit.event.api_key.update", icon: Key },
    "video.upload": { key: "audit.event.video.upload", icon: Upload },
    "video.update": { key: "audit.event.video.update", icon: Pencil },
    "video.visibility_change": { key: "audit.event.video.visibility_change", icon: Eye },
    "video.trash": { key: "audit.event.video.trash", icon: Trash2 },
    "video.restore": { key: "audit.event.video.restore", icon: RotateCcw },
    "video.purge": { key: "audit.event.video.purge", icon: Trash2, attention: true },
    "video.purge_expired": { key: "audit.event.video.purge_expired", icon: Trash2, attention: true },
    "folder.create": { key: "audit.event.folder.create", icon: Folder },
    "folder.delete": { key: "audit.event.folder.delete", icon: Folder },
    "folder.access_update": { key: "audit.event.folder.access_update", icon: Folder },
    "folder.member_add": { key: "audit.event.folder.member_add", icon: UserPlus },
    "folder.member_role": { key: "audit.event.folder.member_role_member", icon: UserCog },
    "folder.member_remove": { key: "audit.event.folder.member_remove", icon: UserMinus },
    "workspace.create": { key: "audit.event.workspace.create", icon: Users },
    "workspace.update": { key: "audit.event.workspace.update", icon: Pencil },
    "workspace.delete": { key: "audit.event.workspace.delete", icon: Users, attention: true },
    "workspace.member_role": { key: "audit.event.workspace.member_role", icon: UserCog },
    "workspace.member_remove": { key: "audit.event.workspace.member_remove", icon: UserMinus },
    "workspace.member_leave": { key: "audit.event.workspace.member_leave", icon: LogOut },
    "workspace.invite_create": { key: "audit.event.workspace.invite_link", icon: Link2 },
    "workspace.invite_accept": { key: "audit.event.workspace.invite_accept", icon: UserPlus },
    "workspace.invite_revoke": { key: "audit.event.workspace.invite_revoke", icon: Link2 },
    "workspace.api_key_create": { key: "audit.event.workspace.api_key_create", icon: Key },
    "workspace.api_key_revoke": { key: "audit.event.workspace.api_key_revoke", icon: Key },
    "workspace.api_key_update": { key: "audit.event.workspace.api_key_update", icon: Key },
    "workspace.switch": { key: "audit.event.workspace.switch", selfKey: "audit.event.workspace.switch.self", icon: ArrowLeftRight },
    "admin.user_profile_update": { key: "audit.event.admin.user_profile_update", icon: UserRound },
    "admin.user_role_change": { key: "audit.event.admin.user_role_change", icon: UserCog },
    "admin.user_ban": { key: "audit.event.admin.user_ban", icon: ShieldBan, attention: true },
    "admin.user_unban": { key: "audit.event.admin.user_unban", icon: ShieldCheck },
    "admin.video_update": { key: "audit.event.video.update", icon: Pencil },
    "admin.video_trash": { key: "audit.event.video.trash", icon: Trash2 },
    "admin.video_restore": { key: "audit.event.video.restore", icon: RotateCcw },
    "admin.video_purge": { key: "audit.event.video.purge", icon: Trash2, attention: true },
    "admin.folder_rename": { key: "audit.event.folder.rename", icon: Pencil },
    "admin.folder_delete": { key: "audit.event.folder.delete", icon: Folder },
    "admin.api_key_disable": { key: "audit.event.admin.api_key_disable", icon: Key, attention: true },
    "admin.settings_update": { key: "audit.event.admin.settings_update", icon: Settings },
    "admin.smtp_update": { key: "audit.event.admin.smtp_update", icon: Mail },
    "admin.smtp_toggle": { key: "audit.event.admin.smtp_on", icon: Mail },
    "admin.queue_retry": { key: "audit.event.admin.queue_retry", icon: RefreshCw },
    "admin.placeholder_update": { key: "audit.event.admin.placeholder_update", icon: ImageIcon },
    "admin.setup_complete": { key: "audit.event.admin.setup_complete", icon: Settings },
    "admin.smtp_test": { key: "audit.event.admin.smtp_test", selfKey: "audit.event.admin.smtp_test.self", icon: Send },
    "admin.setup_smtp_test": { key: "audit.event.admin.setup_smtp_test", icon: Send },
    "admin.bulk_video_trash": { key: "audit.event.admin.bulk_video_trash", icon: Trash2 },
    "admin.bulk_video_restore": { key: "audit.event.admin.bulk_video_restore", icon: RotateCcw },
    "admin.bulk_video_purge": { key: "audit.event.admin.bulk_video_purge", icon: Trash2, attention: true },
    "admin.bulk_role_change": { key: "audit.event.admin.bulk_role_change", icon: Users },
}

const SITE_ROLE_KEYS: Record<string, TranslationKey> = {
    SUPER_ADMIN: "admin.role.SUPER_ADMIN",
    ADMIN: "admin.role.ADMIN",
    USER: "admin.role.USER",
    VIEWER: "admin.role.VIEWER",
}

const WORKSPACE_ROLE_KEYS: Record<string, TranslationKey> = {
    OWNER: "workspace.role.OWNER",
    ADMIN: "workspace.role.ADMIN",
    MEMBER: "workspace.role.MEMBER",
    VIEWER: "workspace.role.VIEWER",
}

const BAN_DURATION_KEYS: Record<string, TranslationKey> = {
    permanent: "admin.ban.duration.permanent",
    "1h": "admin.ban.duration.1h",
    "24h": "admin.ban.duration.24h",
    "7d": "admin.ban.duration.7d",
    "30d": "admin.ban.duration.30d",
}

const SCOPE_KEYS: Record<AuditScope, TranslationKey> = {
    ADMIN: "audit.scope.ADMIN",
    WORKSPACE: "audit.scope.WORKSPACE",
    USER: "audit.scope.USER",
}

const EMPTY_KEYS: Record<AuditView, TranslationKey> = {
    admin: "audit.emptyDescription",
    workspace: "audit.emptyDescriptionWorkspace",
    user: "audit.emptyDescriptionUser",
}

const BULK_VIDEO_ACTIONS = new Set(["admin.bulk_video_trash", "admin.bulk_video_restore", "admin.bulk_video_purge"])

function eventStyle(action: string): EventStyle | null {
    return Object.hasOwn(EVENTS, action) ? EVENTS[action as AuditAction] : null
}

function parseMetadata(raw: string | null): Record<string, unknown> {
    if (!raw) return {}
    try {
        const value: unknown = JSON.parse(raw)
        return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
    } catch {
        return {}
    }
}

/** Replaces `{token}` placeholders in a translated template with React nodes, so names can carry their own styling. */
function fillTemplate(template: string, values: Record<string, ReactNode>): ReactNode {
    return template.split(/(\{\w+\})/g).map((part, index) => {
        const token = /^\{(\w+)\}$/.exec(part)?.[1]
        return <Fragment key={index}>{token && token in values ? values[token] : part}</Fragment>
    })
}

const subscribeNever = () => () => {}

/** False during SSR and the hydrating render, true afterwards, so local times never cause a hydration mismatch. */
function useHydrated() {
    return useSyncExternalStore(
        subscribeNever,
        () => true,
        () => false,
    )
}

function dayKey(date: Date, timeZone: string | undefined) {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date)
}

type DayGroup = { key: string; label: string; rows: AuditLogEntry[] }

function groupByDay(rows: AuditLogEntry[], hydrated: boolean, intlLocale: string, t: Translate): DayGroup[] {
    const timeZone = hydrated ? undefined : "UTC"
    const now = new Date()
    const today = hydrated ? dayKey(now, timeZone) : null
    const yesterday = hydrated ? dayKey(new Date(now.getTime() - 86_400_000), timeZone) : null
    const thisYear = now.getFullYear()
    const groups: DayGroup[] = []
    for (const row of rows) {
        const date = new Date(row.createdAt)
        const key = dayKey(date, timeZone)
        let group = groups.at(-1)
        if (!group || group.key !== key) {
            const label =
                key === today
                    ? t("audit.today")
                    : key === yesterday
                      ? t("audit.yesterday")
                      : new Intl.DateTimeFormat(intlLocale, {
                            timeZone,
                            weekday: "long",
                            day: "numeric",
                            month: "long",
                            year: date.getFullYear() === thisYear ? undefined : "numeric",
                        }).format(date)
            group = { key, label, rows: [] }
            groups.push(group)
        }
        group.rows.push(row)
    }
    return groups
}

const VIDEO_VISIBILITY_KEYS: Record<string, TranslationKey> = {
    PUBLIC: "visibility.PUBLIC.label",
    WORKSPACE: "visibility.WORKSPACE.label",
    FOLDER: "visibility.FOLDER.label",
    PRIVATE: "visibility.PRIVATE.label",
}

const FOLDER_VISIBILITY_KEYS: Record<string, TranslationKey> = {
    WORKSPACE: "folderVisibility.WORKSPACE.label",
    PRIVATE: "folderVisibility.PRIVATE.label",
    INVITATION: "folderVisibility.INVITATION.label",
}

const PURPOSE_KEYS: Record<string, TranslationKey> = {
    current_email: "audit.purpose.current_email",
    new_email: "audit.purpose.new_email",
    password: "audit.purpose.password",
}

const CHANGE_KEYS: Record<string, TranslationKey> = {
    email: "audit.change.email",
    password: "audit.change.password",
}

const PROFILE_FIELD_KEYS: Record<string, TranslationKey> = {
    name: "audit.field.name",
    email: "audit.field.email",
    details: "audit.field.details",
    username: "audit.field.username",
    avatar: "audit.field.avatar",
}

const SETTING_KEYS: Record<string, TranslationKey> = {
    requireEmailVerification: "audit.setting.requireEmailVerification",
    requireApiKeyForPublic: "audit.setting.requireApiKeyForPublic",
    requireEmailChangeCode: "audit.setting.requireEmailChangeCode",
    requirePasswordChangeCode: "audit.setting.requirePasswordChangeCode",
    homeHoverPreview: "audit.setting.homeHoverPreview",
    encodeWorkerConcurrency: "audit.setting.encodeWorkerConcurrency",
    thumbnailWorkerConcurrency: "audit.setting.thumbnailWorkerConcurrency",
    maxUploadSizeMb: "audit.setting.maxUploadSizeMb",
}

const WORKSPACE_ROLE_ACTIONS = new Set([
    "workspace.member_role",
    "workspace.invite_create",
    "workspace.invite_accept",
])

/** Picks the sentence for an event; some actions read differently depending on what changed. */
function sentenceKey(row: AuditLogEntry, meta: Record<string, unknown>, style: EventStyle | null): TranslationKey {
    switch (row.action) {
        case "admin.user_role_change":
            return meta.transferred === true ? "audit.event.admin.user_role_transfer" : "audit.event.admin.user_role_change"
        case "profile.privacy_change":
            if (meta.isPrivate === true) return row.isSelf ? "audit.event.profile.private.self" : "audit.event.profile.private"
            return row.isSelf ? "audit.event.profile.public.self" : "audit.event.profile.public"
        case "profile.two_factor_change":
            return meta.enabled === true ? "audit.event.profile.two_factor_on" : "audit.event.profile.two_factor_off"
        case "admin.smtp_toggle":
            return meta.enabled === true ? "audit.event.admin.smtp_on" : "audit.event.admin.smtp_off"
        case "workspace.invite_create":
            return row.targetName ? "audit.event.workspace.invite_email" : "audit.event.workspace.invite_link"
        case "folder.member_add":
            return meta.role === "ADMIN" ? "audit.event.folder.member_add_admin" : "audit.event.folder.member_add"
        case "folder.member_role":
            return meta.role === "ADMIN" ? "audit.event.folder.member_role_admin" : "audit.event.folder.member_role_member"
    }
    if (!style) return "audit.event.unknown"
    return row.isSelf && style.selfKey ? style.selfKey : style.key
}

function Strong({ children }: { children: ReactNode }) {
    return <span className="font-medium text-foreground">{children}</span>
}

function Muted({ children }: { children: ReactNode }) {
    return <span className="text-muted-foreground">{children}</span>
}

function EventSentence({ row, t }: { row: AuditLogEntry; t: Translate }) {
    const style = eventStyle(row.action)
    const meta = parseMetadata(row.metadata)
    const count = typeof meta.count === "number" ? meta.count : 0
    const role = typeof meta.role === "string" ? meta.role : ""
    const roleKeys = WORKSPACE_ROLE_ACTIONS.has(row.action) ? WORKSPACE_ROLE_KEYS : SITE_ROLE_KEYS
    const visibility = typeof meta.visibility === "string" ? meta.visibility : ""
    const privacyKeys = row.action.startsWith("folder.") ? FOLDER_VISIBILITY_KEYS : VIDEO_VISIBILITY_KEYS

    const actor = row.isSelf ? (
        <Strong>{t("audit.you")}</Strong>
    ) : row.actorName ? (
        <Strong>{row.actorName}</Strong>
    ) : (
        <Muted>{t("audit.deletedAccount")}</Muted>
    )
    let target: ReactNode
    if (row.targetName) target = <Strong>{row.targetName}</Strong>
    else if (row.targetType === "user") target = <Muted>{t("audit.deletedAccount").toLocaleLowerCase()}</Muted>
    else if (row.targetType === "folder") target = <Muted>{t("audit.hiddenFolder")}</Muted>
    else target = <Muted>{t("audit.removedItem")}</Muted>
    const countLabel = BULK_VIDEO_ACTIONS.has(row.action)
        ? t(count === 1 ? "common.videoCount.one" : "common.videoCount.other", { count })
        : t(count === 1 ? "audit.accountCount.one" : "audit.accountCount.other", { count })
    const method = meta.method === "totp" ? t("audit.method.totp") : t("audit.method.email")

    return (
        <>
            {fillTemplate(t(sentenceKey(row, meta, style)), {
                actor,
                target,
                role: <Strong>{roleKeys[role] ? t(roleKeys[role]) : role}</Strong>,
                count: <Strong>{countLabel}</Strong>,
                privacy: <Strong>{privacyKeys[visibility] ? t(privacyKeys[visibility]) : visibility}</Strong>,
                folder: row.folderName ? <Strong>{row.folderName}</Strong> : <Muted>{t("audit.hiddenFolder")}</Muted>,
                method,
                action: row.action,
            })}
        </>
    )
}

function eventDetails(row: AuditLogEntry, view: AuditView, t: Translate, dateFormat: Intl.DateTimeFormat): string[] {
    const meta = parseMetadata(row.metadata)
    const details: string[] = []
    if (row.action === "admin.user_ban") {
        const duration = typeof meta.duration === "string" ? meta.duration : "permanent"
        details.push(t("audit.detail.banLength", { duration: BAN_DURATION_KEYS[duration] ? t(BAN_DURATION_KEYS[duration]) : duration }))
        if (typeof meta.reason === "string" && meta.reason) details.push(t("audit.detail.reason", { reason: meta.reason }))
    }
    if (row.action === "profile.update" && typeof meta.field === "string" && PROFILE_FIELD_KEYS[meta.field]) {
        details.push(t("audit.detail.changed", { fields: t(PROFILE_FIELD_KEYS[meta.field]) }))
    }
    if (row.action === "admin.user_profile_update" && Array.isArray(meta.fields)) {
        const fields = meta.fields
            .filter((field): field is string => typeof field === "string" && field in PROFILE_FIELD_KEYS)
            .map((field) => t(PROFILE_FIELD_KEYS[field]))
        if (fields.length > 0) details.push(t("audit.detail.changed", { fields: fields.join(", ") }))
    }
    if (row.action === "api_key.update" || row.action === "workspace.api_key_update") {
        const expiresAt = typeof meta.expiresAt === "string" ? new Date(meta.expiresAt) : null
        details.push(
            expiresAt && !Number.isNaN(expiresAt.getTime())
                ? t("audit.detail.expires", { date: dateFormat.format(expiresAt) })
                : t("audit.detail.noExpiry"),
        )
        details.push(
            typeof meta.allowedOrigin === "string" && meta.allowedOrigin
                ? t("audit.detail.origin", { origin: meta.allowedOrigin })
                : t("audit.detail.anyOrigin"),
        )
    }
    if (row.action === "admin.queue_retry") {
        const stages = Array.isArray(meta.stages)
            ? meta.stages.filter((stage): stage is string => stage === "ENCODE" || stage === "THUMBNAIL")
            : []
        details.push(
            stages.length > 0
                ? t("audit.detail.retryStages", { stages: stages.map((stage) => t(stage === "ENCODE" ? "audit.stage.encode" : "audit.stage.thumbnail")).join(", ") })
                : t("audit.detail.retryAll"),
        )
    }
    if (row.action === "workspace.create" && meta.reason === "recreated") details.push(t("audit.detail.workspaceRecreated"))
    if ((row.action === "admin.smtp_test" || row.action === "admin.setup_smtp_test") && typeof meta.delivered === "boolean") {
        details.push(t(meta.delivered ? "audit.detail.delivered" : "audit.detail.notDelivered"))
    }
    if ((row.action === "profile.code_sent" || row.action === "profile.code_verified") && typeof meta.purpose === "string" && PURPOSE_KEYS[meta.purpose]) {
        details.push(t("audit.detail.codeFor", { purpose: t(PURPOSE_KEYS[meta.purpose]) }))
    }
    if (row.action === "profile.change_cancelled" && typeof meta.change === "string" && CHANGE_KEYS[meta.change]) {
        details.push(t("audit.detail.change", { change: t(CHANGE_KEYS[meta.change]) }))
    }
    if (row.action === "admin.setup_complete") {
        details.push(t(meta.smtp === true ? "audit.detail.setupSmtp" : "audit.detail.setupNoSmtp"))
    }
    if (row.action === "admin.settings_update" && Array.isArray(meta.changed)) {
        const fields = meta.changed
            .filter((field): field is string => typeof field === "string" && field in SETTING_KEYS)
            .map((field) => t(SETTING_KEYS[field]))
        if (fields.length > 0) details.push(t("audit.detail.changed", { fields: fields.join(", ") }))
    }
    if (row.action === "admin.smtp_update") {
        if (typeof meta.host === "string" && meta.host) details.push(t("audit.detail.smtpServer", { host: meta.host, port: String(meta.port ?? "") }))
        if (meta.passwordChanged === true) details.push(t("audit.detail.smtpPassword"))
    }
    if (row.action === "admin.video_update" && typeof meta.visibility === "string" && meta.visibility !== meta.from) {
        const key = VIDEO_VISIBILITY_KEYS[meta.visibility]
        details.push(t("audit.detail.whoCanWatch", { privacy: key ? t(key) : meta.visibility }))
    }
    if ((row.action === "workspace.update" || row.action === "admin.folder_rename") && typeof meta.from === "string" && meta.from) {
        details.push(t("audit.detail.previousName", { name: meta.from }))
    }
    if (typeof meta.releasedVideos === "number" && meta.releasedVideos > 0) {
        const videos = t(meta.releasedVideos === 1 ? "common.videoCount.one" : "common.videoCount.other", { count: meta.releasedVideos })
        details.push(t("audit.detail.releasedVideos", { videos }))
    }
    if (row.action === "video.visibility_change" && typeof meta.allowedUsers === "number" && meta.allowedUsers > 0) {
        details.push(t("audit.detail.allowedUsers", { count: meta.allowedUsers }))
    }
    if (typeof meta.skipped === "number" && meta.skipped > 0) details.push(t("audit.detail.skipped", { count: meta.skipped }))
    if (view === "admin" && row.workspaceName) details.push(t("audit.detail.workspace", { workspace: row.workspaceName }))
    if (row.ip && row.action.startsWith("auth.")) details.push(t("audit.detail.from", { ip: row.ip }))
    return details
}

/**
 * Day-grouped audit trail. Each event reads as a sentence, and only events that need a second look
 * (failed sign-ins, bans, permanent deletes) carry the destructive tone.
 */
export function AuditTimeline({
    initialPage,
    loadMore,
    view,
}: {
    initialPage: AuditLogPage
    loadMore: (offset: number, scope: ScopeFilter) => Promise<{ error: string } | AuditLogPage>
    view: AuditView
}) {
    const { t, locale } = useI18n()
    const hydrated = useHydrated()
    const [scope, setScope] = useState<ScopeFilter>("ALL")
    const [rows, setRows] = useState<AuditLogEntry[]>(initialPage.rows)
    const [total, setTotal] = useState(initialPage.total)
    const [hasMore, setHasMore] = useState(initialPage.hasMore)
    const [pending, startTransition] = useTransition()

    const intlLocale = locale === "ms" ? "ms-MY" : "en-US"
    const timeFormat = new Intl.DateTimeFormat(intlLocale, { timeZone: hydrated ? undefined : "UTC", hour: "numeric", minute: "2-digit" })
    const dateFormat = new Intl.DateTimeFormat(intlLocale, { timeZone: hydrated ? undefined : "UTC", dateStyle: "medium" })
    const groups = groupByDay(rows, hydrated, intlLocale, t)
    const showScope = view === "admin" && scope === "ALL"

    const onScopeChange = (next: ScopeFilter) => {
        if (next === scope) return
        setScope(next)
        startTransition(async () => {
            const result = await loadMore(0, next)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setRows(result.rows)
            setTotal(result.total)
            setHasMore(result.hasMore)
        })
    }

    const onLoadMore = () => {
        startTransition(async () => {
            const result = await loadMore(rows.length, scope)
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setRows((current) => [...current, ...result.rows])
            setTotal(result.total)
            setHasMore(result.hasMore)
        })
    }

    return (
        <div className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                {view === "admin" ? (
                    <div role="group" aria-label={t("audit.filterLabel")} className="inline-flex rounded-lg bg-muted p-1">
                        {SCOPE_OPTIONS.map((option) => (
                            <button
                                key={option}
                                type="button"
                                aria-pressed={scope === option}
                                disabled={pending}
                                onClick={() => onScopeChange(option)}
                                className={cn(
                                    "h-7 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-wait",
                                    scope === option
                                        ? "bg-background text-foreground shadow-sm"
                                        : "text-muted-foreground hover:text-foreground",
                                )}
                            >
                                {option === "ALL" ? t("audit.scope.all") : t(SCOPE_KEYS[option])}
                            </button>
                        ))}
                    </div>
                ) : null}
                {rows.length > 0 ? (
                    <p className="text-sm tabular-nums text-muted-foreground" aria-live="polite">
                        {t(total === 1 ? "audit.count.one" : "audit.count.other", { count: total })}
                    </p>
                ) : null}
            </div>

            {rows.length === 0 ? (
                <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed px-6 py-10">
                    <History className="size-5 text-muted-foreground" aria-hidden />
                    <p className="text-sm font-medium">{t("audit.emptyTitle")}</p>
                    <p className="max-w-md text-sm text-muted-foreground">{t(EMPTY_KEYS[view])}</p>
                </div>
            ) : (
                <div className={cn("flex flex-col gap-8 transition-opacity", pending && "opacity-60")} aria-busy={pending}>
                    {groups.map((group) => (
                        <section key={group.key} aria-label={group.label}>
                            <h3 className="mb-1 text-sm font-semibold">{group.label}</h3>
                            <ol>
                                {group.rows.map((row) => {
                                    const style = eventStyle(row.action)
                                    const Icon = style?.icon ?? Activity
                                    const details = eventDetails(row, view, t, dateFormat)
                                    return (
                                        <li
                                            key={row.id}
                                            className={cn(
                                                "group grid grid-cols-[3.75rem_2rem_minmax(0,1fr)] gap-x-3 sm:gap-x-4",
                                                showScope && "sm:grid-cols-[4.5rem_2rem_minmax(0,1fr)_auto]",
                                                !showScope && "sm:grid-cols-[4.5rem_2rem_minmax(0,1fr)]",
                                            )}
                                        >
                                            <time
                                                dateTime={row.createdAt}
                                                className="pt-[1.125rem] text-right text-xs leading-5 tabular-nums text-muted-foreground"
                                            >
                                                {timeFormat.format(new Date(row.createdAt))}
                                            </time>
                                            <div className="relative flex justify-center py-3" aria-hidden>
                                                <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border group-first:top-7 group-last:bottom-auto group-last:h-7 group-only:hidden" />
                                                <span
                                                    className={cn(
                                                        "relative flex size-8 items-center justify-center rounded-full border bg-background text-muted-foreground",
                                                        style?.attention && "border-destructive/30 bg-destructive/10 text-destructive",
                                                    )}
                                                >
                                                    <Icon className="size-4" />
                                                </span>
                                            </div>
                                            <div className="min-w-0 py-3 pt-[1.125rem]">
                                                <p className="text-sm leading-5 text-muted-foreground [overflow-wrap:anywhere]">
                                                    <EventSentence row={row} t={t} />
                                                </p>
                                                {details.length > 0 || showScope ? (
                                                    <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">
                                                        {showScope ? <span className="sm:hidden">{t(SCOPE_KEYS[row.scope])}</span> : null}
                                                        {details.map((detail) => (
                                                            <span key={detail}>{detail}</span>
                                                        ))}
                                                    </p>
                                                ) : null}
                                            </div>
                                            {showScope ? (
                                                <span className="hidden pt-[1.125rem] text-xs leading-5 text-muted-foreground sm:block">
                                                    {t(SCOPE_KEYS[row.scope])}
                                                </span>
                                            ) : null}
                                        </li>
                                    )
                                })}
                            </ol>
                        </section>
                    ))}
                </div>
            )}

            {hasMore ? (
                <div>
                    <Button type="button" variant="outline" size="sm" disabled={pending} onClick={onLoadMore}>
                        {pending ? t("audit.loading") : t("audit.loadMore")}
                    </Button>
                </div>
            ) : null}
        </div>
    )
}
