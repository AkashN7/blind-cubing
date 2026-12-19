import type { ColumnDef } from "@tanstack/react-table";
import {
  BookOpenCheck,
  CalendarClock,
  CircleCheck,
  CircleHelp,
  Gauge,
  Timer,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FilterBuilder } from "@/components/FilterBuilder";
import { AlgorithmSolveDetailsDialog } from "@/components/AlgorithmSolveDetailsDialog";
import type { PieceType } from "@/db/database";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import type { AlgorithmVerificationState } from "@/lib/algorithms/algorithm-verification-state";
import {
  STATS_ALGORITHM_ATTEMPT_FILTERS,
  STATS_ALGORITHM_PERFORMANCE_FILTERS,
  type ActiveFilter,
} from "@/lib/filters/filter-definitions";
import {
  buildAlgorithmActivity,
  buildAlgorithmAttemptRows,
  buildAlgorithmPerformanceRows,
  buildAlgorithmStatusBreakdown,
  buildAlgorithmVerificationBreakdown,
  summarizeAlgorithmAttempts,
  summarizeAlgorithms,
  type AlgorithmAttemptRow,
  type AlgorithmPerformanceRow,
} from "@/lib/stats/algorithm-analytics";
import {
  formatDateTime,
  formatPercent,
  percentChange,
} from "@/lib/stats/format";
import {
  filterAlgorithmAttemptRows,
  filterAlgorithmPerformanceRows,
} from "@/lib/stats/stats-filters";
import {
  filterByRange,
  filterByWindow,
  previousTimeWindow,
  type StatsRange,
} from "@/lib/stats/time-range";
import type { CsvColumn } from "@/lib/stats/csv-export";
import { formatDuration } from "@/lib/timer/solve-stats";
import { cn } from "@/lib/utils";
import type { StatsData } from "./stats-data";
import {
  Badge,
  ChartCard,
  EmptyStateWithTrainerLink,
  MetricCard,
  ProgressBar,
  SectionHeading,
} from "./StatsUi";
import { StatsDataTable } from "./StatsDataTable";
import { AlgorithmActivityChart } from "./StatsCharts";

function formatMs(value: number | null): string {
  return value === null ? "--" : formatDuration(value);
}

function verificationTone(
  state: AlgorithmVerificationState,
): "success" | "danger" | "warning" | "neutral" {
  if (state === "valid") return "success";
  if (state === "invalid") return "danger";
  if (state === "unverified") return "warning";
  return "neutral";
}

function pieceLabel(pieceType: PieceType | null): string {
  return pieceType === "corner" ? "Corner" : pieceType === "edge" ? "Edge" : "--";
}

