export type EmailStep = "idle" | "verify-current" | "enter-new" | "verify-new"
export type PasswordStep = "idle" | "verify-code" | "choose-password"

export type AccountSettingsView = {
    name: string
    firstName: string
    middleName: string
    lastName: string
    username: string
    image: string | null
    dateOfBirth: string
    usernameNextChangeAt: string | null
    email: string
    emailCodeRequired: boolean
    passwordCodeRequired: boolean
    hasPassword: boolean
    emailStep: EmailStep
    pendingEmail: string | null
    passwordStep: PasswordStep
    totpEnabled: boolean
    emailTwoFactorEnabled: boolean
    isPrivate: boolean
    smtpAvailable: boolean
}
