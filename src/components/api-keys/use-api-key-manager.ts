"use client"

import { useState, useSyncExternalStore } from "react"
import { toast } from "sonner"
import { useI18n } from "@/components/i18n-provider"
import { activeKeyCount, defaultExpiryDate, toApiKeyWriteInput, type ApiKeyChanges, type CreateApiKeyAction } from "@/components/api-keys/api-key-helpers"
import type { ApiKeyRecord } from "@/lib/api-key"
import { expiryInstantFromDateInput, toDateInputValue } from "@/lib/api-key-expiry"
import { readApiKeyWrite } from "@/lib/schemas/api-key"

const emptySubscribe = () => () => {}

/** Returns today's local date as a date input value on the client, and undefined during server rendering. */
export function useLocalToday() {
    return useSyncExternalStore(emptySubscribe, () => toDateInputValue(new Date()), () => undefined)
}

/** Returns the default expiry date input value on the client, and an empty string during server rendering. */
export function useDefaultExpiryDate() {
    return useSyncExternalStore(emptySubscribe, defaultExpiryDate, () => "")
}

/** Holds an API key manager's key list, create form state, and one-time secret, and creates keys through `createKey`. */
export function useApiKeyManager({
    initialKeys,
    createKey,
    createdMessage,
    createFailedMessage,
}: {
    initialKeys: ApiKeyRecord[]
    createKey: CreateApiKeyAction
    createdMessage: string
    createFailedMessage: string
}) {
    const { t, locale } = useI18n()
    const defaultExpiry = useDefaultExpiryDate()
    const [keys, setKeys] = useState(initialKeys)
    const [name, setName] = useState("")
    const [allowedOrigin, setAllowedOrigin] = useState("")
    const [disableExpiry, setDisableExpiry] = useState(false)
    const [expiresOn, setExpiresOn] = useState<string | null>(null)
    const activeExpiresOn = expiresOn ?? defaultExpiry
    const [secret, setSecret] = useState<string | null>(null)
    const [created, setCreated] = useState<ApiKeyRecord | null>(null)
    const [creating, setCreating] = useState(false)
    const [copied, setCopied] = useState(false)

    const create = async () => {
        const expiresAt = disableExpiry ? null : expiryInstantFromDateInput(activeExpiresOn)
        const parsed = readApiKeyWrite(name, { disableExpiry, expiresAt, allowedOrigin }, undefined, locale)
        if ("error" in parsed) {
            toast.error(parsed.error)
            return
        }
        setCreating(true)
        try {
            const result = await createKey(parsed.name, toApiKeyWriteInput(parsed))
            if ("error" in result) {
                toast.error(result.error)
                return
            }
            setKeys((current) => [result.apiKey, ...current.filter((key) => key.id !== result.apiKey.id)])
            setSecret(result.secret)
            setCreated(result.apiKey)
            setName("")
            setAllowedOrigin("")
            setDisableExpiry(false)
            setExpiresOn(null)
            setCopied(false)
            toast.success(createdMessage)
        } catch {
            toast.error(createFailedMessage)
        } finally {
            setCreating(false)
        }
    }

    const copySecret = async () => {
        if (!secret) return
        try {
            await navigator.clipboard.writeText(secret)
            setCopied(true)
            toast.success(t("workspace.keys.copiedToast"))
            window.setTimeout(() => setCopied(false), 2000)
        } catch {
            toast.error(t("workspace.keys.copyFailed"))
        }
    }

    return {
        keys,
        activeCount: activeKeyCount(keys),
        form: {
            name,
            setName,
            allowedOrigin,
            setAllowedOrigin,
            disableExpiry,
            setDisableExpiry,
            expiresOn: activeExpiresOn,
            setExpiresOn,
            creating,
            create,
        },
        secret,
        created,
        copied,
        copySecret,
        dismissSecret: () => {
            setSecret(null)
            setCreated(null)
        },
        updateKey: (id: string, next: ApiKeyChanges) => {
            setKeys((current) => current.map((item) => item.id === id ? { ...item, ...next } : item))
        },
        removeKey: (id: string) => {
            setKeys((current) => current.filter((item) => item.id !== id))
        },
    }
}

export type ApiKeyCreateFormState = ReturnType<typeof useApiKeyManager>["form"]
