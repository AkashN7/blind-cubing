import {
  BookOpenCheck,
  Brain,
  CalendarClock,
  Layers3,
  Timer,
  TrendingUp,
} from "lucide-react";
import { Link } from "react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { summarizeAlgorithms } from "@/lib/stats/algorithm-analytics";
import {
  formatPercent,
  formatPercentagePointDelta,
} from "@/lib/stats/format";
import type { StatsFilterState } from "@/lib/stats/global-filters";
import {
  buildMemoMostMissed,
  summarizeMemoSnapshot,
} from "@/lib/stats/memo-analytics";
import {
  buildCalendarHeatmap,
  buildDueReadinessSummary,
  buildFocusNextItems,
  buildMilestonesAndStreaks,
  buildOverviewHeroMetrics,
  buildTrainingActivity,
  buildWhatChangedInsights,
  type PbKind,
} from "@/lib/stats/overview";
import { filterByRange, type StatsRange } from "@/lib/stats/time-range";
import {
  buildTimerSessionSummaries,
  summarizeTimerMode,
} from "@/lib/stats/timer-analytics";
import { formatDuration } from "@/lib/timer/solve-stats";
import { cn } from "@/lib/utils";
import type { StatsData } from "./stats-data";
import {
  Badge,
  ChartCard,
  EmptyChart,
  MetricCard,
  SectionHeading,
} from "./StatsUi";
import { TrainingActivityChart } from "./StatsCharts";

function formatMs(value: number | null): string {
  return value === null ? "--" : formatDuration(value);
}

const PB_KINDS: readonly PbKind[] = [
  "single",
  "mo3",
  "ao5",
  "ao12",
  "ao50",
  "ao100",
];

const PB_LABELS: Record<PbKind, string> = {
  single: "Single PB",
  mo3: "mo3 PB",
  ao5: "ao5 PB",
  ao12: "ao12 PB",
  ao50: "ao50 PB",
  ao100: "ao100 PB",
};

const HEATMAP_LEVEL_CLASSES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "bg-muted/60",
  1: "bg-emerald-200 dark:bg-emerald-950",
  2: "bg-emerald-300 dark:bg-emerald-800",
  3: "bg-emerald-500 dark:bg-emerald-600",
  4: "bg-emerald-700 dark:bg-emerald-400",
};

function BreakdownRow({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b py-2 text-sm last:border-0 last:pb-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium tabular-nums">
        {value}
        {hint && (
          <span className="block text-xs font-normal text-muted-foreground">
            {hint}
          </span>
        )}
      </span>
    </div>
  );
}

