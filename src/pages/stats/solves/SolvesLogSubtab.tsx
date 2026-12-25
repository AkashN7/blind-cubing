import type { ColumnDef } from "@tanstack/react-table";
import { Activity, Clock3, History, Timer } from "lucide-react";
import { useMemo, useState } from "react";
import { FilterBuilder } from "@/components/FilterBuilder";
import { Button } from "@/components/ui/button";
import type { Solve } from "@/db/database";
import {
  STATS_TIMER_SOLVE_FILTERS,
  type ActiveFilter,
} from "@/lib/filters/filter-definitions";
import type { CsvColumn } from "@/lib/stats/csv-export";
import { formatPercent } from "@/lib/stats/format";
import { filterTimerSolveRows } from "@/lib/stats/stats-filters";
import {
  buildTimerSolveRows,
  classifyTimerMode,
  type TimerSolveRow,
} from "@/lib/stats/timer-analytics";
import { formatDuration } from "@/lib/timer/solve-stats";
import { cn } from "@/lib/utils";
import { TimerSolveDetailsDialog } from "@/pages/timer/TimerSolveDetailsDialog";
import { buildCountCompare, buildRateCompare } from "../compare-helpers";
import { ChartCard, EmptyStateWithTrainerLink, MetricCard } from "../StatsUi";
import { StatsDataTable } from "../StatsDataTable";
import {
  formatDateTime,
  formatMs,
  hasCapturedSplit,
  type SolvesSubtabProps,
} from "./solves-shared";

function summarizeSolveCoverage(solves: readonly Solve[]) {
  let singleCount = 0;
  let multiCount = 0;
  let capturedSplitCount = 0;
  let dnfCount = 0;

  for (const solve of solves) {
    if (classifyTimerMode(solve) === "single") {
      singleCount += 1;
    } else {
      multiCount += 1;
      if (hasCapturedSplit(solve)) capturedSplitCount += 1;
    }
    if (solve.penalty === "DNF") dnfCount += 1;
  }

  return {
    singleCount,
    multiCount,
    capturedSplitCount,
    missingSplits: multiCount - capturedSplitCount,
    dnfCount,
    dnfRate: solves.length > 0 ? dnfCount / solves.length : null,
  };
}

