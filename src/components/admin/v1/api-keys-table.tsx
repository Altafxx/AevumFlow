import { KeyRound } from "lucide-react"
import { displayName, formatCreatedAt } from "./format"
import { ResourceTableV1 } from "./resource-table"
import type { AdminApiKey } from "./types"

export function ApiKeysTableV1({ apiKeys }: { apiKeys: AdminApiKey[] }) {
    return (
        <ResourceTableV1
            rows={apiKeys}
            getRowKey={(key) => key.id}
            empty={{
                title: "No API keys",
                description: "Keys created by accounts will show up here.",
                icon: KeyRound,
            }}
            columns={[
                {
                    id: "name",
                    header: "Name",
                    cell: (key) => <span className="font-medium">{key.name}</span>,
                },
                {
                    id: "prefix",
                    header: "Key",
                    cell: (key) => <span className="font-mono text-muted-foreground">{key.prefix}…</span>,
                },
                {
                    id: "owner",
                    header: "Owner",
                    cell: (key) => displayName(key.ownerName),
                },
                {
                    id: "uses",
                    header: "Uses",
                    cell: (key) => key.useCount.toLocaleString(),
                },
                {
                    id: "last",
                    header: "Last used",
                    className: "whitespace-nowrap",
                    cell: (key) => key.lastUsedAt ? formatCreatedAt(key.lastUsedAt) : "Never",
                },
                {
                    id: "status",
                    header: "Status",
                    cell: (key) => key.revokedAt ? "Revoked" : "Active",
                },
            ]}
        />
    )
}
