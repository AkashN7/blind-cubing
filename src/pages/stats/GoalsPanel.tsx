import {
  Archive,
  ArchiveRestore,
  CalendarDays,
  Pencil,
  Plus,
  Target,
  Trash2,
} from "lucide-react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BldMethod, Goal, GoalMetric } from "@/db/database";
import type { SpeffzLetter } from "@/lib/cube/speffz";
import {
  memoPairSupportsMode,
  memoReviewMode,
} from "@/lib/memo/memo-progress";
import { buildAlgorithmCoverageMatrix } from "@/lib/stats/algorithm-analytics";
import { formatDateShort, formatPercent } from "@/lib/stats/format";
import {
  createGoal,
  deleteGoal,
  evaluateGoalProgress,
  GOAL_METRICS,
  projectGoalCompletion,
  updateGoal,
  type GoalMetricValues,
  type GoalProgress,
  type GoalProjection,
  type GoalTimeSeriesPoint,
} from "@/lib/stats/goals";
import { summarizeMemoSnapshot } from "@/lib/stats/memo-analytics";
import {
  applyPenaltyToTime,
  calculateAverageOfN,
  formatDuration,
} from "@/lib/timer/solve-stats";
import { useSettingsStore } from "@/stores/settings-store";
import type { StatsData } from "./stats-data";
import {
  Badge,
  EmptyState,
  ProgressBar,
  SectionHeading,
} from "./StatsUi";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

type GoalValueKind = "duration" | "rate" | "minutes";

interface GoalMetricConfig {
  label: string;
  kind: GoalValueKind;
  targetLabel: string;
  hint: string;
  placeholder: string;
  step: number;
  min?: number;
  max?: number;
}

const GOAL_METRIC_CONFIG: Record<GoalMetric, GoalMetricConfig> = {
  single: {
    label: "Single time",
    kind: "duration",
    targetLabel: "Target (ms)",
    hint: "Fastest valid single time, in milliseconds (30000 = 30.00s).",
    placeholder: "e.g. 30000",
    step: 100,
    min: 0,
  },
  ao5: {
    label: "Ao5",
    kind: "duration",
    targetLabel: "Target (ms)",
    hint: "Best rolling Ao5, in milliseconds (30000 = 30.00s).",
    placeholder: "e.g. 30000",
    step: 100,
    min: 0,
  },
  ao12: {
    label: "Ao12",
    kind: "duration",
    targetLabel: "Target (ms)",
    hint: "Best rolling Ao12, in milliseconds (30000 = 30.00s).",
    placeholder: "e.g. 30000",
    step: 100,
    min: 0,
  },
  dnfRate: {
    label: "DNF rate",
    kind: "rate",
    targetLabel: "Target (fraction)",
    hint: "Share of timer solves marked DNF, from 0 to 1 (0.1 = 10%).",
    placeholder: "e.g. 0.1",
    step: 0.01,
    min: 0,
    max: 1,
  },
  memoRetention: {
    label: "Memo retention",
    kind: "rate",
    targetLabel: "Target (fraction)",
    hint: "Share of memo reviews answered correctly, from 0 to 1 (0.9 = 90%).",
    placeholder: "e.g. 0.9",
    step: 0.01,
    min: 0,
    max: 1,
  },
  memoCoverage: {
    label: "Memo coverage",
    kind: "rate",
    targetLabel: "Target (fraction)",
    hint: "Share of memo pair directions reviewed at least once, from 0 to 1.",
    placeholder: "e.g. 0.8",
    step: 0.01,
    min: 0,
    max: 1,
  },
  algCoverage: {
    label: "Algorithm coverage",
    kind: "rate",
    targetLabel: "Target (fraction)",
    hint: "Share of expected primary-method targets covered by saved algorithms, from 0 to 1.",
    placeholder: "e.g. 0.75",
    step: 0.01,
    min: 0,
    max: 1,
  },
  weeklyMinutes: {
    label: "Weekly practice minutes",
    kind: "minutes",
    targetLabel: "Target (minutes)",
    hint: "Minutes of timer solves, algorithm attempts, and memo reviews over the last 7 days.",
    placeholder: "e.g. 120",
    step: 1,
    min: 0,
  },
};

