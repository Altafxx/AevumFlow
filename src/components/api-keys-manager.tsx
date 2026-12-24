"use client"

import { createApiKey, revokeApiKey, updateApiKey } from "@/app/action/api-key"
import { MAX_ACTIVE_API_KEYS } from "@/lib/schemas/api-key"
import type { ApiKeyRecord } from "@/lib/api-key"
import { useI18n } from "@/components/i18n-provider"
import { SettingsSection } from "@/components/settings-section"
import { ApiKeyCreateForm } from "@/components/api-keys/api-key-create-form"
import { ApiKeyEditButton } from "@/components/api-keys/api-key-edit-button"
import { ApiKeyList } from "@/components/api-keys/api-key-list"
import { ApiKeyRevokeButton } from "@/components/api-keys/api-key-revoke-button"
import { ApiKeySecretPanel } from "@/components/api-keys/api-key-secret-panel"
import { useApiKeyManager } from "@/components/api-keys/use-api-key-manager"

/** Renders the `/api-keys` page UI for creating, copying, editing, and revoking personal playback API keys. */
export function ApiKeysManager({ initialKeys }: { initialKeys: ApiKeyRecord[] }) {
    const { t } = useI18n()
    const manager = useApiKeyManager({
        initialKeys,
        createKey: createApiKey,
        createdMessage: t("workspace.keys.created"),
        createFailedMessage: t("workspace.keys.createFailed"),
    })
    const { secret } = manager

    return (
        <div>
            <header className="pb-8">
                <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("workspace.keys.title")}</h1>
                <p className="mt-2 max-w-[62ch] text-muted-foreground">
                    {t("workspace.keys.intro")}
                </p>
                <div className="mt-6 overflow-hidden rounded-lg border bg-muted/40 px-4 py-3 font-mono text-sm text-muted-foreground sm:px-5" aria-label={t("workspace.keys.exampleLabel")}>
                    <p className="truncate">
                        <span>https://…/master.m3u8</span>
                        <span className="font-medium text-foreground">?key={secret ?? "af_your-key"}</span>
                    </p>
                </div>
            </header>

            {secret && (
                <ApiKeySecretPanel
                    secret={secret}
                    created={manager.created}
                    copied={manager.copied}
                    onCopy={() => void manager.copySecret()}
                    onDone={manager.dismissSecret}
                    className="mb-8 space-y-3 rounded-xl border border-[#F5A524]/50 bg-[#F5A524]/5 p-5"
                    warning={t("workspace.keys.personalWarning")}
                    inputLabel={t("workspace.keys.newKey")}
                />
            )}

            <SettingsSection
                title={t("workspace.keys.createTitle")}
                description={t("workspace.keys.createDescription")}
            >
                <ApiKeyCreateForm
                    form={manager.form}
                    ids={{ name: "api-key-name", expiry: "api-key-expiry", origin: "api-key-origin", disableExpiry: "disable-api-key-expiry" }}
                    className="max-w-xl space-y-5"
                    namePlaceholder={t("workspace.keys.namePlaceholder")}
                    endOfDayNote={t("workspace.keys.endOfDay")}
                    originHint={t("workspace.keys.originHint")}
                    stillValidHint={t("workspace.keys.stillValidYouRevoke")}
                    submitLabel={t("workspace.keys.createKey")}
                />
            </SettingsSection>

            <SettingsSection
                title={t("workspace.keys.yourKeys")}
                count={t("workspace.keys.activeCount", { active: manager.activeCount, max: MAX_ACTIVE_API_KEYS })}
                description={t("workspace.keys.yourKeysDescription")}
            >
                <ApiKeyList
                    keys={manager.keys}
                    emptyText={t("workspace.keys.empty")}
                    renderActions={(key) => (
                        <>
                            <ApiKeyEditButton
                                apiKey={key}
                                onSaved={(next) => manager.updateKey(key.id, next)}
                                updateKey={updateApiKey}
                                ids={{ name: `name-${key.id}`, expiry: `expiry-${key.id}`, origin: `origin-${key.id}`, disableExpiry: `disable-expiry-${key.id}` }}
                                title={t("workspace.keys.editTitle")}
                                validUntilHint={t("workspace.keys.validUntilYouRevoke")}
                                updatedMessage={t("workspace.keys.updated")}
                                updateFailedMessage={t("workspace.keys.updateFailed")}
                            />
                            <ApiKeyRevokeButton
                                apiKey={key}
                                onRevoked={() => manager.removeKey(key.id)}
                                revokeKey={revokeApiKey}
                                title={t("workspace.keys.revokeTitle")}
                                revokedMessage={t("workspace.keys.revoked")}
                                revokeFailedMessage={t("workspace.keys.revokeFailed")}
                            />
                        </>
                    )}
                />
            </SettingsSection>
        </div>
    )
}
