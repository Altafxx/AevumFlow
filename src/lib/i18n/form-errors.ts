import { formEn } from "@/lib/i18n/locales/areas/form"
import { translate, type Locale, type TranslationKey } from "@/lib/i18n/messages"

type Matcher = { key: TranslationKey; pattern: RegExp; tokens: string[] }

const matchers: Matcher[] = (Object.entries(formEn) as [TranslationKey, string][]).map(([key, template]) => {
    const tokens: string[] = []
    const source = template
        .split(/(\{\w+\})/)
        .map((part) => {
            const token = /^\{(\w+)\}$/.exec(part)
            if (token) {
                tokens.push(token[1])
                return "(.+?)"
            }
            return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        })
        .join("")
    return { key, pattern: new RegExp(`^${source}$`), tokens }
})

/** Translates an English form-rule message from the shared schemas into `locale`, returning it unchanged when it is not a known rule. */
export function localizeFormError(message: string, locale: Locale): string {
    if (locale === "en") return message
    for (const { key, pattern, tokens } of matchers) {
        const match = pattern.exec(message)
        if (!match) continue
        const params = Object.fromEntries(tokens.map((token, index) => [token, match[index + 1]]))
        return translate(locale, key, params)
    }
    return message
}
