export type EmailStep = "idle" | "verify-current" | "enter-new" | "verify-new"
export type PasswordStep = "idle" | "verify-code" | "choose-password"

export type AccountSettingsView = {
    name: string
    email: string
    smtpEnabled: boolean
    hasPassword: boolean
    emailStep: EmailStep
    pendingEmail: string | null
    passwordStep: PasswordStep
}
