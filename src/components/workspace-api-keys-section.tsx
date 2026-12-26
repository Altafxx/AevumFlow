"use client"

import { createWorkspaceApiKey, revokeWorkspaceApiKey, updateWorkspaceApiKey } from "@/app/action/api-key"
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

/** Renders the Workspace API keys settings section on `/workspace` for Owners and Admins to create, edit, and revoke shared playback keys. */
export function WorkspaceApiKeysSection({
    workspaceName,
    initialKeys,
}: {
    workspaceName: string
    initialKeys: ApiKeyRecord[]
}) {
    const { t } = useI18n()
    const manager = useApiKeyManager({
        initialKeys,
        createKey: createWorkspaceApiKey,
        createdMessage: t("workspace.wsKeys.created"),
        createFailedMessage: t("workspace.wsKeys.createFailed"),
    })
    const { secret } = manager

    return (
        <SettingsSection
            title={t("workspace.wsKeys.title")}
            count={t("workspace.keys.activeCount", { active: manager.activeCount, max: MAX_ACTIVE_API_KEYS })}
            description={t("workspace.wsKeys.description", { workspace: workspaceName })}
        >
            <div className="space-y-6">
                {secret && (
                    <ApiKeySecretPanel
                        secret={secret}
                        created={manager.created}
                        copied={manager.copied}
                        onCopy={() => void manager.copySecret()}
                        onDone={manager.dismissSecret}
                        className="space-y-3 rounded-xl border border-[#F5A524]/50 bg-[#F5A524]/5 p-5"
                        warning={t("workspace.wsKeys.anyone", { workspace: workspaceName })}
                        inputLabel={t("workspace.wsKeys.newKey")}
                    />
                )}

                <ApiKeyCreateForm
                    form={manager.form}
                    ids={{ name: "workspace-api-key-name", expiry: "workspace-api-key-expiry", origin: "workspace-api-key-origin", disableExpiry: "workspace-disable-api-key-expiry" }}
                    className="max-w-xl space-y-4"
                    namePlaceholder={t("workspace.wsKeys.namePlaceholder")}
                    originHint={t("workspace.wsKeys.originHint")}
                    stillValidHint={t("workspace.wsKeys.stillValid")}
                    submitLabel={t("workspace.wsKeys.create")}
                />

                <ApiKeyList
                    keys={manager.keys}
                    emptyText={t("workspace.wsKeys.empty")}
                    renderActions={(key) => (
                        <>
                            <ApiKeyEditButton
                                apiKey={key}
                                onSaved={(next) => manager.updateKey(key.id, next)}
                                updateKey={updateWorkspaceApiKey}
                                ids={{ name: `ws-key-name-${key.id}`, expiry: `ws-key-expiry-${key.id}`, origin: `ws-key-origin-${key.id}`, disableExpiry: `ws-disable-expiry-${key.id}` }}
                                title={t("workspace.wsKeys.editTitle")}
                                validUntilHint={t("workspace.wsKeys.validUntilRevoked")}
                                updatedMessage={t("workspace.wsKeys.updated")}
                                updateFailedMessage={t("workspace.wsKeys.updateFailed")}
                            />
                            <ApiKeyRevokeButton
                                apiKey={key}
                                onRevoked={() => manager.removeKey(key.id)}
                                revokeKey={revokeWorkspaceApiKey}
                                title={t("workspace.wsKeys.revokeTitle")}
                                revokedMessage={t("workspace.wsKeys.revoked")}
                                revokeFailedMessage={t("workspace.wsKeys.revokeFailed")}
                            />
                        </>
                    )}
                />
            </div>
        </SettingsSection>
    )
}
