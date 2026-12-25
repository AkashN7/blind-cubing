import {
  Activity,
  Gauge,
  ShieldAlert,
  Target,
  Timer,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";
import { useMemo } from "react";
import type { Solve } from "@/db/database";
import { formatPercent } from "@/lib/stats/format";
import { MIN_P99_N, MIN_PERCENTILES_N } from "@/lib/stats/sample-size";
import {
  buildTimerDistribution,
  summarizeTimerRisk,
  type TimerDistributionBin,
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
  TimerCountBarChart,
  TimerDnfRateTrendChart,
  TimerPercentileStrip,
  type TimerDnfTrendPoint,
  type TimerPercentileStripItem,
} from "./SolvesCharts";
import {
  formatDateShort,
  formatMs,
  formatSignedMs,
  type SolvesSubtabProps,
} from "./solves-shared";

const DNF_TREND_WINDOW = 20;

function buildDnfTrendPoints(solves: readonly Solve[]): TimerDnfTrendPoint[] {
  const ordered = [...solves].sort(
    (left, right) =>
      left.timestamp - right.timestamp || (left.id ?? 0) - (right.id ?? 0),
  );
  const recent: number[] = [];
  return ordered.map((solve, index) => {
    recent.push(solve.penalty === "DNF" ? 1 : 0);
    if (recent.length > DNF_TREND_WINDOW) recent.shift();
    const dnfRate =
      recent.reduce((sum, value) => sum + value, 0) / recent.length;
    return { index: index + 1, timestamp: solve.timestamp, dnfRate };
  });
}

export function SolvesRiskSubtab({
  solves,
  compareSolves,
  compareLabel,
}: SolvesSubtabProps) {
  const risk = useMemo(() => summarizeTimerRisk(solves), [solves]);
  const distribution = useMemo(
    () => buildTimerDistribution(solves),
    [solves],
  );
  const compareRisk = useMemo(
    () => (compareSolves ? summarizeTimerRisk(compareSolves) : null),
    [compareSolves],
  );

  const dnfTrend = useMemo<TimerDnfTrendPoint[]>(
    () => buildDnfTrendPoints(solves),
    [solves],
  );
  const compareDnfTrend = useMemo<TimerDnfTrendPoint[] | null>(
    () => (compareSolves ? buildDnfTrendPoints(compareSolves) : null),
    [compareSolves],
  );

  const percentileItems = useMemo<TimerPercentileStripItem[]>(
    () => [
      {
        key: "p10",
        label: "p10",
        valueMs: risk.p10Ms,
        required: MIN_PERCENTILES_N,
      },
      {
        key: "p25",
        label: "p25",
        valueMs: risk.p25Ms,
        required: MIN_PERCENTILES_N,
      },
      {
        key: "p50",
        label: "p50",
        valueMs: risk.p50Ms,
        required: MIN_PERCENTILES_N,
      },
      {
        key: "p75",
        label: "p75",
        valueMs: risk.p75Ms,
        required: MIN_PERCENTILES_N,
      },
      {
        key: "p90",
        label: "p90",
        valueMs: risk.p90Ms,
        required: MIN_PERCENTILES_N,
      },
      {
        key: "p95",
        label: "p95",
        valueMs: risk.p95Ms,
        required: MIN_PERCENTILES_N,
      },
      {
        key: "p99",
        label: "p99",
        valueMs: risk.p99Ms,
        required: MIN_P99_N,
      },
    ],
    [risk],
  );

  const percentileTable = useMemo(
    () => ({
      columns: [
        {
          header: "Percentile",
          accessor: (row: TimerPercentileStripItem) => row.label,
        },
        {
          header: "Time",
          accessor: (row: TimerPercentileStripItem) => formatMs(row.valueMs),
        },
        {
          header: "Required samples",
          accessor: (row: TimerPercentileStripItem) => String(row.required),
        },
      ],
      rows: percentileItems,
    }),
    [percentileItems],
  );

  const distributionTable = useMemo(
    () => ({
      columns: [
        {
          header: "Range",
          accessor: (row: TimerDistributionBin) =>
            `${formatMs(row.lowerMs)} – ${formatMs(row.upperMs)}`,
        },
        {
          header: "Solves",
          accessor: (row: TimerDistributionBin) => String(row.count),
        },
      ],
      rows: distribution,
    }),
    [distribution],
  );

  const trendTable = useMemo(
    () => ({
      columns: [
        {
          header: "Solve",
          accessor: (
            row: TimerDnfTrendPoint & { baselineDnfRate?: number | null },
          ) => `#${row.index}`,
        },
        {
          header: "Date",
          accessor: (
            row: TimerDnfTrendPoint & { baselineDnfRate?: number | null },
          ) => formatDateShort(row.timestamp),
        },
        {
          header: "Rolling DNF rate",
          accessor: (
            row: TimerDnfTrendPoint & { baselineDnfRate?: number | null },
          ) => formatPercent(row.dnfRate, 1),
        },
        ...(compareDnfTrend
          ? [
              {
                header: "Baseline DNF rate",
                accessor: (
                  row: TimerDnfTrendPoint & { baselineDnfRate?: number | null },
                ) =>
                  row.baselineDnfRate === null ||
                  row.baselineDnfRate === undefined
                    ? "--"
                    : formatPercent(row.baselineDnfRate, 1),
              },
            ]
          : []),
      ],
      rows: compareDnfTrend
        ? dnfTrend.map((point, index) => ({
            ...point,
            baselineDnfRate: compareDnfTrend[index]?.dnfRate ?? null,
          }))
        : dnfTrend,
    }),
    [compareDnfTrend, dnfTrend],
  );

  const percentileSampleShort = risk.sampleSize < MIN_PERCENTILES_N;
  const iqrHint = percentileSampleShort
    ? `Needs ≥ ${MIN_PERCENTILES_N} valid solves`
    : "p75 − p25";
  const p90RatioHint = percentileSampleShort
    ? `Needs ≥ ${MIN_PERCENTILES_N} valid solves`
    : "Slow tail multiplier";
  const dnfCount = risk.totalCount - risk.sampleSize;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="IQR"
          value={formatMs(risk.iqrMs)}
          sampleCount={risk.sampleSize}
          tooltip={METRIC_TOOLTIPS.iqr}
          hint={iqrHint}
          compare={
            compareRisk
              ? buildDurationCompare(
                  risk.iqrMs,
                  compareRisk.iqrMs,
                  risk.sampleSize,
                  compareRisk.sampleSize,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
          icon={Gauge}
        />
        <MetricCard
          label="CV"
          value={risk.cv === null ? "--" : formatPercent(risk.cv, 1)}
          tooltip={METRIC_TOOLTIPS.cv}
          hint={
            risk.cv === null ? "Needs ≥ 2 valid solves" : "Standard deviation / mean"
          }
          compare={
            compareRisk
              ? buildRateCompare(
                  risk.cv,
                  compareRisk.cv,
                  risk.sampleSize,
                  compareRisk.sampleSize,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
          icon={Activity}
        />
        <MetricCard
          label="p90 / p50"
          value={
            risk.p90ToP50Ratio === null
              ? "--"
              : `${risk.p90ToP50Ratio.toFixed(2)}×`
          }
          tooltip="Ratio of the 90th percentile to the median. Higher values indicate a slower tail."
          hint={p90RatioHint}
          compare={
            compareRisk
              ? buildCountCompare(
                  risk.p90ToP50Ratio,
                  compareRisk.p90ToP50Ratio,
                  risk.sampleSize,
                  compareRisk.sampleSize,
                  {
                    baselineLabel: compareLabel,
                    lowerIsBetter: true,
                    digits: 2,
                    suffix: "×",
                  },
                )
              : undefined
          }
          icon={TrendingUp}
        />
        <MetricCard
          label="Blow-up rate"
          value={formatPercent(risk.blowUpRate, 1)}
          sampleCount={risk.sampleSize}
          tooltip="Share of valid solves slower than 1.5× the median."
          hint={
            risk.blowUpThresholdMs === null
              ? "No valid solves"
              : `> ${formatMs(risk.blowUpThresholdMs)} threshold`
          }
          compare={
            compareRisk
              ? buildRateCompare(
                  risk.blowUpRate,
                  compareRisk.blowUpRate,
                  risk.sampleSize,
                  compareRisk.sampleSize,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
          icon={TriangleAlert}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Tail loss"
          value={formatSignedMs(risk.tailLossMs)}
          tooltip={METRIC_TOOLTIPS.tailLoss}
          hint="Mean − median"
          compare={
            compareRisk
              ? buildDurationCompare(
                  risk.tailLossMs,
                  compareRisk.tailLossMs,
                  risk.sampleSize,
                  compareRisk.sampleSize,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
          icon={TrendingUp}
        />
        <MetricCard
          label="DNF rate"
          value={formatPercent(risk.dnfRate, 1)}
          sampleCount={risk.totalCount}
          hint={`${dnfCount} DNF of ${risk.totalCount} solves`}
          compare={
            compareRisk
              ? buildRateCompare(
                  risk.dnfRate,
                  compareRisk.dnfRate,
                  risk.totalCount,
                  compareRisk.totalCount,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
          icon={ShieldAlert}
        />
        <MetricCard
          label="Current DNF-free streak"
          value={String(risk.currentDnfFreeStreak)}
          hint="Solves since the last DNF"
          icon={Timer}
        />
        <MetricCard
          label="Best DNF-free streak"
          value={String(risk.bestDnfFreeStreak)}
          hint="Longest run without a DNF"
          compare={
            compareRisk
              ? buildCountCompare(
                  risk.bestDnfFreeStreak,
                  compareRisk.bestDnfFreeStreak,
                  risk.totalCount,
                  compareRisk.totalCount,
                  { baselineLabel: compareLabel },
                )
              : undefined
          }
          icon={Target}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <MetricCard
          label="Clean-round probability"
          value={formatPercent(risk.cleanRoundProbability, 1)}
          sampleCount={risk.totalCount}
          tooltip="Estimated chance of completing three consecutive solves without a DNF: (1 − DNF rate)³."
          hint="Three solves without a DNF"
          compare={
            compareRisk
              ? buildRateCompare(
                  risk.cleanRoundProbability,
                  compareRisk.cleanRoundProbability,
                  risk.totalCount,
                  compareRisk.totalCount,
                  { baselineLabel: compareLabel },
                )
              : undefined
          }
          icon={Target}
        />
        <MetricCard
          label="Max DNF cluster"
          value={String(risk.maxDnfCluster)}
          hint="Longest consecutive DNF run"
          icon={ShieldAlert}
        />
        <MetricCard
          label="Valid solves"
          value={`${risk.sampleSize} / ${risk.totalCount}`}
          hint="Valid times used for percentiles"
          icon={Activity}
        />
      </div>

      <ChartCard
        title="Percentile spread"
        description={`Time percentiles from p10 through p99. p10–p95 require at least ${MIN_PERCENTILES_N} valid solves; p99 requires at least ${MIN_P99_N}.`}
        sampleCount={risk.sampleSize}
        tableData={percentileTable}
        minSample={{ actual: risk.sampleSize, required: MIN_PERCENTILES_N }}
        minSampleHref="/timer"
      >
        <TimerPercentileStrip items={percentileItems} />
      </ChartCard>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          title="Time distribution"
          description="Histogram of valid solve times (penalties applied). Bin labels show the upper bound."
          sampleCount={risk.sampleSize}
          tableData={distributionTable}
          minSample={{ actual: risk.sampleSize, required: 1 }}
          minSampleHref="/timer"
        >
          {distribution.length > 0 ? (
            <TimerCountBarChart
              points={distribution.map((bin) => ({
                label: formatMs(bin.upperMs),
                count: bin.count,
              }))}
            />
          ) : (
            <EmptyStateWithTrainerLink
              message="No valid solve times in this mode and range."
              icon={Timer}
              to="/timer"
              actionLabel="Open timer"
            />
          )}
        </ChartCard>

        <ChartCard
          title="DNF rate trend"
          description={
            compareDnfTrend
              ? `Rolling DNF rate across the last ${DNF_TREND_WINDOW} attempts vs ${compareLabel ?? "Baseline"} (nA=${risk.totalCount} vs nB=${compareRisk?.totalCount ?? 0}).`
              : `Rolling DNF rate across the last ${DNF_TREND_WINDOW} attempts in chronological order.`
          }
          sampleCount={compareDnfTrend ? undefined : risk.totalCount}
          action={
            compareDnfTrend ? (
              <Badge tone="neutral" className="tabular-nums">
                nA={risk.totalCount} vs nB={compareRisk?.totalCount ?? 0}
              </Badge>
            ) : undefined
          }
          tableData={trendTable}
          minSample={{ actual: risk.totalCount, required: 1 }}
          minSampleHref="/timer"
        >
          <TimerDnfRateTrendChart
            points={dnfTrend}
            comparePoints={compareDnfTrend ?? undefined}
            compareLabel={compareLabel}
          />
        </ChartCard>
      </div>
    </div>
  );
}
