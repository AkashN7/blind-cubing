import type { ColumnDef } from "@tanstack/react-table";
import { Gauge, Target, Timer, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";
import { FilterBuilder } from "@/components/FilterBuilder";
import type { AlgorithmMethodBufferComparisonRow, AlgorithmPerformanceRowV2 } from "@/lib/stats/algorithm-analytics";
import {
  analyzeAlgorithmLapsesAndAdherence,
  buildAlgorithmDistribution,
  buildAlgorithmPerformanceRowsV2,
  buildAlgorithmRetentionByInterval,
  compareAlgorithmMethodsAndBuffers,
  getAlgorithmVerificationLabel,
  summarizeAlgorithmAttemptsV2,
} from "@/lib/stats/algorithm-analytics";
import type { CsvColumn } from "@/lib/stats/csv-export";
import { formatCount } from "@/lib/stats/format";
import {
  STATS_ALGORITHM_PERFORMANCE_FILTERS,
  type ActiveFilter,
} from "@/lib/filters/filter-definitions";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import { MIN_RETENTION_BUCKET_N } from "@/lib/stats/sample-size";
import { filterAlgorithmPerformanceRowsV2 } from "@/lib/stats/stats-filters";
import { formatDuration } from "@/lib/timer/solve-stats";
import { cn } from "@/lib/utils";
import { buildDurationCompare, buildRateCompare } from "../compare-helpers";
import { StatsDataTable } from "../StatsDataTable";
import {
  Badge,
  ChartCard,
  MetricCard,
} from "../StatsUi";
import { AlgorithmDistributionChart, AlgorithmIntervalRetentionChart, AlgorithmMoveTimeScatterChart } from "./AlgCharts";
import {
  CaptureGuard,
  CollectingDataNotice,
  LegacyCaptureNote,
} from "./alg-capture";
import {
  ALGORITHM_PIECE_LABELS,
  ALGORITHM_STATUS_LABELS,
  formatAlgMs,
  formatAlgPercent,
  formatAlgSlope,
  verificationTone,
  type AlgSubtabProps,
} from "./alg-shared";

function PerfStat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-lg border bg-background/60 px-3 py-2">
      <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </div>
      <div className="mt-0.5 text-lg font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

export function AlgPerformanceSubtab({
  algorithms,
  attempts,
  compareAttempts,
  compareLabel,
  now,
}: AlgSubtabProps) {
  const [performanceFilters, setPerformanceFilters] = useState<ActiveFilter[]>(
    [],
  );

  const summary = useMemo(
    () => summarizeAlgorithmAttemptsV2(attempts),
    [attempts],
  );
  const compareSummary = useMemo(
    () =>
      compareAttempts ? summarizeAlgorithmAttemptsV2(compareAttempts) : null,
    [compareAttempts],
  );
  const lapses = useMemo(
    () => analyzeAlgorithmLapsesAndAdherence(attempts),
    [attempts],
  );
  const compareLapses = useMemo(
    () =>
      compareAttempts
        ? analyzeAlgorithmLapsesAndAdherence(compareAttempts)
        : null,
    [compareAttempts],
  );
  const interval = useMemo(
    () => buildAlgorithmRetentionByInterval(attempts),
    [attempts],
  );
  const distribution = useMemo(
    () => buildAlgorithmDistribution(attempts, 10),
    [attempts],
  );
  const performanceRows = useMemo(
    () => buildAlgorithmPerformanceRowsV2(algorithms, attempts, now),
    [algorithms, attempts, now],
  );
  const filteredPerformanceRows = useMemo(
    () => filterAlgorithmPerformanceRowsV2(performanceRows, performanceFilters),
    [performanceFilters, performanceRows],
  );
  const comparisonRows = useMemo(
    () => compareAlgorithmMethodsAndBuffers(algorithms, attempts),
    [algorithms, attempts],
  );

  const hasIntervalBuckets = interval.buckets.some(
    (bucket) => bucket.sufficient,
  );
  const moveScatterRows = useMemo(
    () =>
      performanceRows.filter(
        (row) =>
          row.moveCount > 0 &&
          row.timePerMoveMs !== null &&
          Number.isFinite(row.timePerMoveMs),
      ),
    [performanceRows],
  );
  const retentionUncaptured =
    lapses.totalCount > 0 &&
    lapses.outcomeCapturedCount < lapses.totalCount;
  const intervalUncaptured =
    lapses.totalCount > 0 && lapses.intervalCapturedCount < lapses.totalCount;

  const comparisonColumns = useMemo<
    ColumnDef<AlgorithmMethodBufferComparisonRow, unknown>[]
  >(
    () => [
      {
        accessorKey: "methodLabel",
        header: "Method",
        size: 140,
        cell: ({ row }) => (
          <span className="font-medium">{row.original.methodLabel}</span>
        ),
      },
      {
        id: "piece",
        accessorFn: (row) =>
          row.pieceType ? ALGORITHM_PIECE_LABELS[row.pieceType] : "—",
        header: "Piece",
        size: 90,
        cell: ({ row }) => (
          <span>
            {row.original.pieceType
              ? ALGORITHM_PIECE_LABELS[row.original.pieceType]
              : "—"}
          </span>
        ),
      },
      {
        id: "buffer",
        accessorFn: (row) => row.buffer ?? "",
        header: "Buffer",
        size: 80,
        cell: ({ row }) => <span>{row.original.buffer ?? "—"}</span>,
      },
      {
        accessorKey: "attempts",
        header: "Attempts",
        size: 90,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatCount(row.original.attempts)}
          </span>
        ),
      },
      {
        accessorKey: "unassistedAttempts",
        header: "Unassisted",
        size: 100,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatCount(row.original.unassistedAttempts)}
          </span>
        ),
      },
      {
        accessorKey: "hintedAttempts",
        header: "Hinted",
        size: 90,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatCount(row.original.hintedAttempts)}
          </span>
        ),
      },
      {
        id: "hintRate",
        accessorFn: (row) => row.hintRate ?? -1,
        header: "Hint rate",
        size: 100,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatAlgPercent(row.original.hintRate)}
          </span>
        ),
      },
      {
        id: "medianMs",
        accessorFn: (row) => row.medianMs ?? -1,
        header: "Median",
        size: 100,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatAlgMs(row.original.medianMs)}
          </span>
        ),
      },
      {
        id: "p90Ms",
        accessorFn: (row) => row.p90Ms ?? -1,
        header: "p90",
        size: 100,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatAlgMs(row.original.p90Ms)}
          </span>
        ),
      },
      {
        id: "cv",
        accessorFn: (row) => row.cv ?? -1,
        header: "CV",
        size: 80,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatAlgPercent(row.original.cv)}
          </span>
        ),
      },
      {
        id: "bestMs",
        accessorFn: (row) => row.bestMs ?? -1,
        header: "Best",
        size: 100,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatAlgMs(row.original.bestMs)}
          </span>
        ),
      },
    ],
    [],
  );

  const comparisonExportColumns = useMemo<
    CsvColumn<AlgorithmMethodBufferComparisonRow>[]
  >(
    () => [
      { header: "Method", accessor: (row) => row.methodLabel },
      {
        header: "Piece",
        accessor: (row) =>
          row.pieceType ? ALGORITHM_PIECE_LABELS[row.pieceType] : "",
      },
      { header: "Buffer", accessor: (row) => row.buffer ?? "" },
      { header: "Attempts", accessor: (row) => row.attempts },
      {
        header: "Unassisted attempts",
        accessor: (row) => row.unassistedAttempts,
      },
      { header: "Hinted attempts", accessor: (row) => row.hintedAttempts },
      { header: "Hint rate", accessor: (row) => row.hintRate ?? "" },
      { header: "Median (ms)", accessor: (row) => row.medianMs ?? "" },
      { header: "p90 (ms)", accessor: (row) => row.p90Ms ?? "" },
      { header: "CV", accessor: (row) => row.cv ?? "" },
      { header: "Best (ms)", accessor: (row) => row.bestMs ?? "" },
    ],
    [],
  );

  const performanceColumns = useMemo<
    ColumnDef<AlgorithmPerformanceRowV2, unknown>[]
  >(
    () => [
      {
        id: "algorithm",
        accessorFn: (row) => `${row.algorithm.target} ${row.algorithm.algorithm}`,
        header: "Algorithm",
        size: 200,
        cell: ({ row }) => (
          <span className="block truncate">
            <span
              className={cn(
                "font-mono font-medium",
                row.original.stalled &&
                  "text-amber-700 dark:text-amber-300",
              )}
            >
              {row.original.algorithm.target}
            </span>
            <span className="block truncate text-[11px] text-muted-foreground">
              {row.original.algorithm.algorithm}
            </span>
          </span>
        ),
      },
      {
        id: "verification",
        accessorFn: (row) => getAlgorithmVerificationLabel(row.verification),
        header: "Verification",
        size: 110,
        cell: ({ row }) => (
          <Badge tone={verificationTone(row.original.verification)}>
            {getAlgorithmVerificationLabel(row.original.verification)}
          </Badge>
        ),
      },
      {
        id: "method",
        accessorFn: (row) => METHOD_LABELS[row.algorithm.method],
        header: "Method",
        size: 100,
        cell: ({ row }) => (
          <span className="text-xs">
            {METHOD_LABELS[row.original.algorithm.method]}
          </span>
        ),
      },
      {
        id: "piece",
        accessorFn: (row) => ALGORITHM_PIECE_LABELS[row.algorithm.pieceType],
        header: "Piece",
        size: 80,
        cell: ({ row }) => (
          <span className="text-xs">
            {ALGORITHM_PIECE_LABELS[row.original.algorithm.pieceType]}
          </span>
        ),
      },
      {
        id: "buffer",
        accessorFn: (row) => row.algorithm.buffer,
        header: "Buffer",
        size: 70,
        cell: ({ row }) => (
          <span className="font-mono text-xs">{row.original.algorithm.buffer}</span>
        ),
      },
      {
        id: "status",
        accessorFn: (row) => ALGORITHM_STATUS_LABELS[row.algorithm.status],
        header: "Status",
        size: 95,
        cell: ({ row }) => (
          <span className="text-xs">
            {ALGORITHM_STATUS_LABELS[row.original.algorithm.status]}
          </span>
        ),
      },
      {
        accessorKey: "attempts",
        header: "Attempts",
        size: 85,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatCount(row.original.attempts)}
          </span>
        ),
      },
      {
        accessorKey: "unassistedAttempts",
        header: "Unassisted",
        size: 95,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatCount(row.original.unassistedAttempts)}
          </span>
        ),
      },
      {
        id: "unassistedMedianMs",
        accessorFn: (row) => row.unassistedMedianMs ?? -1,
        header: "Unassisted median",
        size: 130,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatAlgMs(row.original.unassistedMedianMs)}
          </span>
        ),
      },
      {
        id: "hintedMedianMs",
        accessorFn: (row) => row.hintedMedianMs ?? -1,
        header: "Hinted median",
        size: 120,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatAlgMs(row.original.hintedMedianMs)}
          </span>
        ),
      },
      {
        id: "p90Ms",
        accessorFn: (row) => row.p90Ms ?? -1,
        header: "p90",
        size: 90,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatAlgMs(row.original.p90Ms)}
          </span>
        ),
      },
      {
        id: "cv",
        accessorFn: (row) => row.cv ?? -1,
        header: "CV",
        size: 80,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatAlgPercent(row.original.cv)}
          </span>
        ),
      },
      {
        accessorKey: "moveCount",
        header: "Moves",
        size: 75,
        cell: ({ row }) => (
          <span className="tabular-nums">{row.original.moveCount}</span>
        ),
      },
      {
        id: "timePerMoveMs",
        accessorFn: (row) => row.timePerMoveMs ?? -1,
        header: "Time / move",
        size: 115,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatAlgMs(row.original.timePerMoveMs)}
          </span>
        ),
      },
      {
        accessorKey: "attemptsSincePb",
        header: "Since PB",
        size: 90,
        cell: ({ row }) => (
          <span
            className={cn(
              "tabular-nums",
              row.original.stalled &&
                "font-semibold text-amber-700 dark:text-amber-300",
            )}
          >
            {row.original.attemptsSincePb}
          </span>
        ),
      },
      {
        id: "trendSlopeMsPerAttempt",
        accessorFn: (row) => row.trendSlopeMsPerAttempt ?? 0,
        header: "Trend slope",
        size: 110,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatAlgSlope(row.original.trendSlopeMsPerAttempt)}
          </span>
        ),
      },
      {
        id: "stalled",
        accessorFn: (row) => (row.stalled ? 1 : 0),
        header: "Stalled",
        size: 100,
        cell: ({ row }) =>
          row.original.stalled ? (
            <Badge tone="warning">Stalled</Badge>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      },
      {
        id: "weakSpotScore",
        accessorFn: (row) => row.weakSpotScore ?? -1,
        header: "Weak score",
        size: 105,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {row.original.weakSpotScore === null
              ? "--"
              : row.original.weakSpotScore.toFixed(1)}
          </span>
        ),
      },
      {
        id: "capturedPassRate",
        accessorFn: (row) => row.capturedPassRate ?? -1,
        header: "Captured pass",
        size: 115,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatAlgPercent(row.original.capturedPassRate)}
          </span>
        ),
      },
    ],
    [],
  );

  const performanceExportColumns = useMemo<
    CsvColumn<AlgorithmPerformanceRowV2>[]
  >(
    () => [
      { header: "Target", accessor: (row) => row.algorithm.target },
      { header: "Algorithm", accessor: (row) => row.algorithm.algorithm },
      { header: "Method", accessor: (row) => row.algorithm.method },
      { header: "Piece type", accessor: (row) => row.algorithm.pieceType },
      { header: "Buffer", accessor: (row) => row.algorithm.buffer },
      { header: "Status", accessor: (row) => row.algorithm.status },
      {
        header: "Verification",
        accessor: (row) => getAlgorithmVerificationLabel(row.verification),
      },
      { header: "Attempts", accessor: (row) => row.attempts },
      {
        header: "Unassisted attempts",
        accessor: (row) => row.unassistedAttempts,
      },
      { header: "Hinted attempts", accessor: (row) => row.hintedAttempts },
      { header: "Hint rate", accessor: (row) => row.hintRate ?? "" },
      {
        header: "Unassisted median (ms)",
        accessor: (row) => row.unassistedMedianMs ?? "",
      },
      {
        header: "Hinted median (ms)",
        accessor: (row) => row.hintedMedianMs ?? "",
      },
      { header: "p90 (ms)", accessor: (row) => row.p90Ms ?? "" },
      { header: "CV", accessor: (row) => row.cv ?? "" },
      { header: "Move count", accessor: (row) => row.moveCount },
      {
        header: "Time per move (ms)",
        accessor: (row) => row.timePerMoveMs ?? "",
      },
      { header: "Attempts since PB", accessor: (row) => row.attemptsSincePb },
      {
        header: "Trend slope (ms/attempt)",
        accessor: (row) => row.trendSlopeMsPerAttempt ?? "",
      },
      { header: "Stalled", accessor: (row) => (row.stalled ? "yes" : "no") },
      {
        header: "Weak spot score",
        accessor: (row) => row.weakSpotScore ?? "",
      },
      {
        header: "Captured pass rate",
        accessor: (row) => row.capturedPassRate ?? "",
      },
    ],
    [],
  );

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Unassisted median"
          value={formatAlgMs(summary.unassistedMedianMs)}
          sampleCount={summary.unassistedCount}
          icon={Timer}
          hint="Median duration of unassisted attempts"
          tooltip="Median duration of attempts answered without revealing the hint."
          compare={
            compareSummary
              ? buildDurationCompare(
                  summary.unassistedMedianMs,
                  compareSummary.unassistedMedianMs,
                  summary.unassistedCount,
                  compareSummary.unassistedCount,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
        />
        <MetricCard
          label="Unassisted p90"
          value={formatAlgMs(summary.unassistedP90Ms)}
          sampleCount={summary.unassistedCount}
          icon={Gauge}
          hint="90th percentile; requires 20 unassisted times"
          tooltip="90th percentile of unassisted attempt times. Requires at least 20 timed unassisted attempts."
          compare={
            compareSummary
              ? buildDurationCompare(
                  summary.unassistedP90Ms,
                  compareSummary.unassistedP90Ms,
                  summary.unassistedCount,
                  compareSummary.unassistedCount,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
        />
        <MetricCard
          label="Unassisted best"
          value={formatAlgMs(summary.unassistedBestMs)}
          sampleCount={summary.unassistedCount}
          icon={Target}
          hint="Fastest unassisted attempt"
          tooltip="Fastest unassisted attempt time in this range."
          compare={
            compareSummary
              ? buildDurationCompare(
                  summary.unassistedBestMs,
                  compareSummary.unassistedBestMs,
                  summary.unassistedCount,
                  compareSummary.unassistedCount,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
        />
        <MetricCard
          label="Unassisted CV"
          value={formatAlgPercent(summary.unassistedCv)}
          sampleCount={summary.unassistedCount}
          icon={TrendingUp}
          hint="Standard deviation / mean; lower is steadier"
          tooltip="Coefficient of variation: standard deviation divided by the mean. Lower means more consistent."
          compare={
            compareSummary
              ? buildRateCompare(
                  summary.unassistedCv,
                  compareSummary.unassistedCv,
                  summary.unassistedCount,
                  compareSummary.unassistedCount,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          title="Unassisted vs hinted"
          description={
            compareSummary
              ? `Attempt counts and timing vs ${compareLabel ?? "Baseline"} (nA=${formatCount(summary.total)} vs nB=${formatCount(compareSummary.total)}).`
              : "Attempt counts and timing separated by whether the hint was revealed before answering."
          }
          sampleCount={compareSummary ? undefined : summary.total}
          action={
            compareSummary ? (
              <Badge tone="neutral" className="tabular-nums">
                nA={formatCount(summary.total)} vs nB={formatCount(compareSummary.total)}
              </Badge>
            ) : undefined
          }
        >
          {summary.total === 0 ? (
            <CollectingDataNotice detail="No algorithm attempts match these filters." />
          ) : (
            <div className="grid gap-2 sm:grid-cols-3">
              <PerfStat
                label="Unassisted attempts"
                value={formatCount(summary.unassistedCount)}
                hint={`${formatAlgPercent(
                  summary.unassistedCount / summary.total,
                )} of attempts`}
              />
              <PerfStat
                label="Unassisted median"
                value={formatAlgMs(summary.unassistedMedianMs)}
                hint={`p90 ${formatAlgMs(
                  summary.unassistedP90Ms,
                )} · CV ${formatAlgPercent(summary.unassistedCv)}`}
              />
              <PerfStat
                label="Unassisted best"
                value={formatAlgMs(summary.unassistedBestMs)}
                hint={`Hint rate ${formatAlgPercent(summary.hintRate)}`}
              />
              <PerfStat
                label="Hinted attempts"
                value={formatCount(summary.hintedCount)}
                hint="Hint revealed before answering"
              />
              <PerfStat
                label="Hinted median"
                value={formatAlgMs(summary.hintedMedianMs)}
                hint="Median duration of hinted attempts"
              />
              <PerfStat
                label="All attempts median"
                value={formatAlgMs(summary.medianMs)}
                hint={`All p90 ${formatAlgMs(
                  summary.p90Ms,
                )} · CV ${formatAlgPercent(summary.cv)}`}
              />
            </div>
          )}
        </ChartCard>

        <ChartCard
          title="True retention & lapses"
          description={
            compareLapses
              ? `Captured pass/fail outcomes vs ${compareLabel ?? "Baseline"} (nA=${formatCount(lapses.outcomeCapturedCount)} vs nB=${formatCount(compareLapses.outcomeCapturedCount)}).`
              : "Captured pass/fail outcomes, learned-interval lapses, and recovery after a lapse. Legacy attempts without outcome capture are excluded."
          }
          sampleCount={compareLapses ? undefined : lapses.outcomeCapturedCount}
          action={
            compareLapses ? (
              <Badge tone="neutral" className="tabular-nums">
                nA={formatCount(lapses.outcomeCapturedCount)} vs nB=
                {formatCount(compareLapses.outcomeCapturedCount)}
              </Badge>
            ) : undefined
          }
        >
          <div className="space-y-3">
            {lapses.totalCount === 0 ? (
              <CollectingDataNotice detail="No algorithm attempts in this range." />
            ) : (
              <>
                {lapses.outcomeCapturedCount === 0 && (
                  <CollectingDataNotice detail="No captured outcomes yet; pass/fail retention is unavailable." />
                )}
                <div className="grid gap-2 sm:grid-cols-3">
                  <PerfStat
                    label="True retention"
                    value={
                      summary.capturedOutcomeCount > 0
                        ? formatAlgPercent(summary.trueRetention)
                        : "--"
                    }
                    hint={
                      summary.capturedOutcomeCount > 0
                        ? `${formatCount(summary.passCount)} pass · ${formatCount(
                            summary.failCount,
                          )} fail · ${formatCount(
                            summary.revealedCount,
                          )} revealed`
                        : "Not captured on older attempts"
                    }
                  />
                  <PerfStat
                    label="Lapse rate"
                    value={
                      lapses.lapseOpportunities > 0
                        ? formatAlgPercent(lapses.lapseRate)
                        : "--"
                    }
                    hint={
                      lapses.lapseOpportunities > 0
                        ? `${formatCount(lapses.lapses)} lapses / ${formatCount(
                            lapses.lapseOpportunities,
                          )} learned-interval opportunities`
                        : "No learned-interval opportunities yet"
                    }
                  />
                  <PerfStat
                    label="Recovery rate"
                    value={
                      lapses.recoveryOpportunities > 0
                        ? formatAlgPercent(lapses.recoveryRate)
                        : "--"
                    }
                    hint={
                      lapses.recoveryOpportunities > 0
                        ? `${formatCount(lapses.recoveries)} of ${formatCount(
                            lapses.recoveryOpportunities,
                          )} recovered after a lapse`
                        : "No recovery opportunities yet"
                    }
                  />
                </div>
                <LegacyCaptureNote
                  show={retentionUncaptured || intervalUncaptured}
                />
              </>
            )}
          </div>
        </ChartCard>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          title="Speed distribution"
          description={
            compareSummary
              ? `Attempt duration histogram vs ${compareLabel ?? "Baseline"} (nA=${attempts.length} vs nB=${compareSummary.total}).`
              : "Attempt duration histogram across all filtered algorithm attempts in this range."
          }
          sampleCount={compareSummary ? undefined : attempts.length}
          action={
            compareSummary ? (
              <Badge tone="neutral" className="tabular-nums">
                nA={attempts.length} vs nB={compareSummary.total}
              </Badge>
            ) : undefined
          }
          tableData={{
            columns: [
              {
                header: "Range",
                accessor: (bin) =>
                  bin.lowerMs === bin.upperMs
                    ? formatDuration(bin.lowerMs)
                    : `${formatDuration(bin.lowerMs)}–${formatDuration(bin.upperMs)}`,
              },
              { header: "Attempts", accessor: (bin) => String(bin.count) },
            ],
            rows: distribution,
          }}
        >
          {distribution.length > 0 ? (
            <AlgorithmDistributionChart bins={distribution} />
          ) : (
            <CollectingDataNotice detail="No valid attempt times in this range." />
          )}
        </ChartCard>

        <ChartCard
          title="Move count vs time per move"
          description="Time per move is unassisted median divided by the algorithm move count."
          sampleCount={moveScatterRows.length}
          tableData={{
            columns: [
              { header: "Target", accessor: (row) => row.algorithm.target },
              { header: "Method", accessor: (row) => METHOD_LABELS[row.algorithm.method] },
              { header: "Moves", accessor: (row) => String(row.moveCount) },
              { header: "Time / move", accessor: (row) => formatAlgMs(row.timePerMoveMs) },
              { header: "Attempts", accessor: (row) => formatCount(row.attempts) },
            ],
            rows: moveScatterRows,
          }}
        >
          {moveScatterRows.length > 0 ? (
            <AlgorithmMoveTimeScatterChart rows={performanceRows} />
          ) : (
            <CollectingDataNotice detail="No algorithms with unassisted attempt times and move counts yet." />
          )}
        </ChartCard>
      </div>

      <ChartCard
        title="Method, buffer & piece comparison"
        description="Attempt volume, unassisted vs hinted split, and speed by method, piece type, and buffer."
        sampleCount={comparisonRows.length}
      >
        <StatsDataTable
          data={comparisonRows}
          columns={comparisonColumns}
          initialSorting={[{ id: "attempts", desc: true }]}
          emptyMessage="No attempts match these filters."
          tableHeight="h-72"
          minWidth="min-w-[1040px]"
          exportConfig={{
            filename: "algorithm-method-comparison",
            columns: comparisonExportColumns,
          }}
        />
      </ChartCard>

      <ChartCard
        title="Algorithm performance"
        description="Per-algorithm unassisted and hinted timing, move efficiency, stagnation, weak-spot score, and captured pass rate."
        sampleCount={performanceRows.length}
      >
        <StatsDataTable
          data={filteredPerformanceRows}
          columns={performanceColumns}
          initialSorting={[{ id: "attempts", desc: true }]}
          emptyMessage="No algorithms match these filters."
          tableHeight="h-[440px]"
          minWidth="min-w-[1900px]"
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
              placeholder="Filter algorithms"
            />
          }
        />
      </ChartCard>

      <ChartCard
        title="Retention by interval"
        description={`Captured pass rate by interval before the attempt. Each bucket needs at least ${MIN_RETENTION_BUCKET_N} captured attempts.`}
        sampleCount={interval.capturedCount}
        tableData={{
          columns: [
            { header: "Interval bucket", accessor: (bucket) => bucket.label },
            { header: "Captured n", accessor: (bucket) => String(bucket.attempts) },
            { header: "Success", accessor: (bucket) => String(bucket.passCount) },
            {
              header: "Pass rate",
              accessor: (bucket) =>
                bucket.sufficient && bucket.passRate !== null
                  ? formatAlgPercent(bucket.passRate)
                  : "Collecting data",
            },
            {
              header: "Minimum",
              accessor: (bucket) => `Need ≥ ${bucket.required}`,
            },
          ],
          rows: interval.buckets,
        }}
      >
        <div className="space-y-3">
          <CaptureGuard
            totalCount={interval.totalCount}
            capturedCount={interval.capturedCount}
            required={MIN_RETENTION_BUCKET_N}
            emptyDetail="No algorithm attempts in this range."
          />
          {hasIntervalBuckets && (
            <AlgorithmIntervalRetentionChart buckets={interval.buckets} />
          )}
          {interval.capturedCount > 0 && !hasIntervalBuckets && (
            <p className="text-xs text-muted-foreground">
              No interval bucket has reached {MIN_RETENTION_BUCKET_N} captured
              attempts yet.
            </p>
          )}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {interval.buckets.map((bucket) => (
              <div
                key={bucket.key}
                data-bucket={bucket.key}
                className="rounded-lg border bg-card p-3"
              >
                <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  {bucket.label}
                </div>
                {bucket.sufficient && bucket.passRate !== null ? (
                  <>
                    <div className="mt-1 text-xl font-semibold tabular-nums">
                      {formatAlgPercent(bucket.passRate)}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {bucket.passCount} of {bucket.attempts} success · n=
                      {formatCount(bucket.attempts)}
                    </div>
                  </>
                ) : (
                  <div className="mt-1 space-y-0.5">
                    <p className="text-sm font-medium">Collecting data</p>
                    <p className="text-[11px] text-muted-foreground">
                      Need ≥ {bucket.required} captured attempts (n=
                      {formatCount(bucket.attempts)}).
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </ChartCard>
    </div>
  );
}
