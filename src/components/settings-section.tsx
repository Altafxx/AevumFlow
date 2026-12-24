/** Renders a two-column settings section layout with a title, description, optional count, and body content. */
export function SettingsSection({
    title,
    description,
    count,
    tone,
    children,
}: {
    title: string
    description: React.ReactNode
    count?: React.ReactNode
    tone?: "danger"
    children: React.ReactNode
}) {
    return (
        <section className="grid gap-x-10 gap-y-5 border-t py-8 lg:grid-cols-[17rem_minmax(0,1fr)]">
            <div>
                <h2 className={`flex items-baseline gap-2 font-semibold ${tone === "danger" ? "text-destructive" : ""}`}>
                    {title}
                    {count != null ? <span className="text-sm font-normal tabular-nums text-muted-foreground">{count}</span> : null}
                </h2>
                <div className="mt-1 max-w-[50ch] text-sm leading-relaxed text-muted-foreground">{description}</div>
            </div>
            <div className="min-w-0">{children}</div>
        </section>
    )
}
