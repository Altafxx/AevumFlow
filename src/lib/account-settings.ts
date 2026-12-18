export type EmailStep = "idle" | "verify-current" | "enter-new" | "verify-new"
export type PasswordStep = "idle" | "verify-code" | "choose-password"

export type AccountSettingsView = {
    name: string
    email: string
    emailCodeRequired: boolean
    passwordCodeRequired: boolean
    hasPassword: boolean
    emailStep: EmailStep
    pendingEmail: string | null
    passwordStep: PasswordStep
}
