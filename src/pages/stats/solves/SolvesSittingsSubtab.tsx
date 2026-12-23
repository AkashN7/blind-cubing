import {
  CalendarClock,
  Clock3,
  History,
  Timer,
  TrendingUp,
} from "lucide-react";
import { useMemo } from "react";
import { formatPercent } from "@/lib/stats/format";
import { MIN_TIME_OF_DAY_N } from "@/lib/stats/sample-size";
import {
  analyzeSittingDynamics,
  analyzeTimerTimeOfDay,
  DEFAULT_SITTING_GAP_MS,
  type SittingWarmUpPoint,
  type TimerTimeOfDayHourBucket,
  type TimerTimeOfDayWeekdayBucket,
} from "@/lib/stats/timer-analytics";
import { ChartCard, MetricCard } from "../StatsUi";
import {
  TimerTimeOfDayBarChart,
  TimerWarmUpChart,
  TimerWeekdayBarChart,
} from "./SolvesCharts";
import {
  formatHour,
  formatMs,
  formatSignedMs,
  type SolvesSubtabProps,
} from "./solves-shared";

const WEEKDAY_LABELS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function formatElapsed(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return "--";
  const totalMinutes = Math.floor(ms / 60_000);
  if (totalMinutes < 1) return "<1 min";
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours < 24) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const remainingHours = hours % 24;
  return remainingHours > 0
    ? `${days}d ${remainingHours}h`
    : `${days}d`;
}