export function AlgorithmsTab({
  data,
  range,
  now,
}: {
  data: StatsData;
  range: StatsRange;
  now: number;
}) {
  const [performanceFilters, setPerformanceFilters] = useState<ActiveFilter[]>(
    [],
  );
  const [attemptFilters, setAttemptFilters] = useState<ActiveFilter[]>([]);
  const [selectedAttempt, setSelectedAttempt] =
    useState<AlgorithmAttemptRow | null>(null);

  const rangeAttempts = filterByRange(
    data.algorithmAttempts,
    range,
    now,
  );
  const previousWindow = previousTimeWindow(range, now);
  const previousAttempts = previousWindow
    ? filterByWindow(data.algorithmAttempts, previousWindow)
    : [];
  const summary = summarizeAlgorithmAttempts(rangeAttempts);
  const previousSummary = summarizeAlgorithmAttempts(previousAttempts);
  const snapshot = summarizeAlgorithms(data.algorithms, now);
  const statusRows = buildAlgorithmStatusBreakdown(data.algorithms);
  const verificationRows = buildAlgorithmVerificationBreakdown(data.algorithms);
  const activity = buildAlgorithmActivity(data.algorithmAttempts, range, now);
  const performanceRows = buildAlgorithmPerformanceRows(
    data.algorithms,
    data.algorithmAttempts,
    range,
    now,
  );
  const attemptRows = buildAlgorithmAttemptRows(
    rangeAttempts,
    data.algorithms,
  );

  const filteredPerformance = filterAlgorithmPerformanceRows(
    performanceRows,
    performanceFilters,
  );
  const filteredAttempts = filterAlgorithmAttemptRows(
    attemptRows,
    attemptFilters,
  );

  const performanceColumns = useMemo<
    ColumnDef<AlgorithmPerformanceRow, unknown>[]
  >(
    () => [
      {
        id: "target",
        accessorFn: (row) =>
          `${row.algorithm.target} ${row.algorithm.algorithm} ${row.algorithm.buffer}`,
        header: "Algorithm",
        cell: ({ row }) => (
          <div className="truncate" title={`${row.original.algorithm.target}: ${row.original.algorithm.algorithm}`}>
            <span className="font-mono text-xs font-semibold">
              {row.original.algorithm.target}
            </span>
            <span className="ml-2 font-mono text-xs text-muted-foreground truncate">
              {row.original.algorithm.algorithm}
            </span>
          </div>
        ),
      },
      {
        id: "methodPiece",
        accessorFn: (row) =>
          `${METHOD_LABELS[row.algorithm.method]} ${pieceLabel(row.algorithm.pieceType)}`,
        header: "Method / Piece",
        size: 130,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">
              {METHOD_LABELS[row.original.algorithm.method]}
            </span>{" "}
            · {pieceLabel(row.original.algorithm.pieceType)}
          </span>
        ),
      },
      {
        accessorKey: "attempts",
        header: "Attempts",
        size: 85,
        cell: ({ row }) => <span className="tabular-nums">{row.original.attempts}</span>,
      },
      {
        accessorKey: "cleanAverageMs",
        header: "Clean avg",
        size: 100,
        cell: ({ row }) => <span className="tabular-nums">{formatMs(row.original.cleanAverageMs)}</span>,
      },
      {
        accessorKey: "bestMs",
        header: "Best",
        size: 90,
        cell: ({ row }) => <span className="tabular-nums">{formatMs(row.original.bestMs)}</span>,
      },
      {
        accessorKey: "hintRate",
        header: "Hint rate",
        size: 90,
        cell: ({ row }) => <span className="tabular-nums">{formatPercent(row.original.hintRate)}</span>,
      },
      {
        accessorKey: "verification",
        header: "Verification",
        size: 110,
        cell: ({ row }) => (
          <Badge tone={verificationTone(row.original.verification)}>
            {row.original.verification}
          </Badge>
        ),
      },
    ],
    [],
  );

  const attemptColumns = useMemo<
    ColumnDef<AlgorithmAttemptRow, unknown>[]
  >(
    () => [
      {
        accessorKey: "timestamp",
        header: "Date",
        size: 140,
        cell: ({ row }) => <span className="tabular-nums">{formatDateTime(row.original.timestamp)}</span>,
      },
      {
        accessorKey: "algorithmTarget",
        header: "Target",
        cell: ({ row }) => (
          <div className="truncate" title={row.original.algorithm ? `${row.original.algorithmTarget} (${row.original.algorithm.algorithm})` : row.original.algorithmTarget}>
            <span className="font-mono text-xs font-semibold">
              {row.original.algorithmTarget}
            </span>
            {row.original.algorithm && (
              <span className="ml-2 font-mono text-xs text-muted-foreground truncate">
                {row.original.algorithm.algorithm}
              </span>
            )}
          </div>
        ),
      },
      {
        id: "methodPiece",
        accessorFn: (row) =>
          row.method
            ? `${METHOD_LABELS[row.method]} ${pieceLabel(row.pieceType)}`
            : "Deleted",
        header: "Method / Piece",
        size: 130,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {row.original.method ? (
              <>
                <span className="font-medium text-foreground">
                  {METHOD_LABELS[row.original.method]}
                </span>{" "}
                · {pieceLabel(row.original.pieceType)}
              </>
            ) : (
              "Deleted"
            )}
          </span>
        ),
      },
      {
        accessorKey: "effectiveMs",
        header: "Time",
        size: 120,
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5 font-mono">
            <span className={cn(row.original.dnf ? "text-rose-600 dark:text-rose-400 font-medium" : "font-medium")}>
              {row.original.dnf ? "DNF" : formatDuration(row.original.effectiveMs)}
            </span>
            {row.original.hintUsed && (
              <Badge tone="warning" className="text-[10px] px-1 py-0">
                Hint
              </Badge>
            )}
          </div>
        ),
      },
      {
        id: "actions",
        header: "",
        size: 60,
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setSelectedAttempt(row.original)}
          >
            View
          </Button>
        ),
      },
    ],
    [],
  );

  const performanceExportColumns = useMemo<
    CsvColumn<AlgorithmPerformanceRow>[]
  >(
    () => [
      { header: "Target", accessor: (row) => row.algorithm.target },
      { header: "Algorithm", accessor: (row) => row.algorithm.algorithm },
      {
        header: "Method",
        accessor: (row) => METHOD_LABELS[row.algorithm.method],
      },
      {
        header: "Piece",
        accessor: (row) => pieceLabel(row.algorithm.pieceType),
      },
      { header: "Buffer", accessor: (row) => row.algorithm.buffer },
      { header: "Attempts", accessor: (row) => row.attempts },
      { header: "Clean attempts", accessor: (row) => row.cleanAttempts },
      { header: "Hinted attempts", accessor: (row) => row.hintedAttempts },
      { header: "Clean average (ms)", accessor: (row) => row.cleanAverageMs ?? "" },
      { header: "Best (ms)", accessor: (row) => row.bestMs ?? "" },
      {
        header: "Hint rate",
        accessor: (row) =>
          row.hintRate === null ? "" : formatPercent(row.hintRate, 1),
      },
      { header: "Verification", accessor: (row) => row.verification },
    ],
    [],
  );

  const attemptExportColumns = useMemo<CsvColumn<AlgorithmAttemptRow>[]>(
    () => [
      {
        header: "Date",
        accessor: (row) => new Date(row.timestamp).toISOString(),
      },
      { header: "Target", accessor: (row) => row.algorithmTarget },
      {
        header: "Algorithm",
        accessor: (row) => row.algorithm?.algorithm ?? "",
      },
      {
        header: "Method",
        accessor: (row) => (row.method ? METHOD_LABELS[row.method] : ""),
      },
      {
        header: "Piece",
        accessor: (row) => (row.pieceType ? pieceLabel(row.pieceType) : ""),
      },
      {
        header: "Time (ms)",
        accessor: (row) => (row.dnf ? "DNF" : row.effectiveMs),
      },
      {
        header: "Outcome",
        accessor: (row) =>
          row.dnf ? "DNF" : row.hintUsed ? "Hinted" : "Clean",
      },
      {
        header: "Hint used",
        accessor: (row) => (row.hintUsed ? "yes" : "no"),
      },
    ],
    [],
  );

  if (data.algorithms.length === 0 && data.algorithmAttempts.length === 0) {
    return (
      <ChartCard
        title="No algorithm data yet"
        description="Create algorithms and train them to unlock analytics."
      >
        <EmptyStateWithTrainerLink
          message="Algorithm statistics will appear after your first attempt."
          icon={BookOpenCheck}
          to="/algorithms/train"
          actionLabel="Open algorithm trainer"
        />
      </ChartCard>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Attempts in range"
          value={String(summary.total)}
          delta={percentChange(summary.total, previousSummary.total)}
          deltaLabel="vs previous period"
          icon={Timer}
          sampleCount={summary.total}
          hint={`${summary.clean} clean · ${summary.hinted} hinted`}
        />
        <MetricCard
          label="Clean mean"
          value={formatMs(summary.cleanAverageMs)}
          delta={percentChange(
            summary.cleanAverageMs,
            previousSummary.cleanAverageMs,
          )}
          deltaLabel="vs previous period"
          lowerIsBetter
          icon={Gauge}
          sampleCount={summary.clean}
          tooltip="Mean completion time across clean attempts in this range; hinted attempts are excluded."
          hint={`Median ${formatMs(summary.medianMs)}`}
        />
        <MetricCard
          label="Best clean time"
          value={formatMs(summary.bestMs)}
          delta={percentChange(summary.bestMs, previousSummary.bestMs)}
          deltaLabel="vs previous period"
          lowerIsBetter
          icon={CircleCheck}
          sampleCount={summary.clean}
          tooltip="Fastest clean attempt in this range; hinted attempts are excluded."
          hint={`${summary.uniqueAlgorithms} algorithms attempted`}
        />
        <MetricCard
          label="Hint rate"
          value={formatPercent(summary.hintRate)}
          icon={CircleHelp}
          sampleCount={summary.total}
          metricKey="hintRate"
          hint={`${summary.hinted} of ${summary.total} attempts`}
        />
        <MetricCard
          label="Due now"
          value={String(snapshot.dueNow)}
          icon={CalendarClock}
          hint={`${snapshot.dueSoon} due within 7 days`}
        />
        <MetricCard
          label="Mastered"
          value={formatPercent(snapshot.masteredRate)}
          hint={`${snapshot.newCount} new algorithms`}
        />
        <MetricCard
          label="Verification issues"
          value={String(snapshot.invalid + snapshot.unverified)}
          hint={`${snapshot.invalid} invalid · ${snapshot.unverified} unverified`}
        />
        <MetricCard
          label="DNF attempts"
          value={String(summary.dnfCount)}
          sampleCount={summary.total}
          tooltip="Algorithm attempts marked DNF in this range."
          hint={`${formatPercent(summary.dnfCount / Math.max(1, summary.total))} of attempts`}
        />
      </div>

      <ChartCard
        title="Attempt activity"
        description="Clean attempts and hint-assisted attempts by period."
      >
        {activity.points.some((point) => point.attempts > 0) ? (
          <AlgorithmActivityChart points={activity.points} />
        ) : (
          <EmptyStateWithTrainerLink
            message="No algorithm attempts in this range."
            icon={BookOpenCheck}
            to="/algorithms/train"
            actionLabel="Open algorithm trainer"
          />
        )}
      </ChartCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col justify-between">
          <div>
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm">Review status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 p-4 pt-2">
              {statusRows.map((row) => (
                <div key={row.status} className="space-y-1">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span>{row.label}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {row.count}
                    </span>
                  </div>
                  <ProgressBar
                    value={
                      snapshot.total > 0 ? row.count / snapshot.total : null
                    }
                  />
                </div>
              ))}
            </CardContent>
          </div>
        </Card>
        <Card className="flex flex-col justify-between">
          <div>
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm">Verification</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 p-4 pt-2">
              {verificationRows.map((row) => (
                <div key={row.state} className="space-y-1">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span>{row.label}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {row.count}
                    </span>
                  </div>
                  <ProgressBar
                    value={
                      snapshot.total > 0 ? row.count / snapshot.total : null
                    }
                  />
                </div>
              ))}
            </CardContent>
          </div>
        </Card>
      </div>

      <div className="space-y-3">
        <SectionHeading
          title="Algorithm performance"
          description="Range attempts and clean execution times. Hint-assisted attempts never affect clean averages."
        />

        <StatsDataTable
          data={filteredPerformance}
          columns={performanceColumns}
          initialSorting={[{ id: "attempts", desc: true }]}
          emptyMessage="No algorithms match these filters."
          tableHeight="h-[400px]"
          totalCount={performanceRows.length}
          exportConfig={{
            filename: "algorithm-performance",
            columns: performanceExportColumns,
          }}
          toolbar={
            <FilterBuilder
              availableFilters={STATS_ALGORITHM_PERFORMANCE_FILTERS}
              value={performanceFilters}
              onChange={setPerformanceFilters}
              placeholder="Add filter"
            />
          }
        />
      </div>

      <div className="space-y-3">
        <SectionHeading
          title="Recent attempts"
          description="Filterable attempt log, including attempts linked to deleted algorithms."
        />
        <StatsDataTable
          data={filteredAttempts}
          columns={attemptColumns}
          initialSorting={[{ id: "timestamp", desc: true }]}
          emptyMessage="No attempts match these filters."
          tableHeight="h-[400px]"
          totalCount={attemptRows.length}
          exportConfig={{
            filename: "algorithm-attempts",
            columns: attemptExportColumns,
          }}
          onRowClick={(row) => setSelectedAttempt(row)}
          toolbar={
            <FilterBuilder
              availableFilters={STATS_ALGORITHM_ATTEMPT_FILTERS}
              value={attemptFilters}
              onChange={setAttemptFilters}
              placeholder="Add filter"
            />
          }
        />
      </div>

      <AlgorithmSolveDetailsDialog
        solve={selectedAttempt?.solve ?? null}
        algorithm={selectedAttempt?.algorithm ?? null}
        open={selectedAttempt !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedAttempt(null);
        }}
        readOnly
      />
    </div>
  );
}
