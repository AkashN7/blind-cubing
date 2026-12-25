import type { ReactNode } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import type {
  MemoDirectionAsymmetryRow,
  MemoDueDay,
  MemoFatigueBucket,
  MemoPairQuadrantRow,
  MemoRetentionIntervalBucket,
  MemoRetentionTrendPoint,
} from "@/lib/stats/memo-analytics";
import { formatPercent } from "@/lib/stats/format";
import { formatDuration } from "@/lib/timer/solve-stats";

const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 11 };
const GRID_STROKE = "var(--border)";
const TOOLTIP_STYLE = {
  backgroundColor: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  color: "var(--popover-foreground)",
  fontSize: 12,
};
const TOOLTIP_ITEM_STYLE = {
  color: "var(--popover-foreground)",
  fontSize: 12,
};
const TOOLTIP_LABEL_STYLE = {
  color: "var(--popover-foreground)",
  fontWeight: 600,
  fontSize: 12,
};
const LEGEND_STYLE = { fontSize: 12, color: "var(--muted-foreground)" };

function ChartFrame({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="h-60 w-full" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        {children}
      </ResponsiveContainer>
    </div>
  );
}

function percentAxisFormatter(value: unknown): string {
  return `${Math.round(Number(value) * 100)}%`;
}

function percentFormatter(value: unknown): string {
  return formatPercent(Number(value), 1);
}

function latencyAxisFormatter(value: unknown): string {
  return formatDuration(Number(value));
}

export function MemoDueForecastChart({
  days,
  horizon = days.length,
}: {
  days: MemoDueDay[];
  horizon?: number;
}) {
  return (
    <ChartFrame
      label={`Memo due forecast for the next ${horizon} days`}
    >
      <BarChart
        data={days}
        margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="label" tick={AXIS_TICK} minTickGap={16} />
        <YAxis allowDecimals={false} tick={AXIS_TICK} />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
        />
        <Bar
          dataKey="count"
          name="Due pairs"
          fill="var(--chart-3)"
          radius={[3, 3, 0, 0]}
        />
      </BarChart>
    </ChartFrame>
  );
}

export function MemoRetentionTrendChart({
  points,
  comparePoints,
  compareLabel = "Baseline",
}: {
  points: MemoRetentionTrendPoint[];
  comparePoints?: MemoRetentionTrendPoint[];
  compareLabel?: string;
}) {
  const hasCompare = Boolean(comparePoints && comparePoints.length > 0);
  const chartData = hasCompare
    ? points.map((point, index) => ({
        ...point,
        baselineTypedAccuracy: comparePoints?.[index]?.typedAccuracy ?? null,
      }))
    : points;

  return (
    <ChartFrame label="True versus assisted retention over time">
      <LineChart
        data={chartData}
        margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="label" tick={AXIS_TICK} minTickGap={20} />
        <YAxis
          domain={[0, 1]}
          tick={AXIS_TICK}
          tickFormatter={percentAxisFormatter}
          width={40}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={percentFormatter}
        />
        <Legend wrapperStyle={LEGEND_STYLE} />
        <Line
          type="monotone"
          dataKey="typedAccuracy"
          name="Typed-only accuracy"
          stroke="var(--chart-2)"
          strokeWidth={2}
          dot={false}
          connectNulls={false}
        />
        <Line
          type="monotone"
          dataKey="allAccuracy"
          name="All-review accuracy"
          stroke="var(--chart-1)"
          strokeWidth={2}
          dot={false}
          connectNulls={false}
        />
        <Line
          type="monotone"
          dataKey="revealRate"
          name="Reveal rate"
          stroke="var(--chart-4)"
          strokeWidth={1.5}
          strokeDasharray="4 3"
          dot={false}
          connectNulls={false}
        />
        {hasCompare && (
          <Line
            type="monotone"
            dataKey="baselineTypedAccuracy"
            name={`${compareLabel} typed accuracy`}
            stroke="var(--muted-foreground)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            dot={false}
            connectNulls={false}
            isAnimationActive={false}
          />
        )}
      </LineChart>
    </ChartFrame>
  );
}

export function MemoIntervalRetentionChart({
  buckets,
}: {
  buckets: MemoRetentionIntervalBucket[];
}) {
  const data = buckets.map((bucket) => {
    const hasInterval =
      bucket.sufficient &&
      bucket.accuracy !== null &&
      bucket.ciLow !== null &&
      bucket.ciHigh !== null;
    return {
      label: bucket.label,
      accuracy: hasInterval ? bucket.accuracy : null,
      ciBase: hasInterval ? bucket.ciLow : null,
      ciSpan:
        hasInterval && bucket.ciHigh !== null && bucket.ciLow !== null
          ? Math.max(0, bucket.ciHigh - bucket.ciLow)
          : null,
      attempts: bucket.attempts,
    };
  });

  return (
    <ChartFrame label="Memo accuracy by review interval">
      <ComposedChart
        data={data}
        margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="label" tick={AXIS_TICK} interval={0} />
        <YAxis
          domain={[0, 1]}
          tick={AXIS_TICK}
          tickFormatter={percentAxisFormatter}
          width={40}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={percentFormatter}
        />
        <Area
          type="monotone"
          dataKey="ciBase"
          stackId="ci"
          stroke="none"
          fill="transparent"
          name="95% CI lower"
          legendType="none"
          tooltipType="none"
          isAnimationActive={false}
          connectNulls={false}
        />
        <Area
          type="monotone"
          dataKey="ciSpan"
          stackId="ci"
          stroke="none"
          fill="var(--chart-2)"
          fillOpacity={0.18}
          name="95% CI band"
          legendType="none"
          tooltipType="none"
          isAnimationActive={false}
          connectNulls={false}
        />
        <Line
          type="monotone"
          dataKey="accuracy"
          name="Accuracy"
          stroke="var(--chart-2)"
          strokeWidth={2}
          dot={{ r: 3 }}
          connectNulls={false}
          isAnimationActive={false}
        />
      </ComposedChart>
    </ChartFrame>
  );
}

