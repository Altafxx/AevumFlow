import type { ReactNode } from "react"
import type { LucideIcon } from "lucide-react"
import {
    Empty,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from "@/components/ui/empty"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"

type Column<Row> = {
    id: string
    header: string
    className?: string
    cell: (row: Row) => ReactNode
}

export function ResourceTableV1<Row>({
    rows,
    columns,
    empty,
    getRowKey,
}: {
    rows: Row[]
    columns: Column<Row>[]
    empty: {
        title: string
        description: string
        icon: LucideIcon
    }
    getRowKey: (row: Row) => string | number
}) {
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

    return (
        <Table>
            <TableHeader>
                <TableRow>
                    {columns.map((column) => (
                        <TableHead key={column.id} className={column.className}>
                            {column.header}
                        </TableHead>
                    ))}
                </TableRow>
            </TableHeader>
            <TableBody>
                {rows.map((row) => (
                    <TableRow key={getRowKey(row)}>
                        {columns.map((column) => (
                            <TableCell key={column.id} className={column.className}>
                                {column.cell(row)}
                            </TableCell>
                        ))}
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    )
}
