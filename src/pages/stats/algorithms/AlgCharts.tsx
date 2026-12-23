import type { ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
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
  AlgorithmDistributionBin,
  AlgorithmPerformanceRowV2,
  AlgorithmRetentionBucket,
} from "@/lib/stats/algorithm-analytics";
import { formatPercent, median } from "@/lib/stats/format";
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

function durationFormatter(value: unknown): string {
  return formatDuration(Number(value));
}

export function AlgorithmDistributionChart({
  bins,
}: {
  bins: AlgorithmDistributionBin[];
}) {
  const data = bins.map((bin) => ({
    label:
      bin.lowerMs === bin.upperMs
        ? formatDuration(bin.lowerMs)
        : `${formatDuration(bin.lowerMs)}–${formatDuration(bin.upperMs)}`,
    count: bin.count,
  }));

  return (
    <ChartFrame label="Algorithm speed distribution histogram">
      <BarChart
        data={data}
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
          name="Attempts"
          fill="var(--chart-3)"
          radius={[3, 3, 0, 0]}
        />
      </BarChart>
    </ChartFrame>
  );
}

export function AlgorithmMoveTimeScatterChart({
  rows,
}: {
  rows: AlgorithmPerformanceRowV2[];
}) {
  const data = rows
    .filter(
      (row) =>
        row.moveCount > 0 &&
        row.timePerMoveMs !== null &&
        Number.isFinite(row.timePerMoveMs),
    )
    .map((row) => ({
      target: row.algorithm.target,
      moveCount: row.moveCount,
      timePerMoveMs: row.timePerMoveMs,
      attempts: row.attempts,
      method: row.algorithm.method,
    }));

  return (
    <ChartFrame label="Move count versus time per move scatter">
      <ScatterChart margin={{ top: 8, right: 12, left: -4, bottom: 0 }}>
        <CartesianGrid stroke={GRID_STROKE} />
        <XAxis
          type="number"
          dataKey="moveCount"
          name="Move count"
          tick={AXIS_TICK}
          allowDecimals={false}
        />
        <YAxis
          type="number"
          dataKey="timePerMoveMs"
          name="Time per move"
          tick={AXIS_TICK}
          tickFormatter={durationFormatter}
          width={52}
        />
        <ZAxis
          type="number"
          dataKey="attempts"
          range={[36, 180]}
          name="Attempts"
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={(value, name) =>
            name === "Time per move"
              ? formatDuration(Number(value))
              : String(value)
          }
        />
        <Scatter
          name="Algorithms"
          data={data}
          fill="var(--chart-1)"
          fillOpacity={0.75}
        />
      </ScatterChart>
    </ChartFrame>
  );
}

export function AlgorithmHintLatencyScatterChart({
  rows,
}: {
  rows: AlgorithmPerformanceRowV2[];
}) {
  const data = rows
    .filter(
      (row) =>
        row.attempts > 0 &&
        row.hintRate !== null &&
        row.medianMs !== null &&
        Number.isFinite(row.medianMs),
    )
    .map((row) => ({
      target: row.algorithm.target,
      hintRate: row.hintRate,
      medianMs: row.medianMs,
      attempts: row.attempts,
    }));
  const latencyValues = data.map((point) => point.medianMs as number);
  const latencySplit =
    median(latencyValues) ??
    (latencyValues.length > 0
      ? latencyValues.reduce((sum, value) => sum + value, 0) /
        latencyValues.length
      : 10_000);

  return (
    <ChartFrame label="Hint rate versus median time quadrant scatter">
      <ScatterChart margin={{ top: 8, right: 12, left: -4, bottom: 0 }}>
        <CartesianGrid stroke={GRID_STROKE} />
        <XAxis
          type="number"
          dataKey="hintRate"
          name="Hint rate"
          domain={[0, 1]}
          tick={AXIS_TICK}
          tickFormatter={percentAxisFormatter}
        />
        <YAxis
          type="number"
          dataKey="medianMs"
          name="Median time"
          tick={AXIS_TICK}
          tickFormatter={durationFormatter}
          width={52}
        />
        <ZAxis
          type="number"
          dataKey="attempts"
          range={[36, 180]}
          name="Attempts"
        />
        <ReferenceLine
          x={0.2}
          stroke="var(--chart-3)"
          strokeDasharray="4 3"
          label={{
            value: "20% hint rate",
            position: "insideTopRight",
            fill: "var(--muted-foreground)",
            fontSize: 10,
          }}
        />
        <ReferenceLine
          y={latencySplit}
          stroke="var(--chart-3)"
          strokeDasharray="4 3"
        />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          itemStyle={TOOLTIP_ITEM_STYLE}
          labelStyle={TOOLTIP_LABEL_STYLE}
          formatter={(value, name) =>
            name === "Median time"
              ? formatDuration(Number(value))
              : name === "Hint rate"
                ? formatPercent(Number(value), 0)
                : String(value)
          }
        />
        <Scatter
          name="Algorithms"
          data={data}
          fill="var(--chart-5)"
          fillOpacity={0.75}
        />
      </ScatterChart>
    </ChartFrame>
  );
}

export function AlgorithmIntervalRetentionChart({
  buckets,
}: {
  buckets: AlgorithmRetentionBucket[];
}) {
  const data = buckets.map((bucket) => ({
    label: bucket.label,
    passRate: bucket.sufficient ? bucket.passRate : null,
    attempts: bucket.attempts,
  }));

  return (
    <ChartFrame label="Algorithm retention by interval">
      <BarChart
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
        <Bar
          dataKey="passRate"
          name="Retention"
          fill="var(--chart-2)"
          radius={[3, 3, 0, 0]}
        />
      </BarChart>
    </ChartFrame>
  );
}
