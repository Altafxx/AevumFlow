import { cn } from "@/lib/utils"

export type Total = {
    label: string
    value: string
    detail: string
}

/** Headline figures in one bordered strip: two per row on small screens, one row from `lg`. */
export function TotalsStrip({ totals }: { totals: Total[] }) {
    const columns = totals.length
    return (
        <dl
            className={cn(
                "grid grid-cols-2 overflow-hidden rounded-xl border",
                columns === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4",
            )}
        >
            {totals.map((total, index) => (
                <div
                    key={total.label}
                    className={cn(
                        "flex min-w-0 flex-col gap-1 p-5 sm:p-6",
                        index % 2 === 1 && "border-l",
                        index >= 2 && "border-t lg:border-t-0",
                        index >= 2 && index % 2 === 0 && "lg:border-l",
                        columns === 3 && index === 2 && "col-span-2 lg:col-span-1",
                    )}
                >
                    <dt className="text-sm text-muted-foreground">{total.label}</dt>
                    <dd className="order-first text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">{total.value}</dd>
                    <dd className="mt-1 text-xs text-muted-foreground">{total.detail}</dd>
                </div>
            ))}
        </dl>
    )
}
