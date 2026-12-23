import type { ColumnDef } from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { AlgorithmSolveDetailsDialog } from "@/components/AlgorithmSolveDetailsDialog";
import { FilterBuilder } from "@/components/FilterBuilder";
import { Button } from "@/components/ui/button";
import {
  STATS_ALGORITHM_LOG_FILTERS,
  type ActiveFilter,
} from "@/lib/filters/filter-definitions";
import {
  buildAlgorithmLogRows,
  type AlgorithmLogRow,
} from "@/lib/stats/algorithm-analytics";
import type { CsvColumn } from "@/lib/stats/csv-export";
import { formatDateTime } from "@/lib/stats/format";
import { filterAlgorithmLogRows } from "@/lib/stats/stats-filters";
import { formatDuration } from "@/lib/timer/solve-stats";
import { cn } from "@/lib/utils";
import { StatsDataTable } from "../StatsDataTable";
import { Badge, ChartCard } from "../StatsUi";
import { verificationTone, type AlgSubtabProps } from "./alg-shared";

function outcomeTone(
  row: AlgorithmLogRow,
): "success" | "danger" | "warning" | "neutral" {
  if (row.outcome === "success") return "success";
  if (row.outcome === "fail") return "danger";
  if (row.outcome === "revealed" || row.hintUsed) return "warning";
  return "neutral";
}

export function AlgLogSubtab({
  data,
  attempts,
}: AlgSubtabProps) {
  const [logFilters, setLogFilters] = useState<ActiveFilter[]>([]);
  const [selectedRow, setSelectedRow] = useState<AlgorithmLogRow | null>(null);

  const rows = useMemo(
    () => buildAlgorithmLogRows(attempts, data.algorithms, data.sessions),
    [attempts, data.algorithms, data.sessions],
  );
  const filteredRows = useMemo(
    () => filterAlgorithmLogRows(rows, logFilters),
    [logFilters, rows],
  );

  const columns = useMemo<ColumnDef<AlgorithmLogRow, unknown>[]>(
    () => [
      {
        accessorKey: "timestamp",
        header: "Timestamp",
        size: 155,
        cell: ({ row }) => (
          <span className="tabular-nums text-xs">
            {formatDateTime(row.original.timestamp)}
          </span>
        ),
      },
      {
        accessorKey: "target",
        header: "Target",
        size: 85,
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold">
            {row.original.target}
          </span>
        ),
      },
      {
        id: "algorithm",
        accessorFn: (row) => `${row.algorithmText} ${row.algorithmSource}`,
        header: "Algorithm",
        size: 240,
        cell: ({ row }) => {
          const { algorithmSource, algorithmText } = row.original;
          if (algorithmSource === "deleted") {
            return (
              <span className="text-xs italic text-muted-foreground">
                Deleted
              </span>
            );
          }
          return (
            <div className="min-w-0">
              <span
                className="block truncate font-mono text-xs"
                title={algorithmText}
              >
                {algorithmText}
              </span>
              <div className="mt-0.5">
                <Badge
                  tone={algorithmSource === "snapshot" ? "info" : "neutral"}
                  className="px-1.5 py-0 text-[10px]"
                >
                  {algorithmSource === "snapshot" ? "Snapshot" : "Current"}
                </Badge>
              </div>
            </div>
          );
        },
      },
      {
        id: "verification",
        accessorFn: (row) => row.verificationLabel,
        header: "Verification",
        size: 115,
        cell: ({ row }) => (
          <Badge tone={verificationTone(row.original.verification)}>
            {row.original.verificationLabel}
          </Badge>
        ),
      },
      {
        id: "outcome",
        accessorFn: (row) => row.outcomeLabel,
        header: "Outcome",
        size: 165,
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-1">
            <Badge tone={outcomeTone(row.original)}>
              {row.original.outcomeLabel}
            </Badge>
            {row.original.dnf && <Badge tone="danger">DNF</Badge>}
          </div>
        ),
      },
      {
        id: "durationMs",
        accessorFn: (row) => row.durationMs ?? -1,
        header: "Duration",
        size: 100,
        cell: ({ row }) => (
          <span
            className={cn(
              "tabular-nums",
              row.original.durationMs === null && "text-muted-foreground",
              row.original.dnf &&
                row.original.durationMs !== null &&
                "font-medium text-rose-600 dark:text-rose-400",
            )}
          >
            {row.original.durationMs === null
              ? "--"
              : formatDuration(row.original.durationMs)}
          </span>
        ),
      },
      {
        id: "session",
        accessorFn: (row) => row.sessionName,
        header: "Session",
        size: 160,
        cell: ({ row }) => (
          <span
            className="block truncate text-xs"
            title={row.original.sessionName}
          >
            {row.original.sessionName}
          </span>
        ),
      },
      {
        id: "actions",
        header: "",
        size: 70,
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={(event) => {
              event.stopPropagation();
              setSelectedRow(row.original);
            }}
          >
            View
          </Button>
        ),
      },
    ],
    [],
  );

  const exportColumns = useMemo<CsvColumn<AlgorithmLogRow>[]>(
    () => [
      {
        header: "Timestamp",
        accessor: (row) => new Date(row.timestamp).toISOString(),
      },
      { header: "Target", accessor: (row) => row.target },
      { header: "Algorithm", accessor: (row) => row.algorithmText },
      { header: "Algorithm source", accessor: (row) => row.algorithmSource },
      { header: "Verification", accessor: (row) => row.verificationLabel },
      { header: "Outcome", accessor: (row) => row.outcomeLabel },
      { header: "Hint used", accessor: (row) => (row.hintUsed ? "yes" : "no") },
      { header: "DNF", accessor: (row) => (row.dnf ? "yes" : "no") },
      {
        header: "Duration (ms)",
        accessor: (row) =>
          row.durationMs === null
            ? ""
            : Number.isFinite(row.durationMs)
              ? row.durationMs
              : "DNF",
      },
      { header: "Session", accessor: (row) => row.sessionName },
      {
        header: "Interval before (days)",
        accessor: (row) => row.intervalBefore ?? "",
      },
    ],
    [],
  );

  return (
    <>
      <ChartCard
        title="Attempt log"
        description="Every algorithm attempt in the current range and global filters. Rows without a captured outcome show Unassisted (legacy); hint-only 0 ms attempts show --. Snapshots preserve the algorithm text used at attempt time."
        sampleCount={rows.length}
      >
        <StatsDataTable
          data={filteredRows}
          columns={columns}
          initialSorting={[{ id: "timestamp", desc: true }]}
          emptyMessage="No algorithm attempts match these filters."
          tableHeight="h-[460px]"
          minWidth="min-w-[1260px]"
          totalCount={rows.length}
          exportConfig={{
            filename: "algorithm-attempts",
            columns: exportColumns,
          }}
          onRowClick={(row) => setSelectedRow(row)}
          toolbar={
            <FilterBuilder
              availableFilters={STATS_ALGORITHM_LOG_FILTERS}
              value={logFilters}
              onChange={setLogFilters}
              placeholder="Filter attempts"
            />
          }
        />
      </ChartCard>

      <AlgorithmSolveDetailsDialog
        solve={selectedRow?.solve ?? null}
        algorithm={selectedRow?.algorithm ?? null}
        open={selectedRow !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedRow(null);
        }}
        readOnly
      />
    </>
  );
}
