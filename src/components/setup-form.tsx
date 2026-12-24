"use client"
import { ROUTES } from "@/lib/routes"

import { createInitialAdmin, testSetupSmtp } from "@/app/action/setup"
import { useI18n } from "@/components/i18n-provider"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { createPlaceholderThumbnail } from "@/lib/draw-placeholder-thumbnail"
import { HOME_HOVER_OPTIONS, isHomeHoverPreview, type HomeHoverPreview } from "@/lib/hover-preview"
import {
    clampWorkerConcurrency,
    WORKER_CONCURRENCY_MAX,
    WORKER_CONCURRENCY_MIN,
    WORKER_CONCURRENCY_SLIDER_MAX,
} from "@/lib/worker-concurrency"
import { ChevronDown } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState, type FormEvent } from "react"
import { toast } from "sonner"

const STEPS = [
    {
        title: "auth.setup.steps.credentials.title",
        description: "auth.setup.steps.credentials.description",
    },
    {
        title: "auth.setup.steps.communications.title",
        description: "auth.setup.steps.communications.description",
    },
    {
        title: "auth.setup.steps.personalize.title",
        description: "auth.setup.steps.personalize.description",
    },
] as const

/** Renders the 3-step first-run `/setup` wizard for creating the initial super admin, configuring optional SMTP, and setting hover/worker defaults. */
export function SetupForm({
    smtp,
    homeHoverPreview,
    encodeWorkerConcurrency,
    thumbnailWorkerConcurrency,
}: {
    smtp: {
        host: string
        port: number
        secure: boolean
        user: string
        fromName: string
        from: string
        rejectUnauthorized: boolean
        passwordSet: boolean
    }
    homeHoverPreview: HomeHoverPreview
    encodeWorkerConcurrency: number
    thumbnailWorkerConcurrency: number
}) {
    const { t } = useI18n()
    const router = useRouter()
    const [step, setStep] = useState(0)
    const [email, setEmail] = useState("")
    const [password, setPassword] = useState("")
    const [confirmPassword, setConfirmPassword] = useState("")
    const [smtpHost, setSmtpHost] = useState(smtp.host)
    const [smtpPort, setSmtpPort] = useState(String(smtp.port))
    const [smtpSecure, setSmtpSecure] = useState(smtp.secure)
    const [smtpUser, setSmtpUser] = useState(smtp.user)
    const [smtpPassword, setSmtpPassword] = useState("")
    const [smtpFromName, setSmtpFromName] = useState(smtp.fromName)
    const [smtpFrom, setSmtpFrom] = useState(smtp.from)
    const [tlsRejectUnauthorized, setTlsRejectUnauthorized] = useState(smtp.rejectUnauthorized)
    const [hoverPreview, setHoverPreview] = useState<HomeHoverPreview>(homeHoverPreview)
    const [encodeWorkers, setEncodeWorkers] = useState(encodeWorkerConcurrency)
    const [thumbnailWorkers, setThumbnailWorkers] = useState(thumbnailWorkerConcurrency)
    const [showAdvanced, setShowAdvanced] = useState(false)
    const [smtpSkipped, setSmtpSkipped] = useState(false)
    const [recipient, setRecipient] = useState("")
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [isTesting, setIsTesting] = useState(false)

    const selectedHover = HOME_HOVER_OPTIONS.find((option) => option.value === hoverPreview)
    const current = STEPS[step]

    const smtpInput = () => ({
        host: smtpHost,
        port: Number(smtpPort),
        secure: smtpSecure,
        user: smtpUser,
        password: smtpPassword,
        fromName: smtpFromName,
        from: smtpFrom,
        rejectUnauthorized: tlsRejectUnauthorized,
    })

    const credentialsError = () => {
        const normalizedEmail = email.trim().toLowerCase()
        if (!normalizedEmail || !normalizedEmail.includes("@")) return t("auth.setup.invalidEmail")
        if (password.length < 8) return t("auth.setup.passwordShort")
        if (password !== confirmPassword) return t("auth.setup.passwordMismatch")
        return null
    }

    const communicationsError = () => {
        if (!smtpHost.trim() || !smtpFrom.trim()) return t("auth.setup.smtpRequired")
        const port = Number(smtpPort)
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
            return t("auth.setup.smtpPort")
        }
        return null
    }

    const onTest = async () => {
        const error = communicationsError()
        if (error) {
            toast.error(error)
            return
        }

        try {
            setIsTesting(true)
            const result = await testSetupSmtp({ ...smtpInput(), to: recipient })
            if ("error" in result && result.error) {
                toast.error(result.error)
                return
            }
            toast.success(t("auth.setup.testSent", { email: recipient.trim() }))
        } catch {
            toast.error(t("auth.setup.testFailed"))
        } finally {
            setIsTesting(false)
        }
    }

    const finish = async () => {
        const credentialProblem = credentialsError()
        if (credentialProblem) {
            setStep(0)
            toast.error(credentialProblem)
            return
        }

        if (!smtpSkipped) {
            const mailProblem = communicationsError()
            if (mailProblem) {
                setStep(1)
                toast.error(mailProblem)
                return
            }
        }

        try {
            setIsSubmitting(true)
            try {
                await createPlaceholderThumbnail()
            } catch (error) {
                console.error("Could not create the placeholder thumbnail", error)
            }
            const result = await createInitialAdmin({
                email,
                password,
                homeHoverPreview: hoverPreview,
                encodeWorkerConcurrency: encodeWorkers,
                thumbnailWorkerConcurrency: thumbnailWorkers,
                skipSmtp: smtpSkipped,
                smtp: smtpInput(),
            })

            if ("error" in result && result.error) {
                toast.error(result.error)
                return
            }

            toast.success(t("auth.setup.complete"))
            router.push(ROUTES.adminLogin)
        } catch (error) {
            toast.error(error instanceof Error ? error.message : t("auth.setup.finishFailed"))
        } finally {
            setIsSubmitting(false)
        }
    }

    const onSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (isSubmitting || isTesting) return

        if (step === 0) {
            const error = credentialsError()
            if (error) {
                toast.error(error)
                return
            }
            setStep(1)
            return
        }

        if (step === 1) {
            const error = communicationsError()
            if (error) {
                toast.error(error)
                return
            }
            setSmtpSkipped(false)
            setStep(2)
            return
        }

        void finish()
    }

    return (
        <div className="flex w-full max-w-2xl flex-col gap-4">
            <div className="space-y-3">
                <div className="flex items-center justify-between gap-4 text-sm">
                    <p className="font-medium">{t(current.title)}</p>
                    <p className="text-muted-foreground">{t("auth.setup.stepOf", { step: step + 1, total: STEPS.length })}</p>
                </div>
                <Progress value={((step + 1) / STEPS.length) * 100} aria-label={t("auth.setup.progress")} />
                <ol className="grid grid-cols-3 gap-2 text-xs">
                    {STEPS.map((item, index) => (
                        <li
                            key={item.title}
                            className={index === step ? "font-medium text-foreground" : "text-muted-foreground"}
                            aria-current={index === step ? "step" : undefined}
                        >
                            {index + 1}. {t(item.title)}
                        </li>
                    ))}
                </ol>
            </div>

            <Card>
                <CardHeader>
                    <CardTitle>{t(current.title)}</CardTitle>
                    <CardDescription>{t(current.description)}</CardDescription>
                </CardHeader>
                <CardContent>
                    <form onSubmit={onSubmit} className="flex flex-col gap-6">
                        {step === 0 && (
                            <>
                                <div className="flex flex-col gap-2">
                                    <Label htmlFor="email">{t("auth.email")}</Label>
                                    <Input
                                        id="email"
                                        type="email"
                                        autoComplete="email"
                                        value={email}
                                        onChange={(event) => setEmail(event.target.value)}
                                        required
                                    />
                                </div>
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <div className="flex flex-col gap-2">
                                        <Label htmlFor="password">{t("auth.password")}</Label>
                                        <Input
                                            id="password"
                                            type="password"
                                            autoComplete="new-password"
                                            value={password}
                                            onChange={(event) => setPassword(event.target.value)}
                                            required
                                            minLength={8}
                                        />
                                    </div>
                                    <div className="flex flex-col gap-2">
                                        <Label htmlFor="confirm-password">{t("auth.confirmPassword")}</Label>
                                        <Input
                                            id="confirm-password"
                                            type="password"
                                            autoComplete="new-password"
                                            value={confirmPassword}
                                            onChange={(event) => setConfirmPassword(event.target.value)}
                                            required
                                            minLength={8}
                                        />
                                    </div>
                                </div>
                            </>
                        )}

                        {step === 1 && (
                            <>
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <div className="space-y-2 sm:col-span-2">
                                        <Label htmlFor="smtp-host">{t("auth.setup.host")}</Label>
                                        <Input
                                            id="smtp-host"
                                            value={smtpHost}
                                            onChange={(event) => setSmtpHost(event.target.value)}
                                            placeholder="smtp.example.com"
                                            autoComplete="off"
                                            required
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="smtp-port">{t("auth.setup.port")}</Label>
                                        <Input
                                            id="smtp-port"
                                            inputMode="numeric"
                                            value={smtpPort}
                                            onChange={(event) => setSmtpPort(event.target.value)}
                                            placeholder="587"
                                            required
                                        />
                                    </div>
                                    <div className="flex items-center justify-between gap-4 sm:pt-6">
                                        <Label htmlFor="smtp-secure">{t("auth.setup.implicitTls")}</Label>
                                        <Switch id="smtp-secure" checked={smtpSecure} onCheckedChange={setSmtpSecure} />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="smtp-user">{t("auth.setup.username")}</Label>
                                        <Input
                                            id="smtp-user"
                                            value={smtpUser}
                                            onChange={(event) => setSmtpUser(event.target.value)}
                                            autoComplete="off"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="smtp-password">{t("auth.password")}</Label>
                                        <Input
                                            id="smtp-password"
                                            type="password"
                                            value={smtpPassword}
                                            onChange={(event) => setSmtpPassword(event.target.value)}
                                            placeholder={smtp.passwordSet ? t("auth.setup.smtpPasswordSet") : t("auth.setup.smtpPassword")}
                                            autoComplete="new-password"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="smtp-from-name">{t("auth.setup.emailName")}</Label>
                                        <Input
                                            id="smtp-from-name"
                                            value={smtpFromName}
                                            onChange={(event) => setSmtpFromName(event.target.value)}
                                            placeholder="AevumFlow"
                                            autoComplete="off"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="smtp-from">{t("auth.setup.from")}</Label>
                                        <Input
                                            id="smtp-from"
                                            type="email"
                                            value={smtpFrom}
                                            onChange={(event) => setSmtpFrom(event.target.value)}
                                            placeholder="noreply@example.com"
                                            autoComplete="off"
                                            required
                                        />
                                    </div>
                                    <div className="flex items-center justify-between gap-4 sm:col-span-2">
                                        <div className="space-y-1">
                                            <Label htmlFor="smtp-tls">{t("auth.setup.rejectInvalid")}</Label>
                                            <p className="text-sm text-muted-foreground">
                                                {t("auth.setup.rejectInvalidHint")}
                                            </p>
                                        </div>
                                        <Switch
                                            id="smtp-tls"
                                            checked={tlsRejectUnauthorized}
                                            onCheckedChange={setTlsRejectUnauthorized}
                                        />
                                    </div>
                                </div>
                                <div className="flex flex-col gap-3 border-t pt-6 sm:flex-row">
                                    <Input
                                        id="smtp-test-to"
                                        type="email"
                                        value={recipient}
                                        onChange={(event) => setRecipient(event.target.value)}
                                        placeholder={t("auth.setup.testRecipient")}
                                        autoComplete="off"
                                        aria-label={t("auth.setup.testRecipient")}
                                    />
                                    <Button type="button" variant="outline" onClick={onTest} disabled={isTesting || isSubmitting}>
                                        {isTesting ? t("auth.sendingDots") : t("auth.setup.sendTest")}
                                    </Button>
                                </div>
                            </>
                        )}

                        {step === 2 && (
                            <div className="space-y-2">
                                <Label htmlFor="home-hover">{t("auth.setup.hoverStyle")}</Label>
                                <Select
                                    value={hoverPreview}
                                    onValueChange={(value) => {
                                        if (isHomeHoverPreview(value)) setHoverPreview(value)
                                    }}
                                >
                                    <SelectTrigger id="home-hover" className="max-w-sm">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {HOME_HOVER_OPTIONS.map((option) => (
                                            <SelectItem key={option.value} value={option.value}>
                                                {t(`auth.setup.hover.${option.value}.label`)}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <p className="text-sm text-muted-foreground">{selectedHover ? t(`auth.setup.hover.${selectedHover.value}.description`) : null}</p>

                                <div className="border-t pt-4 mt-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowAdvanced((open) => !open)}
                                        className="flex w-full items-center justify-between text-sm font-medium text-foreground hover:text-foreground/80"
                                        aria-expanded={showAdvanced}
                                    >
                                        <span>{t("auth.setup.advanced")}</span>
                                        <ChevronDown
                                            className={`h-4 w-4 transition-transform ${showAdvanced ? "rotate-180" : ""}`}
                                        />
                                    </button>
                                    {showAdvanced && (
                                        <div className="mt-4 space-y-4">
                                            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                                                <div className="space-y-2">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <Label htmlFor="setup-encode-workers">{t("auth.setup.encodeWorkers")}</Label>
                                                        <span className="text-xs text-muted-foreground tabular-nums">
                                                            {t(encodeWorkers === 1 ? "auth.setup.workers.one" : "auth.setup.workers.other", { count: encodeWorkers })}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-3">
                                                        <input
                                                            id="setup-encode-workers"
                                                            type="range"
                                                            min={WORKER_CONCURRENCY_MIN}
                                                            max={WORKER_CONCURRENCY_SLIDER_MAX}
                                                            value={Math.min(encodeWorkers, WORKER_CONCURRENCY_SLIDER_MAX)}
                                                            onChange={(e) => setEncodeWorkers(Number(e.target.value))}
                                                            className="w-full accent-primary cursor-pointer"
                                                        />
                                                        <Input
                                                            aria-label={t("auth.setup.customEncodeWorkers")}
                                                            type="number"
                                                            min={WORKER_CONCURRENCY_MIN}
                                                            max={WORKER_CONCURRENCY_MAX}
                                                            value={encodeWorkers}
                                                            onChange={(e) => {
                                                                const parsed = Number(e.target.value)
                                                                if (Number.isFinite(parsed)) setEncodeWorkers(clampWorkerConcurrency(parsed))
                                                            }}
                                                            className="w-20 tabular-nums"
                                                        />
                                                    </div>
                                                </div>

                                                <div className="space-y-2">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <Label htmlFor="setup-thumbnail-workers">{t("auth.setup.thumbnailWorkers")}</Label>
                                                        <span className="text-xs text-muted-foreground tabular-nums">
                                                            {t(thumbnailWorkers === 1 ? "auth.setup.workers.one" : "auth.setup.workers.other", { count: thumbnailWorkers })}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-3">
                                                        <input
                                                            id="setup-thumbnail-workers"
                                                            type="range"
                                                            min={WORKER_CONCURRENCY_MIN}
                                                            max={WORKER_CONCURRENCY_SLIDER_MAX}
                                                            value={Math.min(thumbnailWorkers, WORKER_CONCURRENCY_SLIDER_MAX)}
                                                            onChange={(e) => setThumbnailWorkers(Number(e.target.value))}
                                                            className="w-full accent-primary cursor-pointer"
                                                        />
                                                        <Input
                                                            aria-label={t("auth.setup.customThumbnailWorkers")}
                                                            type="number"
                                                            min={WORKER_CONCURRENCY_MIN}
                                                            max={WORKER_CONCURRENCY_MAX}
                                                            value={thumbnailWorkers}
                                                            onChange={(e) => {
                                                                const parsed = Number(e.target.value)
                                                                if (Number.isFinite(parsed)) setThumbnailWorkers(clampWorkerConcurrency(parsed))
                                                            }}
                                                            className="w-20 tabular-nums"
                                                        />
                                                    </div>
                                                </div>
                                            </div>
                                            <p className="text-sm text-muted-foreground">
                                                {t("auth.setup.workersHint")}
                                            </p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        <div className="flex items-center justify-between gap-3">
                            {step > 0 ? (
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setStep((value) => value - 1)}
                                    disabled={isSubmitting || isTesting}
                                >
                                    {t("common.back")}
                                </Button>
                            ) : (
                                <span />
                            )}
                            <div className="flex items-center gap-2">
                                {step === 1 && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        onClick={() => {
                                            setSmtpSkipped(true)
                                            setStep(2)
                                        }}
                                        disabled={isSubmitting || isTesting}
                                    >
                                        {t("auth.setup.skip")}
                                    </Button>
                                )}
                                <Button type="submit" disabled={isSubmitting || isTesting}>
                                    {step < 2 ? t("auth.setup.continue") : isSubmitting ? t("auth.setup.finishing") : t("auth.setup.finish")}
                                </Button>
                            </div>
                        </div>
                    </form>
                </CardContent>
            </Card>
        </div>
    )
}
