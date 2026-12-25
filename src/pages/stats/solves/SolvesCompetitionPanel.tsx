import { Activity, ShieldCheck, Target, Timer } from "lucide-react";
import { useMemo } from "react";
import type { Solve } from "@/db/database";
import { formatPercent } from "@/lib/stats/format";
import {
  buildTimerCompetitionSeries,
  simulateTimerCompetition,
  TIMER_COMPETITION_SIMULATIONS,
  TIMER_COMPETITION_WINDOW,
  type TimerCompetitionPoint,
} from "@/lib/stats/timer-analytics";
import { ChartCard, MetricCard } from "../StatsUi";
import {
  TimerCleanRoundTrendChart,
  TimerCompetitionRollingChart,
} from "./SolvesCharts";
import { formatDateShort, formatMs } from "./solves-shared";

function SimulationStat({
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

export function SolvesCompetitionPanel({ solves }: { solves: Solve[] }) {
  const series = useMemo(() => buildTimerCompetitionSeries(solves), [solves]);
  const simulation = useMemo(() => simulateTimerCompetition(solves), [solves]);
  const latest = series.length > 0 ? series[series.length - 1] : null;

  const rollingTable = useMemo(
    () => ({
      columns: [
        {
          header: "Solve",
          accessor: (point: TimerCompetitionPoint) => `#${point.index}`,
        },
        {
          header: "Date",
          accessor: (point: TimerCompetitionPoint) =>
            formatDateShort(point.timestamp),
        },
        {
          header: "Rolling bo3",
          accessor: (point: TimerCompetitionPoint) => formatMs(point.bo3Ms),
        },
        {
          header: "Rolling mo3",
          accessor: (point: TimerCompetitionPoint) => formatMs(point.mo3Ms),
        },
      ],
      rows: series,
    }),
    [series],
  );

  const cleanRoundTable = useMemo(
    () => ({
      columns: [
        {
          header: "Solve",
          accessor: (point: TimerCompetitionPoint) => `#${point.index}`,
        },
        {
          header: "Date",
          accessor: (point: TimerCompetitionPoint) =>
            formatDateShort(point.timestamp),
        },
        {
          header: `Rolling DNF rate (${TIMER_COMPETITION_WINDOW})`,
          accessor: (point: TimerCompetitionPoint) =>
            formatPercent(point.dnfRate, 1),
        },
        {
          header: "Clean-round probability",
          accessor: (point: TimerCompetitionPoint) =>
            formatPercent(point.cleanRoundProbability, 1),
        },
      ],
      rows: series,
    }),
    [series],
  );

  const bo3Hint =
    series.length < 3
      ? "Needs at least 3 solves"
      : latest?.bo3Ms === null
        ? "No valid time among the last 3 solves"
        : "Fastest valid solve in the last 3";
  const mo3Hint =
    series.length < 3
      ? "Needs at least 3 solves"
      : latest?.mo3Ms === null
        ? "Last 3 must all be valid"
        : "Mean of the last 3 solves";

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Rolling bo3"
          value={formatMs(latest?.bo3Ms ?? null)}
          sampleCount={series.length}
          hint={bo3Hint}
          icon={Timer}
        />
        <MetricCard
          label="Rolling mo3"
          value={formatMs(latest?.mo3Ms ?? null)}
          sampleCount={series.length}
          hint={mo3Hint}
          icon={Activity}
        />
        <MetricCard
          label="Simulated success rate"
          value={formatPercent(simulation.successRate, 1)}
          sampleCount={simulation.sampleSize}
          hint="At least one valid solve in a simulated best-of-3 round"
          icon={Target}
        />
        <MetricCard
          label="Simulated clean rate"
          value={formatPercent(simulation.cleanRate, 1)}
          sampleCount={simulation.sampleSize}
          hint="Three valid solves in a simulated best-of-3 round"
          icon={ShieldCheck}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          title="Rolling bo3 & mo3"
          description="Best valid time in the last 3 attempts (bo3) and mean of the last 3 attempts (mo3) in chronological order."
          sampleCount={solves.length}
          tableData={rollingTable}
        >
          {series.length > 0 ? (
            <TimerCompetitionRollingChart points={series} />
          ) : (
            <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
              No solves in this mode and range.
            </p>
          )}
        </ChartCard>

        <ChartCard
          title="Clean-round probability trend"
          description={`Estimated chance of three consecutive clean solves from the rolling DNF rate over the last ${TIMER_COMPETITION_WINDOW} attempts.`}
          sampleCount={solves.length}
          tableData={cleanRoundTable}
        >
          {series.length > 0 ? (
            <TimerCleanRoundTrendChart points={series} />
          ) : (
            <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
              No solves in this mode and range.
            </p>
          )}
        </ChartCard>
      </div>

      <ChartCard
        title="Competition simulation"
        description={`Seeded Monte Carlo best-of-3 rounds sampled from your empirical valid times and DNF rate (${TIMER_COMPETITION_SIMULATIONS.toLocaleString()} simulations).`}
        sampleCount={simulation.sampleSize}
      >
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <SimulationStat
            label="Input DNF rate"
            value={formatPercent(simulation.dnfRate, 1)}
            hint={
              simulation.sampleSize > 0
                ? `${simulation.sampleSize - simulation.validSampleSize} DNF of ${simulation.sampleSize} solves`
                : "No solves in this mode and range"
            }
          />
          <SimulationStat
            label="Mean best time"
            value={formatMs(simulation.meanBestMs)}
            hint="Fastest valid solve per simulated round"
          />
          <SimulationStat
            label="Median best time"
            value={formatMs(simulation.bestTimePercentiles.p50Ms)}
            hint="p50 across simulated rounds"
          />
          <SimulationStat
            label="p10 best time"
            value={formatMs(simulation.bestTimePercentiles.p10Ms)}
            hint="Fast round"
          />
          <SimulationStat
            label="p90 best time"
            value={formatMs(simulation.bestTimePercentiles.p90Ms)}
            hint="Slow round"
          />
        </div>
      </ChartCard>
    </div>
  );
}
