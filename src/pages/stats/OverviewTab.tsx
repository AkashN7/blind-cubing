import {
  BookOpenCheck,
  Brain,
  CalendarClock,
  Layers3,
  Timer,
  TrendingUp,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  summarizeAlgorithmAttempts,
  summarizeAlgorithms,
} from "@/lib/stats/algorithm-analytics";
import { formatPercent, percentChange } from "@/lib/stats/format";
import {
  buildMemoMostMissed,
  summarizeMemoReviews,
  summarizeMemoSnapshot,
} from "@/lib/stats/memo-analytics";
import { buildTrainingActivity } from "@/lib/stats/overview";
import { filterByRange, filterByWindow, previousTimeWindow, type StatsRange } from "@/lib/stats/time-range";
import {
  buildTimerSessionSummaries,
  summarizeTimerMode,
} from "@/lib/stats/timer-analytics";
import { formatDuration } from "@/lib/timer/solve-stats";
import type { StatsData } from "./stats-data";
import {
  ChartCard,
  EmptyChart,
  MetricCard,
  SectionHeading,
} from "./StatsUi";
import { TrainingActivityChart } from "./StatsCharts";

function formatMs(value: number | null): string {
  return value === null ? "--" : formatDuration(value);
}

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
}: {
  data: StatsData;
  range: StatsRange;
  now: number;
}) {
  const timerSolves = filterByRange(data.timerSolves, range, now);
  const algorithmAttempts = filterByRange(
    data.algorithmAttempts,
    range,
    now,
  );
  const previousWindow = previousTimeWindow(range, now);
  const previousTimers = previousWindow
    ? filterByWindow(data.timerSolves, previousWindow)
    : [];

  const single = summarizeTimerMode(timerSolves, "single");
  const multi = summarizeTimerMode(timerSolves, "multi");
  const previousSingle = summarizeTimerMode(previousTimers, "single");
  const previousMulti = summarizeTimerMode(previousTimers, "multi");
  const memoSummary = summarizeMemoReviews(data.memoReviews, range, now);
  const memoSnapshot = summarizeMemoSnapshot(data.memoPairs, now);
  const algorithmSnapshot = summarizeAlgorithms(data.algorithms, now);
  const algorithmAttemptsSummary =
    summarizeAlgorithmAttempts(algorithmAttempts);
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
  const reviewAccuracy =
    memoSummary.current.total > 0
      ? memoSummary.current.accuracy
      : memoSnapshot.lifetimeAccuracy;

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <MetricCard
          label="Timer attempts"
          value={String(timerSolves.length)}
          delta={percentChange(timerSolves.length, previousTimers.length)}
          deltaLabel="vs previous period"
          icon={Timer}
          hint={`${single.totalCount} single · ${multi.totalCount} split`}
        />
        <MetricCard
          label="Single average"
          value={formatMs(single.averageMs)}
          delta={percentChange(single.averageMs, previousSingle.averageMs)}
          deltaLabel="vs previous period"
          lowerIsBetter
          icon={TrendingUp}
          hint={`Best ${formatMs(single.bestMs)}`}
        />
        <MetricCard
          label="Split average"
          value={formatMs(multi.averageMs)}
          delta={percentChange(multi.averageMs, previousMulti.averageMs)}
          deltaLabel="vs previous period"
          lowerIsBetter
          icon={Layers3}
          hint={`Best ${formatMs(multi.bestMs)}`}
        />
        <MetricCard
          label="Memo accuracy"
          value={formatPercent(reviewAccuracy)}
          icon={Brain}
          hint={
            memoSummary.current.total > 0
              ? `${memoSummary.current.total} reviews in range`
              : "Lifetime accuracy"
          }
        />
        <MetricCard
          label="Algorithm hint rate"
          value={formatPercent(algorithmAttemptsSummary.hintRate)}
          icon={BookOpenCheck}
          hint={`${algorithmAttemptsSummary.hinted} of ${algorithmAttemptsSummary.total} attempts`}
        />
        <MetricCard
          label="Reviews due now"
          value={String(memoSnapshot.dueNow + algorithmSnapshot.dueNow)}
          icon={CalendarClock}
          hint={`${memoSnapshot.dueNow} memo · ${algorithmSnapshot.dueNow} algorithms`}
        />
      </div>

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