export function MemoLatencyScatterChart({
  rows,
}: {
  rows: MemoPairQuadrantRow[];
}) {
  const data = rows.filter(
    (row) => row.medianElapsedMs !== null && row.accuracy !== null,
  );

  return (
    <ChartFrame label="Recall latency and accuracy scatter by memo pair">
      <ScatterChart margin={{ top: 8, right: 12, left: -4, bottom: 0 }}>
        <CartesianGrid stroke={GRID_STROKE} />
        <XAxis
          type="number"
          dataKey="medianElapsedMs"
          name="Median latency"
          tick={AXIS_TICK}
          tickFormatter={latencyAxisFormatter}
        />
        <YAxis
          type="number"
          dataKey="accuracy"
          name="Accuracy"
          domain={[0, 1]}
          tick={AXIS_TICK}
          tickFormatter={percentAxisFormatter}
          width={40}
        />
        <ZAxis
          type="number"
          dataKey="attempts"
          range={[36, 180]}
          name="Attempts"
        />
        <ReferenceLine
          y={0.8}
          stroke="var(--chart-3)"
          strokeDasharray="4 3"
          label={{
            value: "80% accuracy",
            position: "insideTopRight",
            fill: "var(--muted-foreground)",
            fontSize: 10,
          }}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={(value, name) =>
            name === "Median latency"
              ? formatDuration(Number(value))
              : name === "Accuracy"
                ? formatPercent(Number(value), 0)
                : String(value)
          }
        />
        <Scatter
          name="Pairs"
          data={data}
          fill="var(--chart-1)"
          fillOpacity={0.7}
        />
      </ScatterChart>
    </ChartFrame>
  );
}

export function MemoDirectionAsymmetryScatter({
  rows,
}: {
  rows: MemoDirectionAsymmetryRow[];
}) {
  const data = rows
    .filter(
      (row) =>
        row.pairToWord.typedAccuracy !== null &&
        row.wordToPair.typedAccuracy !== null,
    )
    .map((row) => ({
      pairId: row.pairId,
      pairToWord: row.pairToWord.typedAccuracy,
      wordToPair: row.wordToPair.typedAccuracy,
      attempts: row.pairToWord.typedAttempts + row.wordToPair.typedAttempts,
    }));

  return (
    <ChartFrame label="Direction asymmetry scatter comparing Pair to Word and Word to Pair typed accuracy per ordered pair">
      <ScatterChart margin={{ top: 8, right: 12, left: -4, bottom: 0 }}>
        <CartesianGrid stroke={GRID_STROKE} />
        <XAxis
          type="number"
          dataKey="pairToWord"
          name="Pair → Word"
          domain={[0, 1]}
          tick={AXIS_TICK}
          tickFormatter={percentAxisFormatter}
        />
        <YAxis
          type="number"
          dataKey="wordToPair"
          name="Word → Pair"
          domain={[0, 1]}
          tick={AXIS_TICK}
          tickFormatter={percentAxisFormatter}
          width={40}
        />
        <ZAxis
          type="number"
          dataKey="attempts"
          range={[36, 180]}
          name="Typed attempts"
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={percentFormatter}
        />
        <Scatter
          name="Ordered pairs"
          data={data}
          fill="var(--chart-5)"
          fillOpacity={0.75}
        />
      </ScatterChart>
    </ChartFrame>
  );
}

export function MemoSittingFatigueChart({
  buckets,
}: {
  buckets: MemoFatigueBucket[];
}) {
  const data = buckets.map((bucket) => ({
    label: bucket.label,
    accuracy: bucket.sufficient ? bucket.accuracy : null,
    medianElapsedMs: bucket.sufficient ? bucket.medianElapsedMs : null,
    attempts: bucket.attempts,
  }));

  return (
    <ChartFrame label="Sitting fatigue accuracy and median latency by review order">
      <ComposedChart
        data={data}
        margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
      >
        <CartesianGrid vertical={false} stroke={GRID_STROKE} />
        <XAxis dataKey="label" tick={AXIS_TICK} minTickGap={12} />
        <YAxis
          yAxisId="accuracy"
          domain={[0, 1]}
          tick={AXIS_TICK}
          tickFormatter={percentAxisFormatter}
          width={40}
        />
        <YAxis
          yAxisId="latency"
          orientation="right"
          tick={AXIS_TICK}
          tickFormatter={latencyAxisFormatter}
          width={48}
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={(value, name) =>
            name === "Median latency"
              ? formatDuration(Number(value))
              : formatPercent(Number(value), 0)
          }
        />
        <Legend wrapperStyle={LEGEND_STYLE} />
        <Bar
          yAxisId="accuracy"
          dataKey="accuracy"
          name="Accuracy"
          fill="var(--chart-2)"
          radius={[3, 3, 0, 0]}
        />
        <Line
          yAxisId="latency"
          type="monotone"
          dataKey="medianElapsedMs"
          name="Median latency"
          stroke="var(--chart-4)"
          strokeWidth={2}
          dot={false}
          connectNulls={false}
        />
      </ComposedChart>
    </ChartFrame>
  );
}
