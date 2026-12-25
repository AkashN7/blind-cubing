import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type Row,
  type SortingState,
} from "@tanstack/react-table";
import {
  useVirtualizer,
  type VirtualItem,
} from "@tanstack/react-virtual";
import { ArrowUpDown, Download } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { exportRowsToCsv, type CsvColumn } from "@/lib/stats/csv-export";
import { cn } from "@/lib/utils";

const VIRTUALIZE_THRESHOLD = 50;
const DEFAULT_ROW_HEIGHT = 40;
const INTERACTIVE_SELECTOR =
  "button, a, input, select, textarea, [role='button']";

export interface StatsDataTableExportConfig<TData> {
  filename: string;
  columns: CsvColumn<TData>[];
}

export function StatsDataTable<TData>({
  data,
  columns,
  emptyMessage = "No matching rows.",
  initialSorting = [],
  toolbar,
  minWidth = "min-w-full",
  tableHeight = "h-[400px]",
  totalCount,
  exportConfig,
  onRowClick,
  rowHeight = DEFAULT_ROW_HEIGHT,
  overscan = 10,
}: {
  data: TData[];
  columns: ColumnDef<TData, unknown>[];
  emptyMessage?: string;
  initialSorting?: SortingState;
  toolbar?: ReactNode;
  minWidth?: string;
  tableHeight?: string;
  /** Unfiltered total to show "X of Y" when filters are active. */
  totalCount?: number;
  /** Adds an "Export CSV" toolbar action for the current filtered, sorted rows. */
  exportConfig?: StatsDataTableExportConfig<TData>;
  /** Optional row-level action for log drilldowns. */
  onRowClick?: (row: TData) => void;
  /** Fixed row height used for virtualization. */
  rowHeight?: number;
  /** Extra rows rendered above and below the viewport when virtualized. */
  overscan?: number;
}) {
  const [sorting, setSorting] = useState<SortingState>(initialSorting);
  const scrollRef = useRef<HTMLDivElement>(null);

  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const rows = table.getRowModel().rows;
  const shouldVirtualize = rows.length > VIRTUALIZE_THRESHOLD;
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => rowHeight,
    overscan,
    initialRect: { width: 800, height: 400 },
  });

  const shownCount = data.length;
  const isFiltered = totalCount !== undefined && totalCount !== shownCount;
  const visibleColumnCount =
    table.getVisibleLeafColumns().length || columns.length;

  const handleExport = () => {
    if (!exportConfig) return;
    exportRowsToCsv(
      exportConfig.filename,
      exportConfig.columns,
      rows.map((row) => row.original),
    );
  };

  const renderRow = (row: Row<TData>, virtualRow?: VirtualItem) => {
    const clickable = Boolean(onRowClick);
    return (
      <tr
        key={row.id}
        data-row-index={row.index}
        style={virtualRow ? { height: rowHeight } : undefined}
        className={cn(
          "transition-colors hover:bg-muted/30",
          clickable && "cursor-pointer focus-visible:bg-muted/40 focus-visible:outline-none",
        )}
        tabIndex={clickable ? 0 : undefined}
        onClick={
          clickable
            ? (event) => {
                const target = event.target as HTMLElement | null;
                if (target?.closest(INTERACTIVE_SELECTOR)) return;
                onRowClick?.(row.original);
              }
            : undefined
        }
        onKeyDown={
          clickable
            ? (event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  const sibling =
                    event.key === "ArrowDown"
                      ? event.currentTarget.nextElementSibling
                      : event.currentTarget.previousElementSibling;
                  if (
                    sibling instanceof HTMLElement &&
                    sibling.hasAttribute("data-row-index")
                  ) {
                    sibling.focus();
                  }
                  return;
                }
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onRowClick?.(row.original);
                }
              }
            : undefined
        }
      >
        {row.getVisibleCells().map((cell) => {
          const size = cell.column.columnDef.size;
          return (
            <td
              key={cell.id}
              style={{
                width: size ? `${size}px` : undefined,
                maxWidth: size ? `${size}px` : undefined,
              }}
              className="h-10 px-3 py-1.5 align-middle truncate"
            >
              {flexRender(cell.column.columnDef.cell, cell.getContext())}
            </td>
          );
        })}
      </tr>
    );
  };

  const virtualItems = shouldVirtualize ? virtualizer.getVirtualItems() : [];
  const paddingTop = virtualItems.length > 0 ? virtualItems[0].start : 0;
  const paddingBottom =
    virtualItems.length > 0
      ? Math.max(
          0,
          virtualizer.getTotalSize() -
            virtualItems[virtualItems.length - 1].end,
        )
      : 0;

  return (
    <div className="space-y-3">
      {(toolbar || exportConfig) && (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-start gap-2">{toolbar}</div>
          {exportConfig && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExport}
            >
              <Download />
              Export CSV
            </Button>
          )}
        </div>
      )}

      <div
        ref={scrollRef}
        className={cn(
          "relative overflow-auto rounded-lg border bg-card [contain:size]",
          tableHeight,
        )}
      >
        <table className={cn("w-full table-fixed border-collapse text-sm", minWidth)}>
          <thead className="sticky top-0 z-10 border-b bg-muted/95 text-left text-xs uppercase tracking-wide text-muted-foreground backdrop-blur shadow-xs">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const size = header.column.columnDef.size;
                  const sorted = header.column.getIsSorted();
                  const ariaSort = header.column.getCanSort()
                    ? sorted === "asc"
                      ? "ascending"
                      : sorted === "desc"
                        ? "descending"
                        : "none"
                    : undefined;
                  return (
                    <th
                      key={header.id}
                      scope="col"
                      aria-sort={ariaSort}
                      style={{
                        width: size ? `${size}px` : undefined,
                        maxWidth: size ? `${size}px` : undefined,
                      }}
                      className="h-10 px-3 py-2 font-medium truncate align-middle"
                    >
                      {header.isPlaceholder ? null : header.column.getCanSort() ? (
                        <button
                          type="button"
                          className={cn(
                            "inline-flex max-w-full items-center gap-1 rounded-sm text-left outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                            header.column.getIsSorted() && "text-foreground font-semibold",
                          )}
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          <span className="truncate">
                            {flexRender(
                              header.column.columnDef.header,
                              header.getContext(),
                            )}
                          </span>
                          <ArrowUpDown className="size-3 shrink-0" />
                        </button>
                      ) : (
                        <span className="truncate">
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                        </span>
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-border/60">
            {rows.length > 0 ? (
              shouldVirtualize ? (
                <>
                  {paddingTop > 0 && (
                    <tr aria-hidden="true" data-virtual-spacer="top">
                      <td
                        colSpan={visibleColumnCount}
                        style={{ height: paddingTop, padding: 0, border: 0 }}
                      />
                    </tr>
                  )}
                  {virtualItems.map((virtualRow) => {
                    const row = rows[virtualRow.index];
                    return row ? renderRow(row, virtualRow) : null;
                  })}
                  {paddingBottom > 0 && (
                    <tr aria-hidden="true" data-virtual-spacer="bottom">
                      <td
                        colSpan={visibleColumnCount}
                        style={{ height: paddingBottom, padding: 0, border: 0 }}
                      />
                    </tr>
                  )}
                </>
              ) : (
                rows.map((row) => renderRow(row))
              )
            ) : (
              <tr>
                <td
                  colSpan={visibleColumnCount}
                  className="h-64 px-3 py-12 text-center text-sm text-muted-foreground"
                >
                  {emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between px-0.5 text-xs text-muted-foreground">
        <span>
          {shownCount === 0
            ? "No entries"
            : isFiltered
              ? `Showing ${shownCount} of ${totalCount} ${totalCount === 1 ? "entry" : "entries"}`
              : `${shownCount} ${shownCount === 1 ? "entry" : "entries"}`}
        </span>
      </div>
    </div>
  );
}
