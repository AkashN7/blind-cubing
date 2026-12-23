import { Brain, Clock3, History, Timer, TrendingUp } from "lucide-react";
import { useMemo } from "react";
import { formatPercent } from "@/lib/stats/format";
import { MIN_PERCENTILES_N } from "@/lib/stats/sample-size";
import {
  buildTimerSplitSeries,
  classifyTimerMode,
  summarizeMemoExecDecomposition,
  type MemoExecScatterPoint,
} from "@/lib/stats/timer-analytics";
import {
  buildCountCompare,
  buildDurationCompare,
  buildRateCompare,
} from "../compare-helpers";
import {
  Badge,
  ChartCard,
  EmptyStateWithTrainerLink,
  METRIC_TOOLTIPS,
  MetricCard,
} from "../StatsUi";
import {
  TimerMemoExecScatterChart,
  TimerMemoShareChart,
  TimerSplitTimelineChart,
  type TimerMemoSharePoint,
} from "./SolvesCharts";
import {
  formatDateShort,
  formatMs,
  formatSignedPercentPoints,
  type SolvesSubtabProps,
} from "./solves-shared";

export function SolvesSplitsSubtab({
  solves,
  compareSolves,
  compareLabel,
  mode,
}: SolvesSubtabProps) {
  const multiSolves = useMemo(
    () =>
      mode === "single"
        ? []
        : solves.filter((solve) => classifyTimerMode(solve) === "multi"),
    [mode, solves],
  );
  const compareMultiSolves = useMemo(
    () =>
      !compareSolves || mode === "single"
        ? null
        : compareSolves.filter((solve) => classifyTimerMode(solve) === "multi"),
    [compareSolves, mode],
  );

  const decomposition = useMemo(
    () => summarizeMemoExecDecomposition(multiSolves),
    [multiSolves],
  );
  const compareDecomposition = useMemo(
    () =>
      compareMultiSolves
        ? summarizeMemoExecDecomposition(compareMultiSolves)
        : null,
    [compareMultiSolves],
  );

  const shareTrend = useMemo<TimerMemoSharePoint[]>(
    () =>
      decomposition.scatterPoints.map((point) => ({
        index: point.index,
        share: point.memoTimeMs / (point.memoTimeMs + point.execTimeMs),
        dnf: point.dnf,
      })),
    [decomposition],
  );
  const compareShareTrend = useMemo<TimerMemoSharePoint[] | null>(
    () =>
      compareDecomposition
        ? compareDecomposition.scatterPoints.map((point) => ({
            index: point.index,
            share: point.memoTimeMs / (point.memoTimeMs + point.execTimeMs),
            dnf: point.dnf,
          }))
        : null,
    [compareDecomposition],
  );

  const splitTimeline = useMemo(
    () => buildTimerSplitSeries(multiSolves),
    [multiSolves],
  );

  const shareTable = useMemo(
    () => ({
      columns: [
        {
          header: "Split",
          accessor: (row: TimerMemoSharePoint & { baselineShare?: number | null }) =>
            `#${row.index}`,
        },
        {
          header: "Memo share",
          accessor: (row: TimerMemoSharePoint & { baselineShare?: number | null }) =>
            formatPercent(row.share, 1),
        },
        ...(compareShareTrend
          ? [
              {
                header: "Baseline share",
                accessor: (
                  row: TimerMemoSharePoint & { baselineShare?: number | null },
                ) =>
                  row.baselineShare === null || row.baselineShare === undefined
                    ? "--"
                    : formatPercent(row.baselineShare, 1),
              },
            ]
          : []),
        {
          header: "Result",
          accessor: (row: TimerMemoSharePoint & { baselineShare?: number | null }) =>
            row.dnf ? "DNF" : "Valid",
        },
      ],
      rows: compareShareTrend
        ? shareTrend.map((point, index) => ({
            ...point,
            baselineShare: compareShareTrend[index]?.share ?? null,
          }))
        : shareTrend,
    }),
    [compareShareTrend, shareTrend],
  );

  const timelineTable = useMemo(
    () => ({
      columns: [
        {
          header: "Split",
          accessor: (row: (typeof splitTimeline)[number]) => `#${row.index}`,
        },
        {
          header: "Memo",
          accessor: (row: (typeof splitTimeline)[number]) =>
            formatMs(row.memoTimeMs),
        },
        {
          header: "Execution",
          accessor: (row: (typeof splitTimeline)[number]) =>
            formatMs(row.execTimeMs),
        },
      ],
      rows: splitTimeline,
    }),
    [splitTimeline],
  );

  const scatterTable = useMemo(
    () => ({
      columns: [
        {
          header: "Split",
          accessor: (row: MemoExecScatterPoint) => `#${row.index}`,
        },
        {
          header: "Date",
          accessor: (row: MemoExecScatterPoint) =>
            formatDateShort(row.timestamp),
        },
        {
          header: "Memo",
          accessor: (row: MemoExecScatterPoint) => formatMs(row.memoTimeMs),
        },
        {
          header: "Execution",
          accessor: (row: MemoExecScatterPoint) =>
            formatMs(row.execTimeMs),
        },
        {
          header: "Memo share",
          accessor: (row: MemoExecScatterPoint) =>
            formatPercent(
              row.memoTimeMs / (row.memoTimeMs + row.execTimeMs),
              1,
            ),
        },
        {
          header: "Result",
          accessor: (row: MemoExecScatterPoint) =>
            row.dnf ? "DNF" : "Valid",
        },
      ],
      rows: decomposition.scatterPoints,
    }),
    [decomposition],
  );

  if (mode === "single") {
    return (
      <ChartCard
        title="Memo vs execution"
        description="Memo and execution splits are only analyzed for multi-phase solves."
      >
        <EmptyStateWithTrainerLink
          message="Switch to Multi-phase or All (times only) to inspect captured splits. Single-phase solves are never pooled into split charts."
          icon={Brain}
          to="/timer"
          actionLabel="Open timer"
        />
      </ChartCard>
    );
  }

  if (decomposition.sampleSize === 0) {
    return (
      <ChartCard
        title="No captured memo / execution splits"
        description="Split analytics need multi-phase solves with both memo and execution times."
      >
        <EmptyStateWithTrainerLink
          message="Record multi-phase timer solves with memo and execution splits to unlock this view."
          icon={History}
          to="/timer"
          actionLabel="Open timer"
        />
      </ChartCard>
    );
  }

  const p90Hint = `Needs ≥ ${MIN_PERCENTILES_N} captured splits`;
  const correlation =
    decomposition.pearsonR === null
      ? null
      : `${decomposition.pearsonR >= 0 ? "+" : ""}${decomposition.pearsonR.toFixed(2)}`;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Captured splits"
          value={String(decomposition.sampleSize)}
          sampleCount={multiSolves.length}
          hint={`${multiSolves.length} multi-phase solves in range`}
          compare={
            compareDecomposition
              ? buildCountCompare(
                  decomposition.sampleSize,
                  compareDecomposition.sampleSize,
                  decomposition.sampleSize,
                  compareDecomposition.sampleSize,
                  { baselineLabel: compareLabel },
                )
              : undefined
          }
          icon={History}
        />
        <MetricCard
          label="Memo median"
          value={formatMs(decomposition.memoMedianMs)}
          hint="50th percentile memo time"
          compare={
            compareDecomposition
              ? buildDurationCompare(
                  decomposition.memoMedianMs,
                  compareDecomposition.memoMedianMs,
                  decomposition.sampleSize,
                  compareDecomposition.sampleSize,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
          icon={Brain}
        />
        <MetricCard
          label="Memo p90"
          value={formatMs(decomposition.memoP90Ms)}
          sampleCount={decomposition.sampleSize}
          tooltip={METRIC_TOOLTIPS.p90}
          hint={
            decomposition.memoP90Ms === null
              ? p90Hint
              : "90th percentile memo time"
          }
          compare={
            compareDecomposition
              ? buildDurationCompare(
                  decomposition.memoP90Ms,
                  compareDecomposition.memoP90Ms,
                  decomposition.sampleSize,
                  compareDecomposition.sampleSize,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
          icon={Clock3}
        />
        <MetricCard
          label="Memo CV"
          value={
            decomposition.memoCv === null
              ? "--"
              : formatPercent(decomposition.memoCv, 1)
          }
          tooltip={METRIC_TOOLTIPS.cv}
          hint={
            decomposition.memoCv === null
              ? "Needs ≥ 2 splits"
              : "Memo σ / mean"
          }
          compare={
            compareDecomposition
              ? buildRateCompare(
                  decomposition.memoCv,
                  compareDecomposition.memoCv,
                  decomposition.sampleSize,
                  compareDecomposition.sampleSize,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
          icon={TrendingUp}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Execution median"
          value={formatMs(decomposition.execMedianMs)}
          hint="50th percentile execution time"
          compare={
            compareDecomposition
              ? buildDurationCompare(
                  decomposition.execMedianMs,
                  compareDecomposition.execMedianMs,
                  decomposition.sampleSize,
                  compareDecomposition.sampleSize,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
          icon={Timer}
        />
        <MetricCard
          label="Execution p90"
          value={formatMs(decomposition.execP90Ms)}
          sampleCount={decomposition.sampleSize}
          tooltip={METRIC_TOOLTIPS.p90}
          hint={
            decomposition.execP90Ms === null
              ? p90Hint
              : "90th percentile execution time"
          }
          compare={
            compareDecomposition
              ? buildDurationCompare(
                  decomposition.execP90Ms,
                  compareDecomposition.execP90Ms,
                  decomposition.sampleSize,
                  compareDecomposition.sampleSize,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
          icon={Clock3}
        />
        <MetricCard
          label="Execution CV"
          value={
            decomposition.execCv === null
              ? "--"
              : formatPercent(decomposition.execCv, 1)
          }
          tooltip={METRIC_TOOLTIPS.cv}
          hint={
            decomposition.execCv === null
              ? "Needs ≥ 2 splits"
              : "Execution σ / mean"
          }
          compare={
            compareDecomposition
              ? buildRateCompare(
                  decomposition.execCv,
                  compareDecomposition.execCv,
                  decomposition.sampleSize,
                  compareDecomposition.sampleSize,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
          icon={TrendingUp}
        />
        <MetricCard
          label="Memo share median"
          value={formatPercent(decomposition.memoShareMedian, 1)}
          hint="Share of split time memorizing"
          compare={
            compareDecomposition
              ? buildRateCompare(
                  decomposition.memoShareMedian,
                  compareDecomposition.memoShareMedian,
                  decomposition.sampleSize,
                  compareDecomposition.sampleSize,
                  { baselineLabel: compareLabel },
                )
              : undefined
          }
          icon={Brain}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Memo IQR"
          value={formatMs(decomposition.memoIqrMs)}
          tooltip={METRIC_TOOLTIPS.iqr}
          hint={
            decomposition.memoIqrMs === null
              ? p90Hint
              : "Memo p75 − p25"
          }
          icon={Brain}
        />
        <MetricCard
          label="Execution IQR"
          value={formatMs(decomposition.execIqrMs)}
          tooltip={METRIC_TOOLTIPS.iqr}
          hint={
            decomposition.execIqrMs === null
              ? p90Hint
              : "Execution p75 − p25"
          }
          icon={Timer}
        />
        <MetricCard
          label="Memo share trend"
          value={
            decomposition.memoShareTrendSlope === null
              ? "--"
              : `${formatSignedPercentPoints(
                  decomposition.memoShareTrendSlope,
                  2,
                )} / split`
          }
          hint="Change in memo share over time"
          icon={TrendingUp}
        />
        <MetricCard
          label="Correlation (r)"
          value={correlation ?? "--"}
          hint="Pearson r between memo and execution times"
          icon={History}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          title="Memo share trend"
          description={
            compareShareTrend
              ? `Share of captured split time vs ${compareLabel ?? "Baseline"} (nA=${shareTrend.length} vs nB=${compareShareTrend.length}).`
              : "Share of captured split time spent memorizing across multi-phase solves."
          }
          sampleCount={compareShareTrend ? undefined : shareTrend.length}
          action={
            compareShareTrend ? (
              <Badge tone="neutral" className="tabular-nums">
                nA={shareTrend.length} vs nB={compareShareTrend.length}
              </Badge>
            ) : undefined
          }
          tableData={shareTable}
          minSample={{ actual: shareTrend.length, required: 1 }}
          minSampleHref="/timer"
        >
          <TimerMemoShareChart
            points={shareTrend}
            comparePoints={compareShareTrend ?? undefined}
            compareLabel={compareLabel}
          />
        </ChartCard>

        <ChartCard
          title="Memo vs execution timeline"
          description="Valid non-DNF splits in chronological order."
          sampleCount={splitTimeline.length}
          tableData={timelineTable}
          minSample={{ actual: splitTimeline.length, required: 1 }}
          minSampleHref="/timer"
        >
          <TimerSplitTimelineChart points={splitTimeline} />
        </ChartCard>
      </div>

      <ChartCard
        title="Memo vs execution scatter"
        description="Each point is a captured multi-phase split. DNF splits use diamond markers and a DNF label (not color alone)."
        sampleCount={decomposition.scatterPoints.length}
        action={
          <Badge tone={correlation === null ? "neutral" : "info"}>
            {correlation === null ? "r unavailable" : `Pearson r ${correlation}`}
          </Badge>
        }
        tableData={scatterTable}
        minSample={{ actual: decomposition.scatterPoints.length, required: 1 }}
        minSampleHref="/timer"
      >
        <TimerMemoExecScatterChart points={decomposition.scatterPoints} />
      </ChartCard>
    </div>
  );
}
