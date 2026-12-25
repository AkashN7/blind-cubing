import { Brain, CircleCheck, Clock3, Gauge, Target } from "lucide-react";
import { useMemo } from "react";
import type { MemoLatencyQuadrant } from "@/lib/stats/memo-analytics";
import {
  analyzeMemoLapsesAndAdherence,
  analyzeMemoSittingFatigue,
  buildMemoRetentionCurve,
  buildMemoRetentionTrend,
  buildRetentionByInterval,
  summarizeMemoLatencyAndEfficiency,
} from "@/lib/stats/memo-analytics";
import { formatCount } from "@/lib/stats/format";
import { MIN_RETENTION_BUCKET_N } from "@/lib/stats/sample-size";
import { formatDuration } from "@/lib/timer/solve-stats";
import { buildDurationCompare, buildRateCompare } from "../compare-helpers";
import { Badge, ChartCard, MetricCard } from "../StatsUi";
import {
  MemoIntervalRetentionChart,
  MemoLatencyScatterChart,
  MemoRetentionTrendChart,
  MemoSittingFatigueChart,
} from "./MemoCharts";
import {
  CaptureGuard,
  CollectingDataNotice,
  LegacyCaptureNote,
} from "./memo-capture";
import {
  formatMemoInterval,
  formatMemoLatency,
  formatMemoPercent,
  formatSignedPoints,
  type MemoSubtabProps,
} from "./memo-shared";
import { MemoConfusionPanel } from "./MemoConfusionPanel";

const QUADRANT_LABELS: Record<MemoLatencyQuadrant, string> = {
  "fast-accurate": "Fast & accurate",
  "slow-accurate": "Slow & accurate",
  "fast-inaccurate": "Fast & inaccurate",
  "slow-inaccurate": "Slow & inaccurate",
};

