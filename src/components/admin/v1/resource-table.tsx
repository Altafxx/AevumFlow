"use client"

import { useId, useState, useTransition, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import {
    createColumnHelper,
    createPaginatedRowModel,
    createSortedRowModel,
    rowPaginationFeature,
    rowSortingFeature,
    tableFeatures,
    useTable,
    type ColumnDef,
    type PaginationState,
    type SortingState,
} from "@tanstack/react-table"
import type { LucideIcon } from "lucide-react"
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
    Empty,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from "@/components/ui/empty"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { useI18n } from "@/components/i18n-provider"
import { SelectBox } from "./bulk-selection"

const PAGE_SIZES = [10, 25, 50, 100] as const

const features = tableFeatures({
    rowPaginationFeature,
    rowSortingFeature,
    paginatedRowModel: createPaginatedRowModel(),
    sortedRowModel: createSortedRowModel(),
    sortFns: {
        value: (rowA, rowB, columnId) => compareSortValues(rowA.getValue(columnId), rowB.getValue(columnId)),
    },
})

type DataTableFeatures = typeof features

export type ColumnSort = {
    id: string
    desc: boolean
}

type ColumnMeta = {
    className?: string
}

export type ResourceColumn<Row> = {
    id: string
    header: string
    className?: string
    cell: (row: Row) => ReactNode
    sortValue?: (row: Row) => string | number | null
}

/** Renders an icon button that triggers `router.refresh()` with a spinning indicator while pending. */
export function RefreshTableButton() {
    const { t } = useI18n()
    const router = useRouter()
    const [pending, startTransition] = useTransition()

    return (
        <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8 shrink-0"
            aria-label={t("admin.table.refresh")}
            onClick={() => startTransition(() => router.refresh())}
            disabled={pending}
        >
            <RefreshCw className={pending ? "animate-spin" : undefined} />
        </Button>
    )
}

/** A table with its one-line description and a refresh button, for use inside a tab. */
export function TableSection({ description, children }: { description: ReactNode; children: ReactNode }) {
    return (
        <div className="flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
                <p className="max-w-[75ch] text-sm text-muted-foreground">{description}</p>
                <RefreshTableButton />
            </div>
            {children}
        </div>
    )
}

function compareSortValues(left: unknown, right: unknown) {
    if (typeof left === "number" && typeof right === "number") {
        return left - right
    }
    return String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: "base" })
}

function SortHeading({
    title,
    column,
    sortingCount,
}: {
    title: string
    column: {
        getIsSorted: () => false | "asc" | "desc"
        getSortIndex: () => number
        getToggleSortingHandler: () => ((event: unknown) => void) | undefined
    }
    sortingCount: number
}) {
    const sorted = column.getIsSorted()
    const Icon = sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ArrowUpDown
    return (
        <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-ml-3"
            onClick={(event) => column.getToggleSortingHandler()?.(event)}
        >
            {title}
            <Icon data-icon="inline-end" />
            {sorted && sortingCount > 1 ? <span>{column.getSortIndex() + 1}</span> : null}
        </Button>
    )
}

function columnClassName<Row extends Record<string, unknown>>(column: { columnDef: ColumnDef<DataTableFeatures, Row> }) {
    return (column.columnDef.meta as ColumnMeta | undefined)?.className
}

/** Optional checkbox selection for bulk actions; `canSelect` leaves rows out that no bulk action could change. */
export type RowSelection<Row> = {
    selected: ReadonlySet<string>
    onChange: (next: ReadonlySet<string>) => void
    canSelect?: (row: Row) => boolean
    rowLabel: (row: Row) => string
}