function formatGoalValue(metric: GoalMetric, value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "--";
  const kind = GOAL_METRIC_CONFIG[metric].kind;
  if (kind === "duration") return formatDuration(value);
  if (kind === "rate") return formatPercent(value, 1);
  return `${value.toFixed(1)} min`;
}

function formatProjectionDays(value: number): string {
  if (!Number.isFinite(value)) return "--";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function parseDateInput(value: string): number | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return undefined;
  }
  return date.getTime();
}

function timestampToDateInput(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function inPrimaryWindow(
  timestamp: number,
  window: StatsData["primaryWindow"],
  now: number,
): boolean {
  if (!Number.isFinite(timestamp) || timestamp > now) return false;
  if (window === null) return true;
  return timestamp >= window.start && timestamp <= window.end;
}

export interface GoalCoverageSettings {
  primaryMethod: BldMethod;
  cornerBuffer: SpeffzLetter;
  edgeBuffer: SpeffzLetter;
}

export interface GoalMetricComputation {
  values: GoalMetricValues;
  series: Record<GoalMetric, GoalTimeSeriesPoint[]>;
}

function computeTimerGoalMetrics(data: StatsData, now: number): {
  single: number | null;
  ao5: number | null;
  ao12: number | null;
  dnfRate: number | null;
  series: {
    single: GoalTimeSeriesPoint[];
    ao5: GoalTimeSeriesPoint[];
    ao12: GoalTimeSeriesPoint[];
    dnfRate: GoalTimeSeriesPoint[];
  };
} {
  const solves = data.timerSolves
    .filter(
      (solve) =>
        solve.trainerType === "timer" &&
        inPrimaryWindow(solve.timestamp, data.primaryWindow, now),
    )
    .sort(
      (left, right) =>
        left.timestamp - right.timestamp || (left.id ?? 0) - (right.id ?? 0),
    );
  const prefix: number[] = [];
  let bestSingle: number | null = null;
  let bestAo5: number | null = null;
  let bestAo12: number | null = null;
  let dnfCount = 0;
  const series = {
    single: [] as GoalTimeSeriesPoint[],
    ao5: [] as GoalTimeSeriesPoint[],
    ao12: [] as GoalTimeSeriesPoint[],
    dnfRate: [] as GoalTimeSeriesPoint[],
  };

  solves.forEach((solve, index) => {
    const effective = applyPenaltyToTime(solve.totalTimeMs, solve.penalty);
    prefix.push(effective);
    if (Number.isFinite(effective) && effective > 0) {
      bestSingle =
        bestSingle === null ? effective : Math.min(bestSingle, effective);
      series.single.push({ timestamp: solve.timestamp, value: bestSingle });
    }

    const ao5 = calculateAverageOfN(prefix, 5);
    if (ao5 !== null && Number.isFinite(ao5) && ao5 > 0) {
      bestAo5 = bestAo5 === null ? ao5 : Math.min(bestAo5, ao5);
      series.ao5.push({ timestamp: solve.timestamp, value: bestAo5 });
    }

    const ao12 = calculateAverageOfN(prefix, 12);
    if (ao12 !== null && Number.isFinite(ao12) && ao12 > 0) {
      bestAo12 = bestAo12 === null ? ao12 : Math.min(bestAo12, ao12);
      series.ao12.push({ timestamp: solve.timestamp, value: bestAo12 });
    }

    if (solve.penalty === "DNF") dnfCount += 1;
    series.dnfRate.push({
      timestamp: solve.timestamp,
      value: dnfCount / (index + 1),
    });
  });

  return {
    single: bestSingle,
    ao5: bestAo5,
    ao12: bestAo12,
    dnfRate: solves.length > 0 ? dnfCount / solves.length : null,
    series,
  };
}

function computeMemoGoalMetrics(data: StatsData, now: number): {
  retention: number | null;
  coverage: number | null;
  retentionSeries: GoalTimeSeriesPoint[];
  coverageSeries: GoalTimeSeriesPoint[];
} {
  const reviews = data.memoReviews
    .filter((review) =>
      inPrimaryWindow(review.timestamp, data.primaryWindow, now),
    )
    .sort(
      (left, right) =>
        left.timestamp - right.timestamp || (left.id ?? 0) - (right.id ?? 0),
    );
  const pairById = new Map(data.memoPairs.map((pair) => [pair.id, pair]));
  const snapshot = summarizeMemoSnapshot(data.memoPairs, now);
  const seenPairModes = new Set<string>();
  const retentionSeries: GoalTimeSeriesPoint[] = [];
  const coverageSeries: GoalTimeSeriesPoint[] = [];
  let correct = 0;

  reviews.forEach((review, index) => {
    if (review.correct) correct += 1;
    retentionSeries.push({
      timestamp: review.timestamp,
      value: correct / (index + 1),
    });

    const pair = pairById.get(review.pairId);
    const mode = memoReviewMode(review);
    if (pair && memoPairSupportsMode(pair, mode)) {
      seenPairModes.add(`${pair.id}|${mode}`);
    }
    coverageSeries.push({
      timestamp: review.timestamp,
      value:
        snapshot.total > 0 ? seenPairModes.size / snapshot.total : null,
    });
  });

  return {
    retention: reviews.length > 0 ? correct / reviews.length : null,
    coverage:
      snapshot.total > 0 ? snapshot.reviewed / snapshot.total : null,
    retentionSeries,
    coverageSeries,
  };
}

function computeAlgorithmCoverage(
  data: StatsData,
  settings: GoalCoverageSettings,
  now: number,
): { value: number | null; series: GoalTimeSeriesPoint[] } {
  const groups = buildAlgorithmCoverageMatrix(data.algorithms, settings);
  const edgeGroup = groups.find(
    (group) =>
      group.method === settings.primaryMethod &&
      group.pieceType === "edge" &&
      group.buffer === settings.edgeBuffer,
  );
  const cornerGroup = groups.find(
    (group) =>
      group.method === settings.primaryMethod &&
      group.pieceType === "corner" &&
      group.buffer === settings.cornerBuffer,
  );
  const expected =
    (edgeGroup?.expectedCount ?? 0) + (cornerGroup?.expectedCount ?? 0);
  const covered =
    (edgeGroup?.coveredCount ?? 0) + (cornerGroup?.coveredCount ?? 0);
  const value = expected > 0 ? covered / expected : null;
  return {
    value,
    series: value === null ? [] : [{ timestamp: now, value }],
  };
}

function computeWeeklyMinutes(data: StatsData, now: number): {
  value: number | null;
  series: GoalTimeSeriesPoint[];
} {
  const events: Array<{ timestamp: number; ms: number }> = [];
  for (const solve of data.timerSolves) {
    if (solve.trainerType !== "timer" || solve.timestamp > now) continue;
    const ms = applyPenaltyToTime(solve.totalTimeMs, solve.penalty);
    if (Number.isFinite(ms) && ms > 0) {
      events.push({ timestamp: solve.timestamp, ms });
    }
  }
  for (const attempt of data.algorithmAttempts) {
    if (attempt.trainerType !== "algorithm" || attempt.timestamp > now) continue;
    const ms = applyPenaltyToTime(attempt.totalTimeMs, attempt.penalty);
    if (Number.isFinite(ms) && ms > 0) {
      events.push({ timestamp: attempt.timestamp, ms });
    }
  }
  for (const review of data.memoReviews) {
    if (review.timestamp > now) continue;
    if (
      typeof review.elapsedMs === "number" &&
      Number.isFinite(review.elapsedMs) &&
      review.elapsedMs > 0
    ) {
      events.push({ timestamp: review.timestamp, ms: review.elapsedMs });
    }
  }

  const totalWithin = (start: number, end: number) =>
    events.reduce(
      (sum, event) =>
        event.timestamp >= start && event.timestamp <= end
          ? sum + event.ms
          : sum,
      0,
    );

  if (events.length === 0) {
    return { value: null, series: [] };
  }

  const value = totalWithin(now - WEEK_MS, now) / 60_000;
  const series: GoalTimeSeriesPoint[] = [];
  for (let offset = 29; offset >= 0; offset -= 1) {
    const pointTime = now - offset * DAY_MS;
    series.push({
      timestamp: pointTime,
      value: totalWithin(pointTime - WEEK_MS, pointTime) / 60_000,
    });
  }
  return { value, series };
}

export function buildGoalMetricData(
  data: StatsData,
  settings: GoalCoverageSettings,
  now = Date.now(),
): GoalMetricComputation {
  const timer = computeTimerGoalMetrics(data, now);
  const memo = computeMemoGoalMetrics(data, now);
  const algorithmCoverage = computeAlgorithmCoverage(data, settings, now);
  const weeklyMinutes = computeWeeklyMinutes(data, now);

  return {
    values: {
      single: timer.single,
      ao5: timer.ao5,
      ao12: timer.ao12,
      dnfRate: timer.dnfRate,
      memoRetention: memo.retention,
      memoCoverage: memo.coverage,
      algCoverage: algorithmCoverage.value,
      weeklyMinutes: weeklyMinutes.value,
    },
    series: {
      single: timer.series.single,
      ao5: timer.series.ao5,
      ao12: timer.series.ao12,
      dnfRate: timer.series.dnfRate,
      memoRetention: memo.retentionSeries,
      memoCoverage: memo.coverageSeries,
      algCoverage: algorithmCoverage.series,
      weeklyMinutes: weeklyMinutes.series,
    },
  };
}

interface GoalFormValues {
  title: string;
  metric: GoalMetric;
  targetValue: number;
  targetDate?: number;
}

function goalStatus(
  progress: GoalProgress,
  projection: GoalProjection,
): {
  label: string;
  tone: "success" | "warning" | "danger" | "neutral";
} {
  if (progress.met || projection.status === "achieved") {
    return { label: "Achieved", tone: "success" };
  }
  switch (projection.status) {
    case "on_track":
      return { label: "On track", tone: "success" };
    case "stalled":
      return { label: "Stalled", tone: "warning" };
    case "regressing":
      return { label: "Regressing", tone: "danger" };
    default:
      return {
        label: progress.currentValue === null ? "No data" : "Collecting data",
        tone: "neutral",
      };
  }
}

function projectionSummary(
  progress: GoalProgress,
  projection: GoalProjection,
): string {
  if (progress.met || projection.status === "achieved") {
    return "Target reached.";
  }
  if (
    projection.status === "on_track" &&
    projection.optimisticMsOrDays !== undefined &&
    projection.conservativeMsOrDays !== undefined
  ) {
    const median =
      projection.medianMsOrDays !== undefined
        ? ` (median ${formatProjectionDays(projection.medianMsOrDays)})`
        : "";
    return `At current pace: ${formatProjectionDays(projection.optimisticMsOrDays)}–${formatProjectionDays(projection.conservativeMsOrDays)} days${median}.`;
  }
  return projection.note;
}

function GoalCard({
  goal,
  metricData,
  archived = false,
  onEdit,
  onArchive,
  onRestore,
  onDelete,
}: {
  goal: Goal;
  metricData: GoalMetricComputation;
  archived?: boolean;
  onEdit: (goal: Goal) => void;
  onArchive: (goal: Goal) => void;
  onRestore: (goal: Goal) => void;
  onDelete: (goal: Goal) => void;
}) {
  const progress = evaluateGoalProgress(goal, metricData.values);
  const projection = projectGoalCompletion(
    goal,
    metricData.series[goal.metric] ?? [],
  );
  const status = archived
    ? { label: "Archived", tone: "neutral" as const }
    : goalStatus(progress, projection);
  const config = GOAL_METRIC_CONFIG[goal.metric];
  const progressPercent = Math.round(progress.progressRatio * 100);

  return (
    <Card className="h-full">
      <CardContent className="flex h-full flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{goal.title}</p>
            <p className="text-xs text-muted-foreground">
              {config.label} · Target{" "}
              {formatGoalValue(goal.metric, goal.targetValue)}
            </p>
          </div>
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>

        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground">
              Current:{" "}
              <span className="font-medium text-foreground">
                {formatGoalValue(goal.metric, progress.currentValue)}
              </span>
            </span>
            <span className="tabular-nums text-muted-foreground">
              {formatPercent(progress.progressRatio, 0)} of target
            </span>
          </div>
          <div
            role="progressbar"
            aria-label={`${goal.title} progress`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent}
            className="rounded-full"
          >
            <ProgressBar value={progress.progressRatio} />
          </div>
        </div>

        {goal.targetDate !== undefined && (
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <CalendarDays className="size-3" />
            Target date {formatDateShort(goal.targetDate)}
          </p>
        )}

        {!archived && (
          <p className="text-[11px] text-muted-foreground">
            {projectionSummary(progress, projection)}
          </p>
        )}

        <div className="mt-auto flex flex-wrap items-center gap-1 pt-1">
          {!archived && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onEdit(goal)}
                title={`Edit goal ${goal.title}`}
              >
                <Pencil />
                Edit
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onArchive(goal)}
                title={`Archive goal ${goal.title}`}
              >
                <Archive />
                Archive
              </Button>
            </>
          )}
          {archived && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onRestore(goal)}
              title={`Restore goal ${goal.title}`}
            >
              <ArchiveRestore />
              Restore
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-destructive hover:text-destructive"
            onClick={() => onDelete(goal)}
            title={`Delete goal ${goal.title}`}
          >
            <Trash2 />
            Delete
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function GoalForm({
  goal,
  onSubmit,
  onCancel,
  onArchive,
  onDelete,
}: {
  goal: Goal | null;
  onSubmit: (goal: Goal | null, values: GoalFormValues) => Promise<boolean>;
  onCancel: () => void;
  onArchive: (goal: Goal) => Promise<boolean>;
  onDelete: (goal: Goal) => Promise<boolean>;
}) {
  const titleId = useId();
  const metricId = useId();
  const targetId = useId();
  const dateId = useId();
  const [title, setTitle] = useState(goal?.title ?? "");
  const [metric, setMetric] = useState<GoalMetric>(goal?.metric ?? "single");
  const [targetValue, setTargetValue] = useState(
    goal ? String(goal.targetValue) : "",
  );
  const [targetDate, setTargetDate] = useState(
    goal?.targetDate !== undefined
      ? timestampToDateInput(goal.targetDate)
      : "",
  );
  const [submitting, setSubmitting] = useState(false);
  const config = GOAL_METRIC_CONFIG[metric];

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      toast.error("Enter a goal title.");
      return;
    }
    const trimmedTarget = targetValue.trim();
    const parsedTarget = Number(trimmedTarget);
    if (
      trimmedTarget === "" ||
      !Number.isFinite(parsedTarget) ||
      parsedTarget < 0
    ) {
      toast.error("Enter a valid non-negative target value.");
      return;
    }
    if (config.kind === "rate" && parsedTarget > 1) {
      toast.error(
        "Rate targets must be between 0 and 1 (for example 0.9 = 90%).",
      );
      return;
    }
    let parsedDate: number | undefined;
    if (targetDate.trim()) {
      parsedDate = parseDateInput(targetDate.trim());
      if (parsedDate === undefined) {
        toast.error("Enter a valid target date.");
        return;
      }
    }

    setSubmitting(true);
    const saved = await onSubmit(goal, {
      title: trimmedTitle,
      metric,
      targetValue: parsedTarget,
      targetDate: parsedDate,
    });
    if (!saved) setSubmitting(false);
  };

  const handleArchive = async () => {
    if (!goal || submitting) return;
    setSubmitting(true);
    const archived = await onArchive(goal);
    if (!archived) setSubmitting(false);
  };

  const handleDelete = async () => {
    if (!goal || submitting) return;
    setSubmitting(true);
    const deleted = await onDelete(goal);
    if (!deleted) setSubmitting(false);
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor={titleId}>Title</Label>
        <Input
          id={titleId}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="e.g. Sub 30 ao5"
          maxLength={80}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={metricId}>Metric</Label>
          <select
            id={metricId}
            value={metric}
            onChange={(event) => setMetric(event.target.value as GoalMetric)}
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
          >
            {GOAL_METRICS.map((metricOption) => (
              <option key={metricOption} value={metricOption}>
                {GOAL_METRIC_CONFIG[metricOption].label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={targetId}>{config.targetLabel}</Label>
          <Input
            id={targetId}
            type="number"
            inputMode="decimal"
            step={config.step}
            min={config.min}
            max={config.max}
            value={targetValue}
            onChange={(event) => setTargetValue(event.target.value)}
            placeholder={config.placeholder}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{config.hint}</p>

      <div className="space-y-1.5">
        <Label htmlFor={dateId}>Target date (optional)</Label>
        <Input
          id={dateId}
          type="date"
          value={targetDate}
          onChange={(event) => setTargetDate(event.target.value)}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4">
        <div className="flex flex-wrap items-center gap-2">
          {goal && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleArchive}
                disabled={submitting}
              >
                <Archive />
                Archive goal
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-destructive hover:text-destructive"
                onClick={handleDelete}
                disabled={submitting}
              >
                <Trash2 />
                Delete goal
              </Button>
            </>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onCancel}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={submitting}>
            Save goal
          </Button>
        </div>
      </div>
    </form>
  );
}

function GoalFormDialog({
  open,
  goal,
  onOpenChange,
  onSubmit,
  onArchive,
  onDelete,
}: {
  open: boolean;
  goal: Goal | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (goal: Goal | null, values: GoalFormValues) => Promise<boolean>;
  onArchive: (goal: Goal) => Promise<boolean>;
  onDelete: (goal: Goal) => Promise<boolean>;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{goal ? "Edit goal" : "Add goal"}</DialogTitle>
          <DialogDescription>
            {goal
              ? "Update the target or metric for this goal."
              : "Choose a metric and target to track on the overview."}
          </DialogDescription>
        </DialogHeader>
        <GoalForm
          key={goal?.id ?? "new"}
          goal={goal}
          onSubmit={onSubmit}
          onCancel={() => onOpenChange(false)}
          onArchive={onArchive}
          onDelete={onDelete}
        />
      </DialogContent>
    </Dialog>
  );
}

export function GoalsPanel({
  data,
  now = Date.now(),
}: {
  data: StatsData;
  now?: number;
}) {
  const storedPrimaryMethod = useSettingsStore((state) => state.primaryMethod);
  const storedCornerBuffer = useSettingsStore((state) => state.cornerBuffer);
  const storedEdgeBuffer = useSettingsStore((state) => state.edgeBuffer);
  const primaryMethod =
    (storedPrimaryMethod as BldMethod | undefined) ?? "3style";
  const cornerBuffer =
    (storedCornerBuffer as SpeffzLetter | undefined) ?? "C";
  const edgeBuffer = (storedEdgeBuffer as SpeffzLetter | undefined) ?? "C";

  const [goals, setGoals] = useState<Goal[]>(() => data.goals);
  const goalsPropKey = JSON.stringify(data.goals);
  const lastGoalsPropKey = useRef(goalsPropKey);
  useEffect(() => {
    if (lastGoalsPropKey.current === goalsPropKey) return;
    lastGoalsPropKey.current = goalsPropKey;
    setGoals(data.goals);
  }, [goalsPropKey, data.goals]);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const metricData = useMemo(
    () =>
      buildGoalMetricData(
        data,
        { primaryMethod, cornerBuffer, edgeBuffer },
        now,
      ),
    [data, primaryMethod, cornerBuffer, edgeBuffer, now],
  );

  const openCreateDialog = () => {
    setEditingGoal(null);
    setDialogOpen(true);
  };

  const openEditDialog = (goal: Goal) => {
    setEditingGoal(goal);
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditingGoal(null);
  };

  const createGoalEntry = async (
    values: GoalFormValues,
  ): Promise<boolean> => {
    try {
      const created = await createGoal({
        title: values.title,
        metric: values.metric,
        targetValue: values.targetValue,
        ...(values.targetDate !== undefined
          ? { targetDate: values.targetDate }
          : {}),
      });
      setGoals((current) => [...current, created]);
      closeDialog();
      toast.success(`Created goal “${created.title}”`);
      return true;
    } catch {
      toast.error("Could not create the goal.");
      return false;
    }
  };

  const updateGoalEntry = async (
    goal: Goal,
    values: GoalFormValues,
  ): Promise<boolean> => {
    try {
      const updated = await updateGoal(goal.id, {
        title: values.title,
        metric: values.metric,
        targetValue: values.targetValue,
        targetDate: values.targetDate ?? null,
      });
      if (!updated) {
        toast.error("Could not update the goal.");
        return false;
      }
      setGoals((current) =>
        current.map((item) => (item.id === goal.id ? updated : item)),
      );
      closeDialog();
      toast.success("Goal updated");
      return true;
    } catch {
      toast.error("Could not update the goal.");
      return false;
    }
  };

  const handleDialogSubmit = async (
    goal: Goal | null,
    values: GoalFormValues,
  ): Promise<boolean> =>
    goal ? updateGoalEntry(goal, values) : createGoalEntry(values);

  const setGoalArchived = async (
    goal: Goal,
    archived: boolean,
  ): Promise<boolean> => {
    try {
      const updated = await updateGoal(goal.id, {
        archivedAt: archived ? Date.now() : null,
      });
      if (!updated) {
        toast.error("Could not update the goal.");
        return false;
      }
      setGoals((current) =>
        current.map((item) => (item.id === goal.id ? updated : item)),
      );
      toast.success(archived ? "Goal archived" : "Goal restored");
      return true;
    } catch {
      toast.error("Could not update the goal.");
      return false;
    }
  };

  const removeGoalEntry = async (goal: Goal): Promise<boolean> => {
    try {
      await deleteGoal(goal.id);
      setGoals((current) => current.filter((item) => item.id !== goal.id));
      if (editingGoal?.id === goal.id) closeDialog();
      toast.success("Goal deleted");
      return true;
    } catch {
      toast.error("Could not delete the goal.");
      return false;
    }
  };

  const handleDialogArchive = async (goal: Goal): Promise<boolean> => {
    const archived = await setGoalArchived(goal, true);
    if (archived) closeDialog();
    return archived;
  };

  const handleDialogDelete = async (goal: Goal): Promise<boolean> => {
    const deleted = await removeGoalEntry(goal);
    if (deleted) closeDialog();
    return deleted;
  };

  const activeGoals = goals.filter((goal) => goal.archivedAt === undefined);
  const archivedGoals = goals.filter((goal) => goal.archivedAt !== undefined);

  return (
    <section className="space-y-3">
      <SectionHeading
        title="Goals"
        description="Track targets across timer, memo, algorithm, and practice metrics."
        action={
          <Button type="button" size="sm" onClick={openCreateDialog}>
            <Plus />
            Add goal
          </Button>
        }
      />

      {activeGoals.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {activeGoals.map((goal) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              metricData={metricData}
              onEdit={openEditDialog}
              onArchive={(target) => {
                void setGoalArchived(target, true);
              }}
              onRestore={(target) => {
                void setGoalArchived(target, false);
              }}
              onDelete={(target) => {
                void removeGoalEntry(target);
              }}
            />
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="p-4">
            <EmptyState
              icon={Target}
              title="No active goals yet"
              description="Set a target — like a sub-25 ao5, a DNF-rate ceiling, or weekly practice minutes — to track progress and projected pace here."
            />
          </CardContent>
        </Card>
      )}

      {archivedGoals.length > 0 && (
        <div className="space-y-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setShowArchived((current) => !current)}
          >
            {showArchived ? "Hide" : "Show"} archived goals (
            {archivedGoals.length})
          </Button>
          {showArchived && (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {archivedGoals.map((goal) => (
                <GoalCard
                  key={goal.id}
                  goal={goal}
                  metricData={metricData}
                  archived
                  onEdit={openEditDialog}
                  onArchive={(target) => {
                    void setGoalArchived(target, true);
                  }}
                  onRestore={(target) => {
                    void setGoalArchived(target, false);
                  }}
                  onDelete={(target) => {
                    void removeGoalEntry(target);
                  }}
                />
              ))}
            </div>
          )}
        </div>
      )}

      <GoalFormDialog
        open={dialogOpen}
        goal={editingGoal}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            closeDialog();
            return;
          }
          setDialogOpen(true);
        }}
        onSubmit={handleDialogSubmit}
        onArchive={handleDialogArchive}
        onDelete={handleDialogDelete}
      />
    </section>
  );
}
