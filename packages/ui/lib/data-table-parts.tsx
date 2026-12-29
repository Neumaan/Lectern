import { formatCopy } from "@acme/config";
import {
  createSortedRowModel,
  flexRender,
  rowSortingFeature,
  sortFn_alphanumeric,
  tableFeatures,
  type Header,
  type HeaderGroup,
  type Row,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { ReactNode } from "react";
import { usePageCount, useUiLabels } from "./ui-kit.tsx";
import { Button } from "./button.tsx";
import { Checkbox } from "./choices.tsx";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "./table.tsx";

export const dataTableFeatures = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { alphanumeric: sortFn_alphanumeric },
});

export type DataTableFeatures = typeof dataTableFeatures;

export type RowRecord = Record<string, string | number>;

export type DataTableColumn<T> = {
  key: keyof T & string;
  label: string;
  cell?: (row: T) => ReactNode;
};

function sortStateToAria(sorted: false | "asc" | "desc"): "ascending" | "descending" | "none" {
  if (sorted === "asc") return "ascending";
  if (sorted === "desc") return "descending";
  return "none";
}

function SortIcon({ sorted }: { sorted: false | "asc" | "desc" }) {
  if (sorted === "asc") return <ArrowUp aria-hidden="true" className="size-3.5 shrink-0" />;
  if (sorted === "desc") return <ArrowDown aria-hidden="true" className="size-3.5 shrink-0" />;
  return <ArrowUpDown aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />;
}

function DataTableHeaderCell<T extends RowRecord>({ header }: { header: Header<DataTableFeatures, T> }) {
  const sorted = header.column.getIsSorted();
  const label = typeof header.column.columnDef.header === "string" ? header.column.columnDef.header : header.id;
  return (
    <TableHead aria-label={label} aria-sort={sortStateToAria(sorted)}>
      <Button
        className="-ms-3"
        onClick={header.column.getToggleSortingHandler()}
        size="sm"
        type="button"
        variant="ghost"
      >
        {flexRender(header.column.columnDef.header, header.getContext())}
        <SortIcon sorted={sorted} />
      </Button>
    </TableHead>
  );
}

export function DataTableHeader<T extends RowRecord>({
  headerGroups,
  selectable,
  allSelected,
  onToggleAll,
}: {
  headerGroups: readonly HeaderGroup<DataTableFeatures, T>[];
  selectable: boolean;
  allSelected: boolean;
  onToggleAll: () => void;
}) {
  const labels = useUiLabels();
  return (
    <TableHeader>
      {headerGroups.map((group) => (
        <TableRow key={group.id}>
          {selectable && (
            <TableHead className="w-10">
              <Checkbox aria-label={labels.selectAllRows} checked={allSelected} onCheckedChange={onToggleAll} />
            </TableHead>
          )}
          {group.headers.map((header) => (
            <DataTableHeaderCell key={header.id} header={header} />
          ))}
        </TableRow>
      ))}
    </TableHeader>
  );
}

function DataTableRow<T extends RowRecord>({
  row,
  selection,
}: {
  row: Row<DataTableFeatures, T>;
  selection?: { selected: ReadonlySet<string>; onToggle: (id: string) => void };
}) {
  const labels = useUiLabels();
  const isSelected = selection?.selected.has(row.id) ?? false;
  return (
    <TableRow data-state={isSelected ? "selected" : undefined}>
      {selection !== undefined && (
        <TableCell className="w-10">
          <Checkbox
            aria-label={formatCopy(labels.selectRow, { row: row.id })}
            checked={isSelected}
            onCheckedChange={() => selection.onToggle(row.id)}
          />
        </TableCell>
      )}
      {row.getAllCells().map((cell) => (
        <TableCell key={cell.id} className="tabular-nums">
          {flexRender(cell.column.columnDef.cell, cell.getContext())}
        </TableCell>
      ))}
    </TableRow>
  );
}

export function DataTableBody<T extends RowRecord>({
  rows,
  colCount,
  emptyText,
  selection,
}: {
  rows: readonly Row<DataTableFeatures, T>[];
  colCount: number;
  emptyText?: string;
  selection?: { selected: ReadonlySet<string>; onToggle: (id: string) => void };
}) {
  if (rows.length === 0 && emptyText !== undefined && colCount > 0) {
    return (
      <TableBody>
        <TableRow>
          <TableCell className="py-6 text-center text-sm text-muted-foreground" colSpan={colCount}>
            {emptyText}
          </TableCell>
        </TableRow>
      </TableBody>
    );
  }
  return (
    <TableBody>
      {rows.map((row) => (
        <DataTableRow key={row.id} row={row} {...(selection === undefined ? {} : { selection })} />
      ))}
    </TableBody>
  );
}

export function DataTablePagination({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (next: number) => void;
}) {
  const labels = useUiLabels();
  const pageCount = usePageCount(page + 1, totalPages);
  return (
    <div
      className="flex items-center justify-between gap-2 text-xs text-muted-foreground"
      data-slot="data-table-pagination"
    >
      <span className="tabular-nums">{pageCount}</span>
      <div className="flex gap-2">
        <Button
          disabled={page <= 0}
          onClick={() => onPageChange(page - 1)}
          size="xs"
          type="button"
          variant="outline"
        >
          {labels.previous}
        </Button>
        <Button
          disabled={page >= totalPages - 1}
          onClick={() => onPageChange(page + 1)}
          size="xs"
          type="button"
          variant="outline"
        >
          {labels.next}
        </Button>
      </div>
    </div>
  );
}