function RetentionStat({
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

export function MemoRetentionSubtab({
  data,
  direction,
  range,
  now,
  allDirectionEvents,
  rangeDirectionEvents,
  compareDirectionEvents,
  compareWindow,
  compareLabel,
}: MemoSubtabProps) {
  const effectiveWindow = data.primaryWindow ?? range;

  const trend = useMemo(
    () =>
      buildMemoRetentionTrend(
        allDirectionEvents,
        effectiveWindow,
        now,
        direction,
      ),
    [allDirectionEvents, direction, effectiveWindow, now],
  );
  const compareTrend = useMemo(
    () =>
      compareDirectionEvents
        ? buildMemoRetentionTrend(
            compareDirectionEvents,
            compareWindow ?? effectiveWindow,
            now,
            direction,
          )
        : null,
    [compareDirectionEvents, compareWindow, direction, effectiveWindow, now],
  );
  const interval = useMemo(
    () => buildRetentionByInterval(rangeDirectionEvents, direction),
    [direction, rangeDirectionEvents],
  );
  const retentionCurve = useMemo(
    () => buildMemoRetentionCurve(rangeDirectionEvents, direction),
    [direction, rangeDirectionEvents],
  );
  const latency = useMemo(
    () => summarizeMemoLatencyAndEfficiency(rangeDirectionEvents, direction),
    [direction, rangeDirectionEvents],
  );
  const compareLatency = useMemo(
    () =>
      compareDirectionEvents
        ? summarizeMemoLatencyAndEfficiency(compareDirectionEvents, direction)
        : null,
    [compareDirectionEvents, direction],
  );
  const lapses = useMemo(
    () => analyzeMemoLapsesAndAdherence(rangeDirectionEvents, direction),
    [direction, rangeDirectionEvents],
  );
  const compareLapses = useMemo(
    () =>
      compareDirectionEvents
        ? analyzeMemoLapsesAndAdherence(compareDirectionEvents, direction)
        : null,
    [compareDirectionEvents, direction],
  );
  const fatigue = useMemo(
    () => analyzeMemoSittingFatigue(rangeDirectionEvents, direction),
    [direction, rangeDirectionEvents],
  );

  const summary = trend.summary;
  const compareSummary = compareTrend?.summary ?? null;
  const matureBucket = interval.buckets[interval.buckets.length - 1];
  const intervalUncaptured =
    interval.totalCount > 0 && interval.capturedCount < interval.totalCount;
  const latencySufficient =
    latency.capturedCount >= MIN_RETENTION_BUCKET_N &&
    latency.totalCount > 0;
  const lapsesSufficient =
    lapses.intervalCapturedCount >= MIN_RETENTION_BUCKET_N &&
    lapses.totalCount > 0;
  const lateSufficient =
    lapsesSufficient &&
    lapses.scheduledCapturedCount >= MIN_RETENTION_BUCKET_N;
  const hasTrendPoints = trend.points.some((point) => point.allAttempts > 0);
  const hasIntervalChart = interval.buckets.some((bucket) => bucket.sufficient);
  const hasFatigueBuckets = fatigue.byOrderIndex.some(
    (bucket) => bucket.attempts > 0,
  );

  const medianLatencyValue =
    latencySufficient && latency.medianElapsedMs !== null
      ? formatDuration(latency.medianElapsedMs)
      : "--";
  const p90LatencyValue =
    latencySufficient && latency.p90ElapsedMs !== null
      ? formatDuration(latency.p90ElapsedMs)
      : "--";
  const correctPerMinuteValue =
    latencySufficient && latency.correctPerMinute !== null
      ? `${latency.correctPerMinute.toFixed(2)} / min`
      : "--";
  const scheduledCapturedCount =
    retentionCurve.onTimeReviewCount + retentionCurve.lateReviewCount;
  const retentionCurveSampleCount = retentionCurve.points.reduce(
    (sum, point) => sum + point.attempts,
    0,
  );
  const latePenaltyHint =
    retentionCurve.lateReviewPenalty !== null
      ? `${retentionCurve.onTimeReviewCount} on-time vs ${retentionCurve.lateReviewCount} late scheduled reviews`
      : retentionCurve.points.length === 0
        ? "Need ≥ 1 sufficient interval bucket"
        : scheduledCapturedCount < MIN_RETENTION_BUCKET_N
          ? `Need ≥ ${MIN_RETENTION_BUCKET_N} scheduled reviews`
          : "Need both on-time and late scheduled reviews";

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <MetricCard
          label="Typed-only accuracy"
          value={formatMemoPercent(summary.typedOnlyAccuracy)}
          icon={CircleCheck}
          sampleCount={summary.typedAttempts}
          tooltip="Accuracy on typed answers only. Reveals are excluded from this rate."
          hint={`${summary.typedCorrect} of ${summary.typedAttempts} typed reviews correct`}
          compare={
            compareSummary
              ? buildRateCompare(
                  summary.typedOnlyAccuracy,
                  compareSummary.typedOnlyAccuracy,
                  summary.typedAttempts,
                  compareSummary.typedAttempts,
                  { baselineLabel: compareLabel },
                )
              : undefined
          }
        />
        <MetricCard
          label="All-review accuracy"
          value={formatMemoPercent(summary.allReviewAccuracy)}
          icon={Target}
          sampleCount={summary.totalAttempts}
          tooltip="Accuracy across all reviews, counting revealed answers as incorrect."
          hint={`${summary.allCorrect} of ${summary.totalAttempts} reviews correct`}
          compare={
            compareSummary
              ? buildRateCompare(
                  summary.allReviewAccuracy,
                  compareSummary.allReviewAccuracy,
                  summary.totalAttempts,
                  compareSummary.totalAttempts,
                  { baselineLabel: compareLabel },
                )
              : undefined
          }
        />
        <MetricCard
          label="Reveal rate"
          value={formatMemoPercent(summary.revealRate)}
          icon={Brain}
          sampleCount={summary.totalAttempts}
          tooltip="Share of reviews where the answer was revealed instead of typed."
          hint={`${summary.revealCount} reveals in this range`}
          compare={
            compareSummary
              ? buildRateCompare(
                  summary.revealRate,
                  compareSummary.revealRate,
                  summary.totalAttempts,
                  compareSummary.totalAttempts,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
        />
      </div>

      <ChartCard
        title="True vs assisted retention"
        description={
          compareSummary
            ? `Typed-only accuracy, all-review accuracy, and reveal rate vs ${compareLabel ?? "Baseline"} (nA=${summary.totalAttempts} vs nB=${compareSummary.totalAttempts}).`
            : "Typed-only accuracy, all-review accuracy, and reveal rate over time in this direction."
        }
        sampleCount={compareSummary ? undefined : summary.totalAttempts}
        action={
          compareSummary ? (
            <Badge tone="neutral" className="tabular-nums">
              nA={summary.totalAttempts} vs nB={compareSummary.totalAttempts}
            </Badge>
          ) : undefined
        }
        tableData={{
          columns: [
            { header: "Period", accessor: (point) => point.label },
            { header: "Typed n", accessor: (point) => String(point.typedAttempts) },
            {
              header: "Typed-only accuracy",
              accessor: (point) => formatMemoPercent(point.typedAccuracy),
            },
            ...(compareTrend
              ? [
                  {
                    header: "Baseline typed accuracy",
                    accessor: (
                      point: (typeof trend.points)[number] & {
                        baselineTypedAccuracy?: number | null;
                      },
                    ) => formatMemoPercent(point.baselineTypedAccuracy),
                  },
                ]
              : []),
            { header: "All-review n", accessor: (point) => String(point.allAttempts) },
            {
              header: "All-review accuracy",
              accessor: (point) => formatMemoPercent(point.allAccuracy),
            },
            {
              header: "Reveal rate",
              accessor: (point) => formatMemoPercent(point.revealRate),
            },
          ],
          rows: compareTrend
            ? trend.points.map((point, index) => ({
                ...point,
                baselineTypedAccuracy:
                  compareTrend.points[index]?.typedAccuracy ?? null,
              }))
            : trend.points,
        }}
      >
        <div className="space-y-3">
          {summary.totalAttempts === 0 || !hasTrendPoints ? (
            <CollectingDataNotice detail="No reviews in this range." />
          ) : (
            <>
              <MemoRetentionTrendChart
                points={trend.points}
                comparePoints={compareTrend?.points}
                compareLabel={compareLabel}
              />
              {summary.typedAttempts === 0 && (
                <p className="text-xs text-muted-foreground">
                  No typed attempts yet in this range; typed-only accuracy is
                  unavailable.
                </p>
              )}
            </>
          )}
        </div>
      </ChartCard>

      <ChartCard
        title="Interval retention"
        description="Accuracy by elapsed interval before the review. Each bucket needs at least 30 captured reviews."
        sampleCount={interval.capturedCount}
        tableData={{
          columns: [
            { header: "Interval bucket", accessor: (bucket) => bucket.label },
            { header: "Captured n", accessor: (bucket) => String(bucket.attempts) },
            { header: "Correct", accessor: (bucket) => String(bucket.correct) },
            {
              header: "Accuracy",
              accessor: (bucket) =>
                bucket.sufficient && bucket.accuracy !== null
                  ? formatMemoPercent(bucket.accuracy)
                  : "Collecting data",
            },
            {
              header: "Minimum",
              accessor: (bucket) => `Need ≥ ${bucket.required}`,
            },
          ],
          rows: interval.buckets,
        }}
      >
        <div className="space-y-3">
          <CaptureGuard
            totalCount={interval.totalCount}
            capturedCount={interval.capturedCount}
            required={MIN_RETENTION_BUCKET_N}
            emptyDetail="No reviews in this range."
          />
          {hasIntervalChart && (
            <MemoIntervalRetentionChart buckets={interval.buckets} />
          )}
          {interval.capturedCount > 0 && !hasIntervalChart && (
            <p className="text-xs text-muted-foreground">
              No interval bucket has reached 30 captured reviews yet.
            </p>
          )}
        </div>
      </ChartCard>

      <ChartCard
        title="Retention curve insights"
        description="Wilson 95% confidence bands appear on the interval accuracy chart. Decay and adherence summaries unlock once interval buckets meet the retention threshold."
        sampleCount={retentionCurveSampleCount}
        tableData={{
          columns: [
            {
              header: "Interval bucket",
              accessor: (point) => point.label,
            },
            {
              header: "Mean interval",
              accessor: (point) =>
                formatMemoInterval(point.meanIntervalDays),
            },
            {
              header: "Captured n",
              accessor: (point) => String(point.attempts),
            },
            {
              header: "Accuracy",
              accessor: (point) => formatMemoPercent(point.accuracy),
            },
            {
              header: "95% CI",
              accessor: (point) =>
                `${formatMemoPercent(point.ciLow)}–${formatMemoPercent(point.ciHigh)}`,
            },
          ],
          rows: retentionCurve.points,
        }}
      >
        {retentionCurve.points.length === 0 ? (
          <CollectingDataNotice
            detail={`Need ≥ ${MIN_RETENTION_BUCKET_N} captured reviews in an interval bucket to estimate the retention curve.`}
          />
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <RetentionStat
              label="Memory half-life"
              value={
                retentionCurve.halfLifeDays === null
                  ? "--"
                  : `${retentionCurve.halfLifeDays.toFixed(1)} d`
              }
              hint={
                retentionCurve.halfLifeDays === null
                  ? "Need ≥ 2 sufficient interval buckets with declining accuracy"
                  : "Estimated log-linear recall decay"
              }
            />
            <RetentionStat
              label="Late-review penalty"
              value={
                retentionCurve.lateReviewPenalty === null
                  ? "--"
                  : formatSignedPoints(
                      retentionCurve.lateReviewPenalty * 100,
                    )
              }
              hint={latePenaltyHint}
            />
            <RetentionStat
              label="On-time accuracy"
              value={formatMemoPercent(retentionCurve.onTimeAccuracy)}
              hint={
                retentionCurve.onTimeReviewCount > 0
                  ? `${retentionCurve.onTimeReviewCount} on-time scheduled reviews`
                  : "No on-time scheduled reviews yet"
              }
            />
            <RetentionStat
              label="Late accuracy"
              value={formatMemoPercent(retentionCurve.lateAccuracy)}
              hint={
                retentionCurve.lateReviewCount > 0
                  ? `${retentionCurve.lateReviewCount} late scheduled reviews`
                  : "No late scheduled reviews yet"
              }
            />
          </div>
        )}
      </ChartCard>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {interval.buckets.map((bucket) => (
          <div
            key={bucket.key}
            className="rounded-lg border bg-card p-3"
            data-bucket={bucket.key}
          >
            <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {bucket.label}
            </div>
            {bucket.sufficient && bucket.accuracy !== null ? (
              <>
                <div className="mt-1 text-xl font-semibold tabular-nums">
                  {formatMemoPercent(bucket.accuracy)}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {bucket.correct} of {bucket.attempts} correct · n=
                  {formatCount(bucket.attempts)}
                </div>
              </>
            ) : (
              <div className="mt-1 space-y-0.5">
                <p className="text-sm font-medium">Collecting data</p>
                <p className="text-[11px] text-muted-foreground">
                  Need ≥ {bucket.required} captured reviews (n=
                  {formatCount(bucket.attempts)}).
                </p>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          title="Mature retention"
          description="Accuracy on reviews after a 21+ day interval since the previous review."
          sampleCount={matureBucket.attempts}
        >
          <div className="space-y-3">
            {matureBucket.sufficient && matureBucket.accuracy !== null ? (
              <div>
                <div className="text-3xl font-semibold tabular-nums">
                  {formatMemoPercent(matureBucket.accuracy)}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {matureBucket.correct} of {matureBucket.attempts}{" "}
                  mature-interval reviews correct · n=
                  {formatCount(matureBucket.attempts)}
                </p>
              </div>
            ) : (
              <CollectingDataNotice
                detail={
                  matureBucket.attempts === 0
                    ? "No reviews with a 21+ day interval yet."
                    : `Need ≥ ${matureBucket.required} captured reviews (n=${formatCount(matureBucket.attempts)}).`
                }
              />
            )}
            <LegacyCaptureNote show={intervalUncaptured} />
          </div>
        </ChartCard>

        <ChartCard
          title="Lapses & adherence"
          description={
            compareLapses
              ? `Missed reviews after a learned interval vs ${compareLabel ?? "Baseline"} (nA=${formatCount(lapses.intervalCapturedCount)} vs nB=${formatCount(compareLapses.intervalCapturedCount)}).`
              : "Missed reviews after a learned interval, recovery after a miss, and late-review adherence."
          }
          sampleCount={compareLapses ? undefined : lapses.intervalCapturedCount}
          action={
            compareLapses ? (
              <Badge tone="neutral" className="tabular-nums">
                nA={formatCount(lapses.intervalCapturedCount)} vs nB=
                {formatCount(compareLapses.intervalCapturedCount)}
              </Badge>
            ) : undefined
          }
        >
          <div className="space-y-3">
            <CaptureGuard
              totalCount={lapses.totalCount}
              capturedCount={lapses.intervalCapturedCount}
              required={MIN_RETENTION_BUCKET_N}
              emptyDetail="No reviews in this range."
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <RetentionStat
                label="Lapse rate"
                value={
                  lapsesSufficient ? formatMemoPercent(lapses.lapseRate) : "--"
                }
                hint={
                  lapses.lapseOpportunities > 0
                    ? `${lapses.lapses} lapses / ${lapses.lapseOpportunities} opportunities`
                    : "No learned-interval reviews yet"
                }
              />
              <RetentionStat
                label="Recovery rate"
                value={
                  lapsesSufficient
                    ? formatMemoPercent(lapses.recoveryRate)
                    : "--"
                }
                hint={
                  lapses.recoveryOpportunities > 0
                    ? `${lapses.recoveries} of ${lapses.recoveryOpportunities} recovered after a miss`
                    : "No recovery opportunities yet"
                }
              />
              <RetentionStat
                label="Late review rate"
                value={
                  lateSufficient ? formatMemoPercent(lapses.lateReviewRate) : "--"
                }
                hint={
                  lateSufficient
                    ? `${lapses.lateReviewCount} late / ${lapses.scheduledCapturedCount} scheduled`
                    : `Need ≥ ${MIN_RETENTION_BUCKET_N} scheduled captures (n=${formatCount(lapses.scheduledCapturedCount)})`
                }
              />
              <RetentionStat
                label="Mean days late"
                value={
                  lateSufficient && lapses.meanLateDays !== null
                    ? `${lapses.meanLateDays.toFixed(1)} d`
                    : "--"
                }
                hint={
                  lateSufficient
                    ? `Across ${lapses.lateReviewCount} late reviews`
                    : "Collecting late-review timing"
                }
              />
            </div>
          </div>
        </ChartCard>
      </div>

      <ChartCard
        title="Recall latency & efficiency"
        description="Median and p90 recall latency plus correct answers per minute from captured elapsed times."
        sampleCount={latency.capturedCount}
        tableData={{
          columns: [
            { header: "Pair", accessor: (row) => row.pairId },
            { header: "Captured attempts", accessor: (row) => String(row.attempts) },
            { header: "Accuracy", accessor: (row) => formatMemoPercent(row.accuracy) },
            {
              header: "Median latency",
              accessor: (row) =>
                row.medianElapsedMs === null
                  ? "Not captured"
                  : formatDuration(row.medianElapsedMs),
            },
            { header: "Quadrant", accessor: (row) => QUADRANT_LABELS[row.quadrant] },
          ],
          rows: latency.pairQuadrants,
        }}
      >
        <div className="space-y-3">
          <CaptureGuard
            totalCount={latency.totalCount}
            capturedCount={latency.capturedCount}
            required={MIN_RETENTION_BUCKET_N}
            emptyDetail="No reviews in this range."
          />
          <div className="grid gap-2 sm:grid-cols-3">
            <RetentionStat
              label="Median latency"
              value={medianLatencyValue}
              hint={
                latencySufficient
                  ? compareLatency &&
                    compareLatency.capturedCount >= MIN_RETENTION_BUCKET_N &&
                    compareLatency.medianElapsedMs !== null
                    ? `${buildDurationCompare(
                        latency.medianElapsedMs,
                        compareLatency.medianElapsedMs,
                        latency.capturedCount,
                        compareLatency.capturedCount,
                      ).deltaText} vs ${formatDuration(compareLatency.medianElapsedMs)} (nA=${formatCount(latency.capturedCount)} vs nB=${formatCount(compareLatency.capturedCount)})`
                    : `n=${formatCount(latency.capturedCount)} captured`
                  : `Need ≥ ${MIN_RETENTION_BUCKET_N} captured reviews (n=${formatCount(latency.capturedCount)})`
              }
            />
            <RetentionStat
              label="p90 latency"
              value={p90LatencyValue}
              hint={`Requires n ≥ ${MIN_RETENTION_BUCKET_N} captured reviews (n=${formatCount(latency.capturedCount)})`}
            />
            <RetentionStat
              label="Correct / minute"
              value={correctPerMinuteValue}
              hint="Correct captured recalls per minute of recall time"
            />
          </div>
          {latencySufficient && latency.pairQuadrants.length > 0 && (
            <>
              <MemoLatencyScatterChart rows={latency.pairQuadrants} />
              <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                {(Object.keys(QUADRANT_LABELS) as MemoLatencyQuadrant[]).map(
                  (quadrant) => (
                    <span
                      key={quadrant}
                      className="rounded-full border px-2 py-0.5 tabular-nums"
                    >
                      {QUADRANT_LABELS[quadrant]}: {latency.quadrants[quadrant]}
                    </span>
                  ),
                )}
              </div>
            </>
          )}
        </div>
      </ChartCard>

      <ChartCard
        title="Sitting fatigue"
        description="Accuracy and median latency by card order within a sitting. Buckets need at least 3 reviews."
        sampleCount={fatigue.capturedCount}
        tableData={{
          columns: [
            { header: "Card order", accessor: (bucket) => bucket.label },
            { header: "Reviews", accessor: (bucket) => String(bucket.attempts) },
            {
              header: "Captured times",
              accessor: (bucket) => String(bucket.capturedCount),
            },
            {
              header: "Accuracy",
              accessor: (bucket) =>
                bucket.sufficient
                  ? formatMemoPercent(bucket.accuracy)
                  : "Collecting data",
            },
            {
              header: "Median latency",
              accessor: (bucket) =>
                bucket.sufficient
                  ? formatMemoLatency(bucket.medianElapsedMs)
                  : "Not captured",
            },
            {
              header: "Minimum",
              accessor: (bucket) => `Need ≥ ${bucket.required}`,
            },
          ],
          rows: fatigue.byOrderIndex,
        }}
      >
        <div className="space-y-3">
          <CaptureGuard
            totalCount={fatigue.totalCount}
            capturedCount={fatigue.capturedCount}
            required={MIN_RETENTION_BUCKET_N}
            emptyDetail="No reviews in this range."
          />
          {hasFatigueBuckets && (
            <MemoSittingFatigueChart buckets={fatigue.byOrderIndex} />
          )}
          {!hasFatigueBuckets && (
            <p className="text-xs text-muted-foreground">
              No reviews with card-order data in this range.
            </p>
          )}
          <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
            <Clock3 className="size-3" />
            Fatigue buckets only plot cards with at least 3 recorded reviews.
            <Gauge className="ml-2 size-3" />
            {fatigue.capturedCount} captured elapsed times of{" "}
            {formatCount(fatigue.totalCount)} reviews.
          </p>
        </div>
      </ChartCard>

      <MemoConfusionPanel
        events={rangeDirectionEvents}
        pairs={data.memoPairs}
        direction={direction}
      />
    </div>
  );
}
