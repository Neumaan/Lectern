import { useTable } from "@tanstack/react-table";
import { useMemo, useState } from "react";
import {
  DataTableBody,
  DataTableHeader,
  DataTablePagination,
  dataTableFeatures,
  type DataTableColumn,
  type RowRecord,
} from "./data-table-parts.tsx";
import { Input } from "./forms.tsx";
import { useUiLabels } from "./ui-kit.tsx";
import { Table, TableCaption } from "./table.tsx";

export type { DataTableColumn } from "./data-table-parts.tsx";

export type DataTableProps<T extends RowRecord> = {
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  caption: string;
  rowKey?: (row: T) => string;
  searchable?: boolean;
  filterPlaceholder?: string;
  emptyText?: string;
  selectable?: boolean;
  selectedRowKeys?: ReadonlySet<string>;
  onSelectionChange?: (keys: Set<string>) => void;
  pageSize?: number;
};

function formatCellValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function buildDataTableColumns<T extends RowRecord>(columns: readonly DataTableColumn<T>[]) {
  return columns.map((column) => ({
    id: column.key,
    accessorFn: (row: T) => row[column.key],
    header: column.label,
    sortDescFirst: false,
    cell: (info: { getValue: () => unknown; row: { original: T } }) =>
      column.cell !== undefined ? column.cell(info.row.original) : formatCellValue(info.getValue()),
  }));
}

function toggleKey(set: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

function toggleManyKeys(set: ReadonlySet<string>, ids: readonly string[], remove: boolean): Set<string> {
  const next = new Set(set);
  for (const id of ids) {
    if (remove) next.delete(id);
    else next.add(id);
  }
  return next;
}

function useDataTableSelection(
  controlled: ReadonlySet<string> | undefined,
  onChange: ((keys: Set<string>) => void) | undefined,
) {
  const [internal, setInternal] = useState<Set<string>>(() => new Set());
  const selected = controlled ?? internal;
  const commit = (next: Set<string>) => {
    if (controlled === undefined) setInternal(next);
    onChange?.(next);
  };
  return { selected, commit };
}

function filterDataRows<T extends RowRecord>(
  rows: readonly T[],
  columns: readonly DataTableColumn<T>[],
  query: string,
): T[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [...rows];
  return rows.filter((row) =>
    columns.some((column) =>
      String(row[column.key] ?? "")
        .toLowerCase()
        .includes(needle),
    ),
  );
}

function useDataTableView<T extends RowRecord>(props: DataTableProps<T>) {
  const { columns, rows, rowKey, pageSize } = props;
  const [sorting, setSorting] = useState<{ id: string; desc: boolean }[]>(() => {
    const firstKey = columns[0]?.key;
    return firstKey === undefined ? [] : [{ id: firstKey, desc: false }];
  });
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const filteredRows = useMemo(() => filterDataRows(rows, columns, query), [columns, query, rows]);
  const columnDefs = useMemo(() => buildDataTableColumns(columns), [columns]);
  const table = useTable({
    features: dataTableFeatures,
    data: filteredRows,
    columns: columnDefs,
    state: { sorting },
    onSortingChange: setSorting,
    getRowId: (row, index) =>
      rowKey ? rowKey(row) : `${columns.map((column) => String(row[column.key] ?? "")).join("|")}-${index}`,
  });
  const sortedRows = table.getRowModel().rows;
  const paged = pageSize !== undefined && pageSize > 0;
  const totalPages = paged ? Math.max(1, Math.ceil(sortedRows.length / pageSize)) : 1;
  const safePage = Math.min(page, totalPages - 1);
  const visibleRows = paged ? sortedRows.slice(safePage * pageSize, (safePage + 1) * pageSize) : sortedRows;
  return { table, query, setQuery, page: safePage, setPage, totalPages, paged, visibleRows };
}

function DataTableSearchInput({
  filterPlaceholder,
  query,
  onQueryChange,
}: {
  filterPlaceholder: string | undefined;
  query: string;
  onQueryChange: (value: string) => void;
}) {
  const labels = useUiLabels();
  return (
    <Input
      aria-label={filterPlaceholder ?? labels.filterRows}
      className="max-w-xs"
      onChange={(event) => onQueryChange(event.target.value)}
      placeholder={filterPlaceholder ?? labels.filterRows}
      type="search"
      value={query}
    />
  );
}

function buildSelectionConfig(
  selectable: boolean,
  selected: ReadonlySet<string>,
  commit: (keys: Set<string>) => void,
) {
  return selectable ? { selection: { selected, onToggle: (id: string) => commit(toggleKey(selected, id)) } } : {};
}

function DataTableElement<T extends RowRecord>({
  props,
  view,
  selected,
  commit,
}: {
  props: DataTableProps<T>;
  view: ReturnType<typeof useDataTableView<T>>;
  selected: ReadonlySet<string>;
  commit: (keys: Set<string>) => void;
}) {
  const { columns, caption, emptyText, selectable = false } = props;
  const visibleIds = view.visibleRows.map((row) => row.id);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
  return (
    <Table>
      <TableCaption className="sr-only">{caption}</TableCaption>
      <DataTableHeader
        allSelected={allSelected}
        headerGroups={view.table.getHeaderGroups()}
        onToggleAll={() => commit(toggleManyKeys(selected, visibleIds, allSelected))}
        selectable={selectable}
      />
      <DataTableBody
        colCount={columns.length + Number(selectable)}
        rows={view.visibleRows}
        {...(emptyText === undefined ? {} : { emptyText })}
        {...buildSelectionConfig(selectable, selected, commit)}
      />
    </Table>
  );
}

export function DataTable<T extends RowRecord>(props: DataTableProps<T>) {
  const { searchable, filterPlaceholder } = props;
  const { selected, commit } = useDataTableSelection(props.selectedRowKeys, props.onSelectionChange);
  const view = useDataTableView(props);
  const showSearch = searchable === true || filterPlaceholder !== undefined;
  const tableEl = <DataTableElement commit={commit} props={props} selected={selected} view={view} />;
  if (!showSearch && !view.paged) return tableEl;
  return (
    <div className="grid gap-3" data-slot="data-table">
      {showSearch && (
        <DataTableSearchInput
          filterPlaceholder={filterPlaceholder}
          onQueryChange={(value) => {
            view.setQuery(value);
            view.setPage(0);
          }}
          query={view.query}
        />
      )}
      {tableEl}
      {view.paged && (
        <DataTablePagination onPageChange={view.setPage} page={view.page} totalPages={view.totalPages} />
      )}
    </div>
  );
}