export function SolvesSittingsSubtab({
  solves,
  now,
  filters,
  onUpdateFilters,
}: SolvesSubtabProps) {
  const dynamics = useMemo(
    () => analyzeSittingDynamics(solves, DEFAULT_SITTING_GAP_MS, now),
    [now, solves],
  );
  const timeOfDay = useMemo(() => analyzeTimerTimeOfDay(solves), [solves]);

  const warmUpTable = useMemo(
    () => ({
      columns: [
        {
          header: "Solve #",
          accessor: (row: SittingWarmUpPoint) => String(row.solveIndex),
        },
        {
          header: "Sittings",
          accessor: (row: SittingWarmUpPoint) => String(row.count),
        },
        {
          header: "Valid",
          accessor: (row: SittingWarmUpPoint) => String(row.validCount),
        },
        {
          header: "DNF rate",
          accessor: (row: SittingWarmUpPoint) =>
            formatPercent(row.dnfRate, 1),
        },
        {
          header: "Median",
          accessor: (row: SittingWarmUpPoint) => formatMs(row.medianMs),
        },
      ],
      rows: dynamics.warmUpCurve,
    }),
    [dynamics],
  );

  const hourTable = useMemo(
    () => ({
      columns: [
        {
          header: "Hour",
          accessor: (row: TimerTimeOfDayHourBucket) => formatHour(row.hour),
        },
        {
          header: "Solves",
          accessor: (row: TimerTimeOfDayHourBucket) => String(row.count),
        },
        {
          header: "Valid",
          accessor: (row: TimerTimeOfDayHourBucket) =>
            String(row.validCount),
        },
        {
          header: "Median",
          accessor: (row: TimerTimeOfDayHourBucket) =>
            formatMs(row.medianMs),
        },
        {
          header: "DNF rate",
          accessor: (row: TimerTimeOfDayHourBucket) =>
            formatPercent(row.dnfRate, 1),
        },
      ],
      rows: timeOfDay.hours,
    }),
    [timeOfDay],
  );

  const weekdayTable = useMemo(
    () => ({
      columns: [
        {
          header: "Weekday",
          accessor: (row: TimerTimeOfDayWeekdayBucket) =>
            WEEKDAY_LABELS[row.weekday] ?? String(row.weekday),
        },
        {
          header: "Solves",
          accessor: (row: TimerTimeOfDayWeekdayBucket) =>
            String(row.count),
        },
        {
          header: "Valid",
          accessor: (row: TimerTimeOfDayWeekdayBucket) =>
            String(row.validCount),
        },
        {
          header: "Median",
          accessor: (row: TimerTimeOfDayWeekdayBucket) =>
            formatMs(row.medianMs),
        },
        {
          header: "DNF rate",
          accessor: (row: TimerTimeOfDayWeekdayBucket) =>
            formatPercent(row.dnfRate, 1),
        },
      ],
      rows: timeOfDay.weekdays,
    }),
    [timeOfDay],
  );

  const canFilter = Boolean(filters && onUpdateFilters);
  const handleHourSelect = (hour: number) => {
    if (!filters || !onUpdateFilters) return;
    onUpdateFilters({
      ...filters,
      hour: filters.hour === hour ? undefined : hour,
    });
  };
  const handleWeekdaySelect = (weekday: number) => {
    if (!filters || !onUpdateFilters) return;
    onUpdateFilters({
      ...filters,
      weekday: filters.weekday === weekday ? undefined : weekday,
    });
  };

  const averageSittingLength =
    dynamics.sittingCount > 0
      ? (solves.length / dynamics.sittingCount).toFixed(1)
      : null;
  const optimal = dynamics.optimalSittingLength;
  const bestHour = timeOfDay.bestHour;
  const bestHourBucket =
    bestHour === null ? null : timeOfDay.hours[bestHour] ?? null;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <MetricCard
          label="Sittings"
          value={String(dynamics.sittingCount)}
          sampleCount={solves.length}
          hint={
            averageSittingLength === null
              ? "Sittings split by 45-minute gaps"
              : `${averageSittingLength} solves per sitting`
          }
          icon={CalendarClock}
        />
        <MetricCard
          label="Best sitting length"
          value={optimal === null ? "--" : `${optimal.solveCount} solves`}
          hint={
            optimal === null
              ? "No completed sitting yet"
              : `${optimal.sittingCount} sitting${
                  optimal.sittingCount === 1 ? "" : "s"
                } · median ${formatMs(optimal.medianMs)}`
          }
          icon={History}
        />
        <MetricCard
          label="Fatigue slope"
          value={
            dynamics.fatigueSlopeMsPerSolve === null
              ? "--"
              : `${formatSignedMs(dynamics.fatigueSlopeMsPerSolve)} / solve`
          }
          hint="After solve 3 within a sitting"
          icon={TrendingUp}
        />
        <MetricCard
          label="Gap since last sitting"
          value={formatElapsed(dynamics.timeSinceLastSittingMs)}
          hint="Freshness before the next sitting"
          icon={Clock3}
        />
        <MetricCard
          label="Best hour"
          value={bestHour === null ? "--" : formatHour(bestHour)}
          tooltip="Fastest median local hour with enough valid solve samples."
          hint={
            bestHourBucket === null
              ? `Needs ≥ ${MIN_TIME_OF_DAY_N} valid solves in an hour`
              : `Median ${formatMs(bestHourBucket.medianMs)} · ${
                  bestHourBucket.validCount
                } valid`
          }
          icon={Timer}
        />
      </div>

      <ChartCard
        title="Warm-up curve"
        description="Median time by solve position within a sitting. Sittings are split by gaps over 45 minutes."
        sampleCount={solves.length}
        tableData={warmUpTable}
        minSample={{ actual: solves.length, required: 1 }}
        minSampleHref="/timer"
      >
        <TimerWarmUpChart points={dynamics.warmUpCurve} />
      </ChartCard>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          title="Time of day"
          description="Median solve time by local hour. Select a bar to filter the stats by hour."
          sampleCount={solves.length}
          tableData={hourTable}
          minSample={{ actual: solves.length, required: 1 }}
          minSampleHref="/timer"
        >
          <TimerTimeOfDayBarChart
            hours={timeOfDay.hours}
            selectedHour={filters?.hour}
            onSelect={canFilter ? handleHourSelect : undefined}
          />
        </ChartCard>

        <ChartCard
          title="Weekday"
          description="Median solve time by local weekday. Select a bar to filter the stats by weekday."
          sampleCount={solves.length}
          tableData={weekdayTable}
          minSample={{ actual: solves.length, required: 1 }}
          minSampleHref="/timer"
        >
          <TimerWeekdayBarChart
            weekdays={timeOfDay.weekdays}
            selectedWeekday={filters?.weekday}
            onSelect={canFilter ? handleWeekdaySelect : undefined}
          />
        </ChartCard>
      </div>
    </div>
  );
}
