import { translate, type TranslationKey } from "@/lib/i18n/messages"

export type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string

/** English translator used as the default by helpers shared with workers or client code, which cannot read the request locale. */
export const translateEnglish: Translate = (key, params) => translate("en", key, params)
