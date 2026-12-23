import {
  AlertTriangle,
  Brain,
  CalendarClock,
  Gauge,
} from "lucide-react";
import { useMemo, useState } from "react";
import { formatPercent } from "@/lib/stats/format";
import {
  buildMemoCoverage,
  buildMemoDueForecast,
  buildMemoRetentionTrend,
  buildMemoStatusBreakdown,
  summarizeMemoSnapshot,
} from "@/lib/stats/memo-analytics";
import { cn } from "@/lib/utils";
import { buildCountCompare, buildRateCompare } from "../compare-helpers";
import {
  ChartCard,
  EmptyStateWithTrainerLink,
  MetricCard,
  ProgressBar,
} from "../StatsUi";
import { MemoStatusList } from "../StatsCharts";
import { MemoDueForecastChart } from "./MemoCharts";
import { formatMemoPercent, type MemoSubtabProps } from "./memo-shared";

const FORECAST_HORIZONS = [7, 14, 30] as const;
type ForecastHorizon = (typeof FORECAST_HORIZONS)[number];

function LoadStat({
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

export function MemoLoadSubtab({
  data,
  direction,
  range,
  now,
  cornerBuffer,
  edgeBuffer,
  includePreReset,
  allDirectionEvents,
  rangeDirectionEvents,
  compareDirectionEvents,
  compareWindow,
  compareLabel,
}: MemoSubtabProps) {
  const [horizon, setHorizon] = useState<ForecastHorizon>(14);

  const snapshot = useMemo(
    () => summarizeMemoSnapshot(data.memoPairs, now, direction),
    [data.memoPairs, direction, now],
  );
  const statusRows = useMemo(
    () => buildMemoStatusBreakdown(data.memoPairs, direction),
    [data.memoPairs, direction],
  );
  const coverage = useMemo(
    () =>
      buildMemoCoverage(
        data.memoPairs,
        cornerBuffer,
        edgeBuffer,
        direction,
      ),
    [cornerBuffer, data.memoPairs, direction, edgeBuffer],
  );
  const forecast = useMemo(
    () =>
      buildMemoDueForecast(
        data.memoPairs,
        direction,
        now,
        horizon,
        allDirectionEvents,
        includePreReset,
      ),
    [allDirectionEvents, data.memoPairs, direction, horizon, includePreReset, now],
  );
  const periodSummary = useMemo(
    () =>
      compareDirectionEvents
        ? buildMemoRetentionTrend(
            rangeDirectionEvents,
            data.primaryWindow ?? range,
            now,
            direction,
          ).summary
        : null,
    [
      compareDirectionEvents,
      data.primaryWindow,
      direction,
      now,
      range,
      rangeDirectionEvents,
    ],
  );
  const compareSummary = useMemo(
    () =>
      compareDirectionEvents
        ? buildMemoRetentionTrend(
            compareDirectionEvents,
            compareWindow ?? data.primaryWindow ?? range,
            now,
            direction,
          ).summary
        : null,
    [compareDirectionEvents, compareWindow, data.primaryWindow, direction, now, range],
  );

  const neverReviewed = Math.max(0, snapshot.total - snapshot.reviewed);
  const backlog = forecast.backlogVsCapacity;
  const forecastTotal = forecast.days.reduce((sum, day) => sum + day.count, 0);
  const throughputHint =
    backlog.recentDailyThroughput === 0 && backlog.backlogCount > 0
      ? "No reviews in the last 14 days."
      : "Average reviews per day over the last 14 days.";

  if (data.memoPairs.length === 0) {
    return (
      <ChartCard
        title="No memo pairs yet"
        description="Create memo pairs before collecting load analytics."
      >
        <EmptyStateWithTrainerLink
          message="Memo pair load will appear here after you add pairs."
          icon={Brain}
          to="/memo"
          actionLabel="Open memo manager"
        />
      </ChartCard>
    );
  }

  if (snapshot.total === 0) {
    return (
      <ChartCard
        title="No trainable pairs in this direction"
        description="Add memo words in the memo manager to train Word → Pair."
      >
        <EmptyStateWithTrainerLink
          message="This direction has no pairs with memo words yet."
          icon={Brain}
          to="/memo/train"
          actionLabel="Open memo trainer"
        />
      </ChartCard>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Due now"
          value={String(snapshot.dueNow)}
          icon={CalendarClock}
          sampleCount={snapshot.total}
          tooltip="Memo pairs whose next review is due at or before now in this direction."
          hint={`${snapshot.dueSoon} due within 7 days`}
        />
        <MetricCard
          label="Overdue"
          value={String(forecast.overdue)}
          icon={AlertTriangle}
          sampleCount={snapshot.total}
          tooltip="Pairs whose scheduled review date has already passed."
          hint={`${forecast.overdueAgeBuckets[3].count} overdue by 7+ days`}
        />
        <MetricCard
          label="Backlog"
          value={String(backlog.backlogCount)}
          icon={Gauge}
          sampleCount={snapshot.total}
          tooltip="Overdue pairs plus pairs due in the next seven days."
          hint={
            backlog.daysToClear === null
              ? "No recent throughput"
              : `${backlog.daysToClear.toFixed(1)} days to clear at current pace`
          }
        />
        <MetricCard
          label="Never reviewed"
          value={String(neverReviewed)}
          icon={Brain}
          sampleCount={snapshot.total}
          hint={`${snapshot.reviewed} of ${snapshot.total} reviewed`}
        />
      </div>

      {periodSummary && compareSummary && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <MetricCard
            label="Reviews in period"
            value={String(periodSummary.totalAttempts)}
            compare={buildCountCompare(
              periodSummary.totalAttempts,
              compareSummary.totalAttempts,
              periodSummary.totalAttempts,
              compareSummary.totalAttempts,
              { baselineLabel: compareLabel },
            )}
            icon={CalendarClock}
          />
          <MetricCard
            label="Typed-only accuracy"
            value={formatMemoPercent(periodSummary.typedOnlyAccuracy)}
            compare={buildRateCompare(
              periodSummary.typedOnlyAccuracy,
              compareSummary.typedOnlyAccuracy,
              periodSummary.typedAttempts,
              compareSummary.typedAttempts,
              { baselineLabel: compareLabel },
            )}
            icon={Brain}
          />
          <MetricCard
            label="All-review accuracy"
            value={formatMemoPercent(periodSummary.allReviewAccuracy)}
            compare={buildRateCompare(
              periodSummary.allReviewAccuracy,
              compareSummary.allReviewAccuracy,
              periodSummary.totalAttempts,
              compareSummary.totalAttempts,
              { baselineLabel: compareLabel },
            )}
            icon={Gauge}
          />
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        <ChartCard
          title="Due forecast"
          description={`${forecast.overdue} overdue · ${horizon}-day horizon · current buffers ${cornerBuffer} corner / ${edgeBuffer} edge.`}
          className="xl:col-span-2"
          sampleCount={forecastTotal}
          action={
            <div
              role="group"
              aria-label="Forecast horizon"
              className="inline-flex h-7 items-center rounded-md border bg-muted/50 p-0.5 text-xs"
            >
              {FORECAST_HORIZONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={horizon === option}
                  onClick={() => setHorizon(option)}
                  className={cn(
                    "inline-flex h-6 items-center rounded px-2 font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                    horizon === option
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option}d
                </button>
              ))}
            </div>
          }
          tableData={{
            columns: [
              { header: "Day", accessor: (day) => day.label },
              { header: "Due pairs", accessor: (day) => String(day.count) },
            ],
            rows: forecast.days,
          }}
        >
          <MemoDueForecastChart days={forecast.days} horizon={horizon} />
        </ChartCard>

        <ChartCard
          title="Overdue age"
          description="How long the current overdue backlog has been waiting."
          sampleCount={forecast.overdue}
        >
          <ul className="space-y-2">
            {forecast.overdueAgeBuckets.map((bucket) => (
              <li
                key={bucket.key}
                className="flex items-center justify-between gap-3 rounded-lg border bg-background/60 px-3 py-2 text-sm"
              >
                <span>{bucket.label}</span>
                <span className="font-medium tabular-nums">{bucket.count}</span>
              </li>
            ))}
          </ul>
          {forecast.overdue === 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              No overdue pairs in this direction.
            </p>
          )}
        </ChartCard>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <ChartCard
          title="Backlog vs capacity"
          description="Backlog is overdue plus next-7-day load; capacity uses the last 14 days of reviews."
        >
          <div className="grid grid-cols-2 gap-2">
            <LoadStat
              label="Backlog"
              value={String(backlog.backlogCount)}
              hint="Overdue + due in 7 days"
            />
            <LoadStat
              label="Recent daily throughput"
              value={
                backlog.recentDailyThroughput === null
                  ? "--"
                  : backlog.recentDailyThroughput.toFixed(2)
              }
              hint={throughputHint}
            />
            <LoadStat
              label="Weekly capacity"
              value={
                backlog.capacityPerWeek === null
                  ? "--"
                  : backlog.capacityPerWeek.toFixed(1)
              }
              hint="Reviews per week at the recent pace"
            />
            <LoadStat
              label="Days to clear"
              value={
                backlog.daysToClear === null
                  ? "--"
                  : backlog.daysToClear.toFixed(1)
              }
              hint={
                backlog.daysToClear === null
                  ? "Needs recent review throughput"
                  : "At the recent daily pace"
              }
            />
          </div>
        </ChartCard>

        <ChartCard
          title="New vs review mix"
          description="Pair status in this direction."
          sampleCount={snapshot.total}
        >
          <MemoStatusList rows={statusRows} />
        </ChartCard>

        <ChartCard
          title="Pair coverage"
          description={`Buffer-aware coverage using ${cornerBuffer} corner / ${edgeBuffer} edge buffers.`}
          sampleCount={snapshot.total}
        >
          <div className="space-y-4 text-sm">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span>Edges</span>
                <span className="text-muted-foreground tabular-nums">
                  {coverage.edge.trained} / {coverage.edge.total}
                </span>
              </div>
              <ProgressBar value={coverage.edge.rate} />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span>Corners</span>
                <span className="text-muted-foreground tabular-nums">
                  {coverage.corner.trained} / {coverage.corner.total}
                </span>
              </div>
              <ProgressBar value={coverage.corner.rate} />
            </div>
            <p className="text-xs text-muted-foreground">
              Coverage counts pairs with at least one lifetime review.{" "}
              {formatPercent(coverage.edge.rate, 1)} of possible edges and{" "}
              {formatPercent(coverage.corner.rate, 1)} of possible corners are
              covered.
            </p>
          </div>
        </ChartCard>
      </div>
    </div>
  );
}
