import type { ColumnDef } from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import type {
  AlgorithmDrillReason,
  AlgorithmPerformanceRowV2,
} from "@/lib/stats/algorithm-analytics";
import {
  buildAlgorithmDrillRecommendations,
  buildAlgorithmPerformanceRowsV2,
  getAlgorithmVerificationLabel,
} from "@/lib/stats/algorithm-analytics";
import type { CsvColumn } from "@/lib/stats/csv-export";
import { formatCount } from "@/lib/stats/format";
import { MIN_ALG_ATTEMPTS_DEFAULT } from "@/lib/stats/sample-size";
import { StatsDataTable } from "../StatsDataTable";
import { Badge, ChartCard } from "../StatsUi";
import { AlgorithmHintLatencyScatterChart } from "./AlgCharts";
import { CollectingDataNotice } from "./alg-capture";
import {
  ALGORITHM_PIECE_LABELS,
  formatAlgMs,
  formatAlgPercent,
  formatAlgSlope,
  verificationTone,
  type AlgSubtabProps,
} from "./alg-shared";

const DRILL_REASON_LABELS: Record<AlgorithmDrillReason, string> = {
  due: "Due",
  stalled: "Stalled",
  weak: "Weak spot",
  "unverified-valid": "Unverified",
};

const DRILL_REASON_TONES: Record<
  AlgorithmDrillReason,
  "info" | "warning" | "danger" | "neutral"
> = {
  due: "info",
  stalled: "warning",
  weak: "danger",
  "unverified-valid": "warning",
};

function parseMinimumAttempts(value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return MIN_ALG_ATTEMPTS_DEFAULT;
  return Math.max(1, parsed);
}