/** Renders a sortable, paginated data table powered by TanStack Table with an empty state fallback, used across admin and statistics tabs. */
export function ResourceTableV1<Row extends Record<string, unknown>>({
    rows,
    columns,
    empty,
    getRowKey,
    initialSorting = [],
    selection,
}: {
    rows: Row[]
    columns: ResourceColumn<Row>[]
    empty: {
        title: string
        description: string
        icon: LucideIcon
    }
    getRowKey: (row: Row) => string | number
    initialSorting?: ColumnSort[]
    selection?: RowSelection<Row>
}) {
    const { t } = useI18n()
    const pageSizeId = useId()
    const [sorting, setSorting] = useState<SortingState>(initialSorting)
    const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 })
    const helper = createColumnHelper<DataTableFeatures, Row>()
    const columnDefs = columns.map((column) => {
        const meta: ColumnMeta = { className: column.className }
        if (!column.sortValue) {
            return helper.display({
                id: column.id,
                header: column.header,
                cell: (info) => column.cell(info.row.original),
                enableSorting: false,
                meta,
            })
        }
        const sortValue = column.sortValue
        return helper.accessor((row) => {
            const value = sortValue(row)
            return value == null || value === "" ? undefined : value
        }, {
            id: column.id,
            header: ({ column: tableColumn }) => (
                <SortHeading title={column.header} column={tableColumn} sortingCount={sorting.length} />
            ),
            cell: (info) => column.cell(info.row.original),
            sortFn: "value",
            sortUndefined: "last",
            meta,
        })
    })
    if (selection) {
        const selectable = (row: Row) => selection.canSelect?.(row) ?? true
        const toggle = (keys: string[], on: boolean) => {
            const next = new Set(selection.selected)
            for (const key of keys) {
                if (on) next.add(key)
                else next.delete(key)
            }
            selection.onChange(next)
        }
        columnDefs.unshift(helper.display({
            id: "select",
            header: () => {
                const keys = table.getRowModel().rows.filter((row) => selectable(row.original)).map((row) => row.id)
                const picked = keys.filter((key) => selection.selected.has(key)).length
                return (
                    <SelectBox
                        checked={keys.length > 0 && picked === keys.length}
                        indeterminate={picked > 0}
                        disabled={keys.length === 0}
                        label={t("admin.bulk.selectPage")}
                        onChange={(on) => toggle(keys, on)}
                    />
                )
            },
            cell: (info) => (
                <SelectBox
                    checked={selection.selected.has(info.row.id)}
                    disabled={!selectable(info.row.original)}
                    label={t("admin.bulk.selectRow", { name: selection.rowLabel(info.row.original) })}
                    onChange={(on) => toggle([info.row.id], on)}
                />
            ),
            enableSorting: false,
            meta: { className: "w-10 pr-0" },
        }) as (typeof columnDefs)[number])
    }
    const table = useTable({
        features,
        data: rows,
        columns: columnDefs as ColumnDef<DataTableFeatures, Row>[],
        getRowId: (row) => String(getRowKey(row)),
        state: { sorting, pagination },
        onSortingChange: setSorting,
        onPaginationChange: setPagination,
        enableMultiSort: true,
        enableSortingRemoval: true,
    })

    if (rows.length === 0) {
        const Icon = empty.icon
        return (
            <Empty className="border">
                <EmptyHeader>
                    <EmptyMedia variant="icon">
                        <Icon />
                    </EmptyMedia>
                    <EmptyTitle>{empty.title}</EmptyTitle>
                    <EmptyDescription>{empty.description}</EmptyDescription>
                </EmptyHeader>
            </Empty>
        )
    }

    const pageCount = Math.max(table.getPageCount(), 1)
    const pageIndex = table.state.pagination.pageIndex

    return (
        <div className="flex flex-col gap-4">
            <Table>
                <TableHeader>
                    {table.getHeaderGroups().map((headerGroup) => (
                        <TableRow key={headerGroup.id}>
                            {headerGroup.headers.map((header) => {
                                const sorted = header.column.getIsSorted()
                                return (
                                    <TableHead
                                        key={header.id}
                                        className={columnClassName(header.column)}
                                        aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : header.column.getCanSort() ? "none" : undefined}
                                    >
                                        {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                                    </TableHead>
                                )
                            })}
                        </TableRow>
                    ))}
                </TableHeader>
                <TableBody>
                    {table.getRowModel().rows.map((row) => (
                        <TableRow key={row.id} data-state={selection?.selected.has(row.id) ? "selected" : undefined}>
                            {row.getAllCells().map((cell) => (
                                <TableCell key={cell.id} className={cn(columnClassName(cell.column))} suppressHydrationWarning>
                                    <table.FlexRender cell={cell} />
                                </TableCell>
                            ))}
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-muted-foreground">
                    {t("admin.table.sortHint")}
                </p>
                <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-2">
                        <Label htmlFor={pageSizeId}>{t("admin.table.rowsPerPage")}</Label>
                        <Select
                            value={`${table.state.pagination.pageSize}`}
                            onValueChange={(value) => table.setPageSize(Number(value))}
                        >
                            <SelectTrigger id={pageSizeId} className="w-20">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent side="top">
                                <SelectGroup>
                                    {PAGE_SIZES.map((pageSize) => (
                                        <SelectItem key={pageSize} value={`${pageSize}`}>
                                            {pageSize}
                                        </SelectItem>
                                    ))}
                                </SelectGroup>
                            </SelectContent>
                        </Select>
                    </div>
                    <p className="text-sm font-medium">
                        {t("admin.table.pageOf", { page: pageIndex + 1, count: pageCount })}
                    </p>
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="hidden size-8 lg:inline-flex"
                            onClick={() => table.setPageIndex(0)}
                            disabled={!table.getCanPreviousPage()}
                        >
                            <span className="sr-only">{t("admin.table.firstPage")}</span>
                            <ChevronsLeft />
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="size-8"
                            onClick={() => table.previousPage()}
                            disabled={!table.getCanPreviousPage()}
                        >
                            <span className="sr-only">{t("admin.table.previousPage")}</span>
                            <ChevronLeft />
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="size-8"
                            onClick={() => table.nextPage()}
                            disabled={!table.getCanNextPage()}
                        >
                            <span className="sr-only">{t("admin.table.nextPage")}</span>
                            <ChevronRight />
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="hidden size-8 lg:inline-flex"
                            onClick={() => table.setPageIndex(pageCount - 1)}
                            disabled={!table.getCanNextPage()}
                        >
                            <span className="sr-only">{t("admin.table.lastPage")}</span>
                            <ChevronsRight />
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    )
}
