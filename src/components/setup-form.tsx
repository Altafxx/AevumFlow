"use client"
import { ROUTES } from "@/lib/routes"

import { createInitialAdmin, testSetupSmtp } from "@/app/action/setup"
import { useI18n } from "@/components/i18n-provider"
import { SetupCredentialsStep } from "@/components/setup/setup-credentials-step"
import {
    communicationsErrorKey,
    credentialsErrorKey,
    STEPS,
    toSmtpInput,
    type SetupSmtpValues,
} from "@/components/setup/setup-helpers"
import { SetupPersonalizeStep } from "@/components/setup/setup-personalize-step"
import { SetupSmtpStep } from "@/components/setup/setup-smtp-step"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { createPlaceholderThumbnail } from "@/lib/draw-placeholder-thumbnail"
import type { HomeHoverPreview } from "@/lib/hover-preview"
import { useRouter } from "next/navigation"
import { useState, type FormEvent } from "react"
import { toast } from "sonner"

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
    const [smtpValues, setSmtpValues] = useState<SetupSmtpValues>({
        host: smtp.host,
        port: String(smtp.port),
        secure: smtp.secure,
        user: smtp.user,
        password: "",
        fromName: smtp.fromName,
        from: smtp.from,
        rejectUnauthorized: smtp.rejectUnauthorized,
    })
    const [hoverPreview, setHoverPreview] = useState<HomeHoverPreview>(homeHoverPreview)
    const [encodeWorkers, setEncodeWorkers] = useState(encodeWorkerConcurrency)
    const [thumbnailWorkers, setThumbnailWorkers] = useState(thumbnailWorkerConcurrency)
    const [showAdvanced, setShowAdvanced] = useState(false)
    const [smtpSkipped, setSmtpSkipped] = useState(false)
    const [recipient, setRecipient] = useState("")
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [isTesting, setIsTesting] = useState(false)

    const current = STEPS[step]

    /** Returns the translated credentials validation error, or null when the first step is valid. */
    const credentialsError = () => {
        const key = credentialsErrorKey(email, password, confirmPassword)
        return key ? t(key) : null
    }

    /** Returns the translated SMTP validation error, or null when the second step is valid. */
    const communicationsError = () => {
        const key = communicationsErrorKey(smtpValues.host, smtpValues.from, smtpValues.port)
        return key ? t(key) : null
    }

    /** Validates the SMTP fields and sends a test email to the entered recipient, toasting the outcome. */
    const onTest = async () => {
        const error = communicationsError()
        if (error) {
            toast.error(error)
            return
        }

        try {
            setIsTesting(true)
            const result = await testSetupSmtp({ ...toSmtpInput(smtpValues), to: recipient })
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

    /** Revalidates earlier steps, creates the super admin with the chosen settings, and sends the user to admin sign-in. */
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
                smtp: toSmtpInput(smtpValues),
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

    /** Advances to the next step after validating the current one, or finishes setup on the last step. */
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
                            <SetupCredentialsStep
                                email={email}
                                password={password}
                                confirmPassword={confirmPassword}
                                onEmailChange={setEmail}
                                onPasswordChange={setPassword}
                                onConfirmPasswordChange={setConfirmPassword}
                            />
                        )}

                        {step === 1 && (
                            <SetupSmtpStep
                                values={smtpValues}
                                onChange={(patch) => setSmtpValues((values) => ({ ...values, ...patch }))}
                                passwordSet={smtp.passwordSet}
                                recipient={recipient}
                                onRecipientChange={setRecipient}
                                onTest={onTest}
                                isTesting={isTesting}
                                testDisabled={isTesting || isSubmitting}
                            />
                        )}

                        {step === 2 && (
                            <SetupPersonalizeStep
                                hoverPreview={hoverPreview}
                                onHoverPreviewChange={setHoverPreview}
                                showAdvanced={showAdvanced}
                                onToggleAdvanced={() => setShowAdvanced((open) => !open)}
                                encodeWorkers={encodeWorkers}
                                onEncodeWorkersChange={setEncodeWorkers}
                                thumbnailWorkers={thumbnailWorkers}
                                onThumbnailWorkersChange={setThumbnailWorkers}
                            />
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
