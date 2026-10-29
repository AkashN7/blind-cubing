import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowUpDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function StatsDataTable<TData>({
  data,
  columns,
  emptyMessage = "No matching rows.",
  initialSorting = [],
  toolbar,
  minWidth = "min-w-full",
  tableHeight = "h-[400px]",
  totalCount,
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
}) {
  const [sorting, setSorting] = useState<SortingState>(initialSorting);

  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const shownCount = data.length;
  const isFiltered = totalCount !== undefined && totalCount !== shownCount;

  return (
    <div className="space-y-3">
      {toolbar && (
        <div className="flex flex-wrap items-start gap-2">{toolbar}</div>
      )}

      <div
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
                  return (
                    <th
                      key={header.id}
                      scope="col"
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
            {table.getRowModel().rows.length > 0 ? (
              table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  className="transition-colors hover:bg-muted/30"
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
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))
            ) : (
              <tr>
                <td
                  colSpan={columns.length}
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