export function AlgWeakSpotsSubtab({
  algorithms,
  attempts,
  now,
}: AlgSubtabProps) {
  const [minAttemptsInput, setMinAttemptsInput] = useState(
    String(MIN_ALG_ATTEMPTS_DEFAULT),
  );
  const minAttempts = parseMinimumAttempts(minAttemptsInput);

  const performanceRows = useMemo(
    () => buildAlgorithmPerformanceRowsV2(algorithms, attempts, now),
    [algorithms, attempts, now],
  );
  const recommendations = useMemo(
    () => buildAlgorithmDrillRecommendations(performanceRows, now),
    [performanceRows, now],
  );
  const stalledRows = useMemo(
    () =>
      performanceRows
        .filter((row) => row.stalled)
        .sort(
          (left, right) =>
            right.attemptsSincePb - left.attemptsSincePb ||
            right.attempts - left.attempts ||
            left.algorithm.target.localeCompare(right.algorithm.target),
        ),
    [performanceRows],
  );
  const scatterRows = useMemo(
    () =>
      performanceRows.filter(
        (row) =>
          row.attempts > 0 &&
          row.hintRate !== null &&
          row.medianMs !== null &&
          Number.isFinite(row.medianMs),
      ),
    [performanceRows],
  );
  const scoredRows = useMemo(
    () =>
      performanceRows
        .filter((row) => row.weakSpotScore !== null)
        .sort(
          (left, right) =>
            (right.weakSpotScore ?? 0) - (left.weakSpotScore ?? 0) ||
            right.attempts - left.attempts ||
            left.algorithm.target.localeCompare(right.algorithm.target),
        ),
    [performanceRows],
  );
  const rankedRows = useMemo(
    () => scoredRows.filter((row) => row.attempts >= minAttempts),
    [minAttempts, scoredRows],
  );

  const stalledColumns = useMemo<
    ColumnDef<AlgorithmPerformanceRowV2, unknown>[]
  >(
    () => [
      {
        id: "target",
        accessorFn: (row) =>
          `${row.algorithm.target} ${row.algorithm.algorithm}`,
        header: "Target",
        size: 190,
        cell: ({ row }) => (
          <div className="min-w-0" title={row.original.algorithm.algorithm}>
            <span className="block font-mono text-xs font-semibold">
              {row.original.algorithm.target}
            </span>
            <span className="block truncate font-mono text-[11px] text-muted-foreground">
              {row.original.algorithm.algorithm}
            </span>
          </div>
        ),
      },
      {
        id: "methodPiece",
        accessorFn: (row) =>
          `${METHOD_LABELS[row.algorithm.method]} · ${
            ALGORITHM_PIECE_LABELS[row.algorithm.pieceType]
          }`,
        header: "Method / Piece",
        size: 140,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">
            {METHOD_LABELS[row.original.algorithm.method]} ·{" "}
            {ALGORITHM_PIECE_LABELS[row.original.algorithm.pieceType]}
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
        accessorKey: "attemptsSincePb",
        header: "Attempts since PB",
        size: 125,
        cell: ({ row }) => (
          <span className="font-semibold tabular-nums text-amber-700 dark:text-amber-300">
            {formatCount(row.original.attemptsSincePb)}
          </span>
        ),
      },
      {
        id: "trendSlopeMsPerAttempt",
        accessorFn: (row) => row.trendSlopeMsPerAttempt ?? -Infinity,
        header: "Trend slope",
        size: 115,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatAlgSlope(row.original.trendSlopeMsPerAttempt)}
          </span>
        ),
      },
      {
        id: "unassistedMedianMs",
        accessorFn: (row) => row.unassistedMedianMs ?? -1,
        header: "Unassisted median",
        size: 140,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatAlgMs(row.original.unassistedMedianMs)}
          </span>
        ),
      },
      {
        id: "stalled",
        accessorFn: () => 1,
        header: "Status",
        size: 95,
        enableSorting: false,
        cell: () => <Badge tone="warning">Stalled</Badge>,
      },
    ],
    [],
  );

  const rankedColumns = useMemo<
    ColumnDef<AlgorithmPerformanceRowV2, unknown>[]
  >(
    () => [
      {
        id: "target",
        accessorFn: (row) =>
          `${row.algorithm.target} ${row.algorithm.algorithm}`,
        header: "Target",
        size: 190,
        cell: ({ row }) => (
          <div className="min-w-0" title={row.original.algorithm.algorithm}>
            <span className="block font-mono text-xs font-semibold">
              {row.original.algorithm.target}
            </span>
            <span className="block truncate font-mono text-[11px] text-muted-foreground">
              {row.original.algorithm.algorithm}
            </span>
          </div>
        ),
      },
      {
        id: "weakSpotScore",
        accessorFn: (row) => row.weakSpotScore ?? 0,
        header: "Weak score",
        size: 105,
        cell: ({ row }) => (
          <span className="font-semibold tabular-nums">
            {row.original.weakSpotScore === null
              ? "--"
              : row.original.weakSpotScore.toFixed(1)}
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
        id: "hintRate",
        accessorFn: (row) => row.hintRate ?? -1,
        header: "Hint rate",
        size: 95,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatAlgPercent(row.original.hintRate)}
          </span>
        ),
      },
      {
        id: "unassistedMedianMs",
        accessorFn: (row) => row.unassistedMedianMs ?? -1,
        header: "Unassisted median",
        size: 140,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatAlgMs(row.original.unassistedMedianMs)}
          </span>
        ),
      },
      {
        id: "p90Ms",
        accessorFn: (row) => row.p90Ms ?? -1,
        header: "p90",
        size: 95,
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
        id: "verification",
        accessorFn: (row) => getAlgorithmVerificationLabel(row.verification),
        header: "Verification",
        size: 115,
        cell: ({ row }) => (
          <Badge tone={verificationTone(row.original.verification)}>
            {getAlgorithmVerificationLabel(row.original.verification)}
          </Badge>
        ),
      },
      {
        id: "due",
        accessorFn: (row) => row.overdueDays,
        header: "Due",
        size: 100,
        cell: ({ row }) => {
          if (!row.original.dueNow) {
            return <span className="text-muted-foreground">--</span>;
          }
          return (
            <span className="text-xs">
              {row.original.overdueDays >= 1
                ? `${Math.floor(row.original.overdueDays)}d overdue`
                : "Due now"}
            </span>
          );
        },
      },
    ],
    [],
  );

  const rankedExportColumns = useMemo<
    CsvColumn<AlgorithmPerformanceRowV2>[]
  >(
    () => [
      { header: "Target", accessor: (row) => row.algorithm.target },
      { header: "Algorithm", accessor: (row) => row.algorithm.algorithm },
      { header: "Method", accessor: (row) => row.algorithm.method },
      { header: "Piece type", accessor: (row) => row.algorithm.pieceType },
      { header: "Buffer", accessor: (row) => row.algorithm.buffer },
      {
        header: "Verification",
        accessor: (row) => getAlgorithmVerificationLabel(row.verification),
      },
      { header: "Weak spot score", accessor: (row) => row.weakSpotScore ?? "" },
      { header: "Attempts", accessor: (row) => row.attempts },
      { header: "Hint rate", accessor: (row) => row.hintRate ?? "" },
      {
        header: "Unassisted median (ms)",
        accessor: (row) => row.unassistedMedianMs ?? "",
      },
      { header: "p90 (ms)", accessor: (row) => row.p90Ms ?? "" },
      { header: "CV", accessor: (row) => row.cv ?? "" },
      {
        header: "Overdue days",
        accessor: (row) => row.overdueDays,
      },
    ],
    [],
  );

  return (
    <div className="space-y-5">
      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          title="Hint rate vs median time"
          description="Each algorithm plotted by hint rate and median attempt time. The top-right quadrant is slower than median and relies on hints more often."
          sampleCount={scatterRows.length}
          tableData={{
            columns: [
              { header: "Target", accessor: (row) => row.algorithm.target },
              { header: "Hint rate", accessor: (row) => formatAlgPercent(row.hintRate) },
              { header: "Median time", accessor: (row) => formatAlgMs(row.medianMs) },
              { header: "Attempts", accessor: (row) => formatCount(row.attempts) },
            ],
            rows: scatterRows,
          }}
        >
          {scatterRows.length > 0 ? (
            <AlgorithmHintLatencyScatterChart rows={performanceRows} />
          ) : (
            <CollectingDataNotice detail="No algorithm attempts with hint rate and timing data in this range." />
          )}
        </ChartCard>

        <ChartCard
          title="Today’s drill recommendation"
          description="Highest-priority algorithms to drill next, based on due dates, stagnation, weak-spot score, and unverified status."
          sampleCount={recommendations.length}
        >
          {recommendations.length === 0 ? (
            <CollectingDataNotice detail="No algorithm attempts need a drill recommendation yet." />
          ) : (
            <ol
              className="space-y-2"
              aria-label="Today’s drill recommendation"
            >
              {recommendations.map((recommendation) => (
                <li
                  key={recommendation.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background/60 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={DRILL_REASON_TONES[recommendation.reason]}>
                        {DRILL_REASON_LABELS[recommendation.reason]}
                      </Badge>
                      <span className="text-sm font-medium">
                        {recommendation.title}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {recommendation.detail}
                    </p>
                  </div>
                  <Button asChild variant="outline" size="sm">
                    <Link
                      to={recommendation.route}
                      aria-label={`Train ${recommendation.algorithm.target}`}
                    >
                      Train
                    </Link>
                  </Button>
                </li>
              ))}
            </ol>
          )}
        </ChartCard>
      </div>

      <ChartCard
        title="Stalled algorithms"
        description="Algorithms with at least 8 attempts, at least 5 attempts since the last PB, and a flat or worsening unassisted trend slope."
        sampleCount={stalledRows.length}
      >
        <StatsDataTable
          data={stalledRows}
          columns={stalledColumns}
          initialSorting={[{ id: "attemptsSincePb", desc: true }]}
          emptyMessage="No stalled algorithms in this range."
          tableHeight="h-72"
          minWidth="min-w-[980px]"
          totalCount={performanceRows.length}
        />
      </ChartCard>

      <ChartCard
        title="Weak-spot ranking"
        description="Composite weak-spot score from hint rate, latency, variability, review timing, and verification status. Algorithms need at least 3 attempts to receive a score."
        sampleCount={rankedRows.length}
      >
        <StatsDataTable
          data={rankedRows}
          columns={rankedColumns}
          initialSorting={[{ id: "weakSpotScore", desc: true }]}
          emptyMessage="No algorithms meet the minimum attempts threshold."
          tableHeight="h-[420px]"
          minWidth="min-w-[1180px]"
          totalCount={scoredRows.length}
          exportConfig={{
            filename: "algorithm-weak-spots",
            columns: rankedExportColumns,
          }}
          toolbar={
            <div className="flex items-center gap-2">
              <label
                htmlFor="algorithm-weak-spot-min-attempts"
                className="text-xs text-muted-foreground"
              >
                Min attempts
              </label>
              <Input
                id="algorithm-weak-spot-min-attempts"
                aria-label="Minimum weak-spot attempts"
                type="number"
                min={1}
                step={1}
                value={minAttemptsInput}
                onChange={(event) => setMinAttemptsInput(event.target.value)}
                className="h-8 w-20"
              />
            </div>
          }
        />
      </ChartCard>
    </div>
  );
}