export function SolvesLogSubtab({
  data,
  solves,
  compareSolves,
  compareLabel,
}: SolvesSubtabProps) {
  const [solveFilters, setSolveFilters] = useState<ActiveFilter[]>([]);
  const [selectedSolve, setSelectedSolve] = useState<Solve | null>(null);

  const rows = useMemo(
    () => buildTimerSolveRows(solves, data.sessions),
    [data.sessions, solves],
  );
  const filteredRows = useMemo(
    () => filterTimerSolveRows(rows, solveFilters),
    [rows, solveFilters],
  );

  const coverage = useMemo(() => summarizeSolveCoverage(solves), [solves]);
  const compareCoverage = useMemo(
    () => (compareSolves ? summarizeSolveCoverage(compareSolves) : null),
    [compareSolves],
  );

  const solveColumns = useMemo<ColumnDef<TimerSolveRow, unknown>[]>(
    () => [
      {
        accessorKey: "timestamp",
        header: "Date",
        size: 150,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatDateTime(row.original.timestamp)}
          </span>
        ),
      },
      {
        accessorKey: "effectiveMs",
        header: "Time",
        size: 130,
        cell: ({ row }) => {
          const penalty = row.original.solve.penalty;
          return (
            <span
              className={cn(
                "font-mono font-medium",
                row.original.dnf && "text-rose-600 dark:text-rose-400",
                penalty === "+2" && "text-amber-600 dark:text-amber-400",
              )}
            >
              {row.original.dnf
                ? "DNF"
                : penalty === "+2"
                  ? `${formatDuration(row.original.effectiveMs)} (+2)`
                  : formatDuration(row.original.effectiveMs)}
            </span>
          );
        },
      },
      {
        accessorKey: "mode",
        header: "Mode",
        size: 110,
        cell: ({ row }) => (
          <span className="text-xs">
            {row.original.mode === "multi" ? "Multi-phase" : "Single-phase"}
          </span>
        ),
      },
      {
        accessorKey: "memoTimeMs",
        header: "Memo",
        size: 100,
        cell: ({ row }) => (
          <span className="font-mono text-xs">
            {formatMs(row.original.memoTimeMs)}
          </span>
        ),
      },
      {
        accessorKey: "execTimeMs",
        header: "Execution",
        size: 100,
        cell: ({ row }) => (
          <span className="font-mono text-xs">
            {formatMs(row.original.execTimeMs)}
          </span>
        ),
      },
      {
        accessorKey: "sessionName",
        header: "Session",
        cell: ({ row }) => (
          <span className="block truncate" title={row.original.sessionName}>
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
            onClick={() => setSelectedSolve(row.original.solve)}
          >
            View
          </Button>
        ),
      },
    ],
    [],
  );

  const exportColumns = useMemo<CsvColumn<TimerSolveRow>[]>(
    () => [
      {
        header: "Date",
        accessor: (row) => new Date(row.timestamp).toISOString(),
      },
      {
        header: "Time (ms)",
        accessor: (row) => (row.dnf ? "DNF" : row.effectiveMs),
      },
      { header: "Penalty", accessor: (row) => row.solve.penalty },
      { header: "Mode", accessor: (row) => row.mode },
      { header: "Memo (ms)", accessor: (row) => row.memoTimeMs ?? "" },
      { header: "Execution (ms)", accessor: (row) => row.execTimeMs ?? "" },
      { header: "Session", accessor: (row) => row.sessionName },
      { header: "Notes", accessor: (row) => row.solve.notes ?? "" },
      { header: "Scramble", accessor: (row) => row.solve.scramble ?? "" },
    ],
    [],
  );

  if (solves.length === 0 && (!compareSolves || compareSolves.length === 0)) {
    return (
      <ChartCard
        title="No solves in this range"
        description="Record a timer solve or choose another range to inspect the solve log."
      >
        <EmptyStateWithTrainerLink
          message="No timer solves match the current range and mode."
          icon={Timer}
          to="/timer"
          actionLabel="Open timer"
        />
      </ChartCard>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Single-phase solves"
          value={String(coverage.singleCount)}
          icon={Activity}
          hint="Timer solves without memo / execution splits"
          compare={
            compareCoverage && compareSolves
              ? buildCountCompare(
                  coverage.singleCount,
                  compareCoverage.singleCount,
                  solves.length,
                  compareSolves.length,
                  { baselineLabel: compareLabel },
                )
              : undefined
          }
        />
        <MetricCard
          label="Multi-phase solves"
          value={String(coverage.multiCount)}
          icon={History}
          hint={`${coverage.capturedSplitCount} with captured memo + execution splits`}
          compare={
            compareCoverage && compareSolves
              ? buildCountCompare(
                  coverage.multiCount,
                  compareCoverage.multiCount,
                  solves.length,
                  compareSolves.length,
                  { baselineLabel: compareLabel },
                )
              : undefined
          }
        />
        <MetricCard
          label="Missing splits"
          value={String(coverage.missingSplits)}
          icon={Clock3}
          hint="Multi-phase solves without both split times"
          compare={
            compareCoverage && compareSolves
              ? buildCountCompare(
                  coverage.missingSplits,
                  compareCoverage.missingSplits,
                  coverage.multiCount,
                  compareCoverage.multiCount,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
        />
        <MetricCard
          label="DNF rate"
          value={formatPercent(coverage.dnfRate, 1)}
          sampleCount={solves.length}
          hint={`${coverage.dnfCount} DNF of ${solves.length} solves`}
          compare={
            compareCoverage && compareSolves
              ? buildRateCompare(
                  coverage.dnfRate,
                  compareCoverage.dnfRate,
                  solves.length,
                  compareSolves.length,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
        />
      </div>

      <ChartCard
        title="Solve log"
        description="Every solve in the current range and mode. Select a row to open read-only solve details."
        sampleCount={solves.length}
      >
        <StatsDataTable
          data={filteredRows}
          columns={solveColumns}
          initialSorting={[{ id: "timestamp", desc: true }]}
          emptyMessage="No solves match these filters."
          tableHeight="h-[420px]"
          totalCount={rows.length}
          exportConfig={{
            filename: "timer-solve-log",
            columns: exportColumns,
          }}
          onRowClick={(row) => setSelectedSolve(row.solve)}
          toolbar={
            <FilterBuilder
              availableFilters={STATS_TIMER_SOLVE_FILTERS}
              value={solveFilters}
              onChange={setSolveFilters}
              placeholder="Filter sessions"
            />
          }
        />
      </ChartCard>

      <TimerSolveDetailsDialog
        solve={selectedSolve}
        onClose={() => setSelectedSolve(null)}
        readOnly
      />
    </div>
  );
}