export function OverviewTab({
  data,
  range,
  now,
  filters,
  onUpdateFilters,
}: {
  data: StatsData;
  range: StatsRange;
  now: number;
  filters?: StatsFilterState;
  onUpdateFilters?: (next: StatsFilterState) => void;
}) {
  const timerSolves = filterByRange(data.timerSolves, range, now);
  const single = summarizeTimerMode(timerSolves, "single");
  const multi = summarizeTimerMode(timerSolves, "multi");
  const memoSnapshot = summarizeMemoSnapshot(data.memoPairs, now);
  const algorithmSnapshot = summarizeAlgorithms(data.algorithms, now);
  const activity = buildTrainingActivity(
    data.timerSolves,
    data.algorithmAttempts,
    data.memoReviews,
    range,
    now,
  );
  const mostMissed = buildMemoMostMissed(data.memoPairs, 5);
  const sessions = buildTimerSessionSummaries(timerSolves, data.sessions).slice(
    0,
    5,
  );
  const primaryWindow = data.primaryWindow ?? null;
  const compareWindow = data.compareWindow ?? null;
  const hero = buildOverviewHeroMetrics(
    data,
    primaryWindow,
    compareWindow,
    now,
  );
  const heatmapDays = buildCalendarHeatmap(data, 6, now);
  const whatChanged = buildWhatChangedInsights(
    data,
    primaryWindow,
    compareWindow,
    now,
  );
  const focusNext = buildFocusNextItems(data, now);
  const dueReadiness = buildDueReadinessSummary(
    data.memoPairs,
    data.algorithms,
    now,
  );
  const milestones = buildMilestonesAndStreaks(
    data.timerSolves,
    data.memoReviews,
    data.algorithmAttempts,
    now,
  );
  const readinessRows = [
    { label: "Memo", split: dueReadiness.memo },
    { label: "Algorithms", split: dueReadiness.algorithms },
    { label: "Total", split: dueReadiness.total },
  ];
  const handleHeatmapDayClick = (dayKey: string) => {
    if (!filters || !onUpdateFilters) return;
    onUpdateFilters({
      ...filters,
      dayKey: filters.dayKey === dayKey ? undefined : dayKey,
    });
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <MetricCard
          label="Valid solves"
          value={hero.validSolves.value === null ? "--" : String(hero.validSolves.value)}
          delta={hero.validSolves.deltaPercent}
          deltaLabel={`n=${hero.validSolves.n} solves`}
          icon={Timer}
        />
        <MetricCard
          label="Median time"
          value={formatMs(hero.medianTimeMs.value)}
          delta={hero.medianTimeMs.deltaPercent}
          deltaLabel={`n=${hero.medianTimeMs.n} valid`}
          lowerIsBetter
          icon={TrendingUp}
        />
        <MetricCard
          label="DNF rate"
          value={formatPercent(hero.dnfRate.value, 1)}
          deltaLabel={
            hero.dnfRate.deltaPoints === null
              ? `n=${hero.dnfRate.n} solves`
              : `n=${hero.dnfRate.n} · ${formatPercentagePointDelta(hero.dnfRate.deltaPoints)} vs previous`
          }
          icon={Brain}
        />
        <MetricCard
          label="Memo share"
          value={formatPercent(hero.memoShare.value, 1)}
          deltaLabel={
            hero.memoShare.deltaPoints === null
              ? `n=${hero.memoShare.n} multi-phase`
              : `n=${hero.memoShare.n} · ${formatPercentagePointDelta(hero.memoShare.deltaPoints)}`
          }
          icon={Layers3}
        />
        <MetricCard
          label="Due reviews"
          value={String(hero.dueReviews.total)}
          deltaLabel={`${hero.dueReviews.memo} memo · ${hero.dueReviews.algorithms} algorithms`}
          icon={CalendarClock}
        />
        <MetricCard
          label="Practice minutes"
          value={
            hero.practiceMinutes.value === null
              ? "--"
              : `${hero.practiceMinutes.value.toFixed(1)} min`
          }
          delta={hero.practiceMinutes.deltaPercent}
          deltaLabel={`n=${hero.practiceMinutes.n} activities`}
          icon={BookOpenCheck}
        />
      </div>

      {!hero.memoLatencyCaptured && (
        <p className="text-xs text-muted-foreground">
          Memo latency is not captured on {hero.memoLatencyMissingCount} review(s);
          practice minutes exclude those uncaptured durations.
        </p>
      )}

      <section className="space-y-3">
        <SectionHeading
          title="What changed"
          description={
            compareWindow === null
              ? "Enable Compare to see period-over-period changes."
              : "Largest shifts compared with the selected comparison window."
          }
        />
        {whatChanged.length > 0 ? (
          <div className="grid gap-3 md:grid-cols-3">
            {whatChanged.map((insight) => (
              <Card key={insight.id}>
                <CardContent className="space-y-1.5 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {insight.metric}
                    </span>
                    <Badge tone={insight.lowN ? "warning" : "info"}>
                      {insight.deltaLabel}
                    </Badge>
                  </div>
                  <p className="text-sm font-medium">{insight.headline}</p>
                  <p className="text-xs text-muted-foreground">{insight.detail}</p>
                  <p className="text-[11px] text-muted-foreground">
                    n={insight.currentN} vs {insight.previousN}
                  </p>
                  {insight.caveat && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">
                      {insight.caveat}
                    </p>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <Card>
            <CardContent className="p-4 text-sm text-muted-foreground">
              {compareWindow === null
                ? "Turn on Compare above to compare the current range against another period."
                : "No comparable changes in this window yet."}
            </CardContent>
          </Card>
        )}
      </section>

      <ChartCard
        title="Training calendar"
        description="Daily activity across the last 6 months. Select a day to filter the page."
      >
        <div className="space-y-3">
          <div
            className="grid grid-flow-col grid-rows-7 gap-1 overflow-x-auto pb-1"
            data-testid="calendar-heatmap"
          >
            {heatmapDays.map((day) => {
              const selected = filters?.dayKey === day.dayKey;
              return (
                <button
                  key={day.dayKey}
                  type="button"
                  data-testid="heatmap-day"
                  data-day-key={day.dayKey}
                  data-level={day.level}
                  disabled={!filters || !onUpdateFilters}
                  aria-label={`${day.dayKey}: ${day.total} activities`}
                  aria-pressed={selected}
                  title={`${day.dayKey} · ${day.total} activities · ${day.minutes.toFixed(1)} min`}
                  onClick={() => handleHeatmapDayClick(day.dayKey)}
                  className={cn(
                    "size-3 rounded-sm border border-border/60 outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring",
                    HEATMAP_LEVEL_CLASSES[day.level],
                    selected && "ring-2 ring-ring ring-offset-1",
                  )}
                />
              );
            })}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span>Less</span>
            {([0, 1, 2, 3, 4] as const).map((level) => (
              <span
                key={level}
                className={cn(
                  "size-3 rounded-sm border border-border/60",
                  HEATMAP_LEVEL_CLASSES[level],
                )}
              />
            ))}
            <span>More</span>
          </div>
        </div>
      </ChartCard>

      <section className="space-y-3">
        <SectionHeading
          title="Focus next"
          description="Actionable due reviews, weak spots, and coverage gaps."
        />
        {focusNext.length > 0 ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {focusNext.map((item) => (
              <Card key={item.id}>
                <CardContent className="flex h-full flex-col justify-between gap-3 p-4">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium">{item.title}</p>
                      <Badge tone="info">{item.count}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{item.detail}</p>
                  </div>
                  <Link
                    to={item.route}
                    className="text-xs font-medium text-primary underline-offset-4 hover:underline"
                  >
                    Open trainer
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <Card>
            <CardContent className="p-4 text-sm text-muted-foreground">
              Nothing urgent right now.
            </CardContent>
          </Card>
        )}
      </section>

      <section className="space-y-3">
        <SectionHeading
          title="Due readiness"
          description="Scheduled reviews due now and coming up over the next two weeks."
        />
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">Module</th>
                  <th scope="col" className="px-4 py-2 font-medium">Due now</th>
                  <th scope="col" className="px-4 py-2 font-medium">Overdue (&gt;24h)</th>
                  <th scope="col" className="px-4 py-2 font-medium">Next 7 days</th>
                  <th scope="col" className="px-4 py-2 font-medium">Next 14 days</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {readinessRows.map(({ label, split }) => (
                  <tr key={label}>
                    <th scope="row" className="px-4 py-2 text-left font-medium">{label}</th>
                    <td className="px-4 py-2 tabular-nums">{split.dueNow}</td>
                    <td className="px-4 py-2 tabular-nums">{split.overdue}</td>
                    <td className="px-4 py-2 tabular-nums">{split.next7Days}</td>
                    <td className="px-4 py-2 tabular-nums">{split.next14Days}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </section>

      <section className="space-y-3">
        <SectionHeading
          title="Milestones and streaks"
          description="Training consistency and personal-best milestones."
        />
        <div className="grid gap-3 sm:grid-cols-3">
          <MetricCard
            label="Active days"
            value={String(milestones.activeDays)}
            deltaLabel="Days with recorded training"
            icon={CalendarClock}
          />
          <MetricCard
            label="Current streak"
            value={`${milestones.currentStreak} day${milestones.currentStreak === 1 ? "" : "s"}`}
            deltaLabel="Consecutive active days"
            icon={TrendingUp}
          />
          <MetricCard
            label="Longest streak"
            value={`${milestones.longestStreak} day${milestones.longestStreak === 1 ? "" : "s"}`}
            deltaLabel="Best consecutive run"
            icon={BookOpenCheck}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
          {PB_KINDS.map((kind) => {
            const pb = milestones.pbs[kind];
            return (
              <MetricCard
                key={kind}
                label={PB_LABELS[kind]}
                value={pb.valueMs === null ? "--" : formatMs(pb.valueMs)}
                deltaLabel={pb.dayKey === null ? "No PB yet" : `Set ${pb.dayKey}`}
                icon={Timer}
              />
            );
          })}
        </div>
      </section>

      <ChartCard
        title="Training activity"
        description="Completed timer solves, algorithm attempts, and memo reviews by period."
      >
        {activity.points.some((point) => point.total > 0) ? (
          <TrainingActivityChart points={activity.points} />
        ) : (
          <EmptyChart
            message="No training activity in this range yet."
            icon={TrendingUp}
          />
        )}
      </ChartCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col justify-between">
          <div>
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm">Timer modes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 p-4 pt-1">
              <BreakdownRow
                label="Single-phase"
                value={`${single.totalCount} attempts`}
                hint={`Avg ${formatMs(single.averageMs)} · Best ${formatMs(single.bestMs)}`}
              />
              <BreakdownRow
                label="Memo / execution"
                value={`${multi.totalCount} attempts`}
                hint={`Avg ${formatMs(multi.averageMs)} · Best ${formatMs(multi.bestMs)}`}
              />
              <BreakdownRow
                label="DNF rate"
                value={formatPercent(
                  timerSolves.length > 0
                    ? (single.dnfCount + multi.dnfCount) / timerSolves.length
                    : null,
                )}
              />
              <BreakdownRow
                label="Memo share"
                value={formatPercent(multi.memoShare)}
                hint="Share of split time spent memorizing"
              />
            </CardContent>
          </div>
        </Card>

        <Card className="flex flex-col justify-between">
          <div>
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm">Training health</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 p-4 pt-1">
              <BreakdownRow
                label="Memo due now"
                value={String(memoSnapshot.dueNow)}
                hint={`${memoSnapshot.dueSoon} due within 7 days`}
              />
              <BreakdownRow
                label="Memo mastered"
                value={formatPercent(memoSnapshot.masteredRate)}
                hint={`${memoSnapshot.reviewed} of ${memoSnapshot.total} pairs reviewed`}
              />
              <BreakdownRow
                label="Algorithms due now"
                value={String(algorithmSnapshot.dueNow)}
                hint={`${algorithmSnapshot.dueSoon} due within 7 days`}
              />
              <BreakdownRow
                label="Verification issues"
                value={String(
                  algorithmSnapshot.invalid + algorithmSnapshot.unverified,
                )}
                hint={`${algorithmSnapshot.invalid} invalid · ${algorithmSnapshot.unverified} unverified`}
              />
            </CardContent>
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col justify-between">
          <div>
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm">Most missed memo pairs</CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-1">
              {mostMissed.length > 0 ? (
                <div className="space-y-1">
                  {mostMissed.map((row) => (
                    <BreakdownRow
                      key={row.pair.id}
                      label={`${row.pair.id} · ${row.pair.word}`}
                      value={`${row.incorrectCount} missed`}
                      hint={`${formatPercent(row.accuracy)} lifetime accuracy`}
                    />
                  ))}
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No missed memo pairs recorded yet.
                </p>
              )}
            </CardContent>
          </div>
        </Card>

        <Card className="flex flex-col justify-between">
          <div>
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm">Recent timer sessions</CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-1">
              {sessions.length > 0 ? (
                <div className="space-y-1">
                  {sessions.map((session) => (
                    <BreakdownRow
                      key={session.id}
                      label={session.name}
                      value={`${session.count} solves`}
                      hint={`Avg ${formatMs(session.averageMs)} · Best ${formatMs(session.bestMs)}`}
                    />
                  ))}
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Timer sessions will appear after you record solves in this
                  range.
                </p>
              )}
            </CardContent>
          </div>
        </Card>
      </div>

      <SectionHeading
        title="Range notes"
        description={
          range === "all"
            ? "Showing all locally stored training data."
            : "Comparisons use the immediately preceding period."
        }
      />
    </div>
  );
}
