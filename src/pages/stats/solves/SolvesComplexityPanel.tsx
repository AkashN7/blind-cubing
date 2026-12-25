import { Brain, Shuffle, Target } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { ScrambleAttempt, Solve } from "@/db/database";
import { DEFAULT_PARITY_EDGE_SWAP } from "@/lib/cube/scramble-trainer";
import { formatPercent } from "@/lib/stats/format";
import {
  analyzeSolvesComplexityBatch,
  summarizeScrambleAdjustedSolves,
  summarizeScrambleTrainerCorrelation,
  type ScrambleAdjustedSeriesPoint,
  type ScrambleComplexityBucket,
  type ScrambleComplexityMetrics,
} from "@/lib/stats/scramble-complexity";
import { useCoverageSettings } from "@/lib/stats/use-coverage-settings";
import { useSettingsStore } from "@/stores/settings-store";
import { ChartCard, MetricCard } from "../StatsUi";
import { ScrambleComplexityProgressionChart } from "./SolvesCharts";
import { formatDateShort, formatMs } from "./solves-shared";

const COMPLEXITY_BUCKETS: readonly ScrambleComplexityBucket[] = [
  "light",
  "standard",
  "heavy",
];

const BUCKET_LABELS: Record<ScrambleComplexityBucket, string> = {
  light: "Light",
  standard: "Standard",
  heavy: "Heavy",
};

interface ComplexityState {
  loading: boolean;
  done: number;
  total: number;
  complexityMap: ReadonlyMap<number, ScrambleComplexityMetrics> | null;
}

const INITIAL_STATE: ComplexityState = {
  loading: false,
  done: 0,
  total: 0,
  complexityMap: null,
};

function formatCorrelation(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "--";
  const sign = value >= 0 ? "+" : "";
  return `Pearson r ${sign}${value.toFixed(2)}`;
}

function bucketAttempts(
  points: readonly ScrambleAdjustedSeriesPoint[],
  bucket: ScrambleComplexityBucket,
): number {
  return points.filter((point) => point.bucket === bucket).length;
}

export function SolvesComplexityPanel({
  solves,
  scrambleAttempts = [],
}: {
  solves: Solve[];
  scrambleAttempts?: ScrambleAttempt[];
}) {
  const { primaryMethod, cornerBuffer, edgeBuffer } = useCoverageSettings();
  const storedParityEdgeSwap = useSettingsStore(
    (state) => state.parityEdgeSwap,
  );
  const parityEdgeSwap = storedParityEdgeSwap ?? DEFAULT_PARITY_EDGE_SWAP;

  const candidates = useMemo(
    () =>
      solves.filter(
        (solve): solve is Solve & { id: number; scramble: string } =>
          solve.id !== undefined && Boolean(solve.scramble?.trim()),
      ),
    [solves],
  );

  const [state, setState] = useState<ComplexityState>(INITIAL_STATE);

  useEffect(() => {
    if (candidates.length === 0) {
      setState((previous) =>
        previous === INITIAL_STATE ? previous : INITIAL_STATE,
      );
      return;
    }

    const controller = new AbortController();
    let active = true;

    setState({
      loading: true,
      done: 0,
      total: candidates.length,
      complexityMap: null,
    });

    analyzeSolvesComplexityBatch(
      candidates,
      {
        method: primaryMethod,
        buffers: {
          corner: cornerBuffer,
          edge: edgeBuffer,
          parityEdgeSwap,
        },
      },
      {
        signal: controller.signal,
        onProgress: (done, total) => {
          if (!active) return;
          setState((previous) => ({
            ...previous,
            done,
            total,
            loading: true,
            complexityMap: null,
          }));
        },
      },
    )
      .then((complexityMap) => {
        if (!active || controller.signal.aborted) return;
        setState({
          loading: false,
          done: candidates.length,
          total: candidates.length,
          complexityMap,
        });
      })
      .catch(() => {
        if (!active) return;
        setState({
          loading: false,
          done: 0,
          total: candidates.length,
          complexityMap: new Map(),
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    candidates,
    cornerBuffer,
    edgeBuffer,
    parityEdgeSwap,
    primaryMethod,
  ]);

  const summary = useMemo(
    () =>
      state.complexityMap
        ? summarizeScrambleAdjustedSolves(solves, state.complexityMap)
        : null,
    [solves, state.complexityMap],
  );

  const adjustedSeries = useMemo(
    () => summary?.adjustedSeries ?? [],
    [summary],
  );
  const validSeries = adjustedSeries.filter(
    (point) => point.timePerTargetMs !== null,
  );
  const skippedCount =
    state.complexityMap !== null
      ? Math.max(0, candidates.length - state.complexityMap.size)
      : 0;

  const correlation = useMemo(
    () =>
      summarizeScrambleTrainerCorrelation(adjustedSeries, scrambleAttempts),
    [adjustedSeries, scrambleAttempts],
  );
  const validScrambleAttempts = scrambleAttempts.filter(
    (attempt) => attempt.valid,
  ).length;

  const progressionTable = useMemo(
    () => ({
      columns: [
        {
          header: "Solve",
          accessor: (point: ScrambleAdjustedSeriesPoint) => `#${point.solveId}`,
        },
        {
          header: "Date",
          accessor: (point: ScrambleAdjustedSeriesPoint) =>
            formatDateShort(point.timestamp),
        },
        {
          header: "Complexity",
          accessor: (point: ScrambleAdjustedSeriesPoint) =>
            BUCKET_LABELS[point.bucket],
        },
        {
          header: "Targets",
          accessor: (point: ScrambleAdjustedSeriesPoint) =>
            String(point.totalTargets),
        },
        {
          header: "Time per target",
          accessor: (point: ScrambleAdjustedSeriesPoint) =>
            formatMs(point.timePerTargetMs),
        },
        {
          header: "Result",
          accessor: (point: ScrambleAdjustedSeriesPoint) =>
            point.dnf ? "DNF" : "Valid",
        },
      ],
      rows: adjustedSeries,
    }),
    [adjustedSeries],
  );

  return (
    <div className="space-y-4">
      <ChartCard
        title="Scramble-adjusted solves"
        description="Valid time divided by memo targets, grouped by scramble complexity from break-ins, flips or twists, and parity."
        sampleCount={summary ? adjustedSeries.length : undefined}
      >
        <div className="space-y-3">
          {state.loading ? (
            <div className="space-y-2 rounded-lg border border-dashed p-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-medium">Analyzing scrambles...</span>
                <span className="tabular-nums text-muted-foreground">
                  {state.done} / {state.total}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Analyzing scramble complexity"
                aria-valuemin={0}
                aria-valuemax={Math.max(1, state.total)}
                aria-valuenow={Math.min(state.done, Math.max(1, state.total))}
                className="h-2 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full bg-primary transition-[width]"
                  style={{
                    width: `${state.total > 0 ? Math.min(100, (state.done / state.total) * 100) : 0}%`,
                  }}
                />
              </div>
            </div>
          ) : !summary ? (
            <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
              No timer solves with captured scrambles in this range.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Median time per target
                </span>
                <span className="text-xl font-semibold tabular-nums">
                  {formatMs(summary.timePerTargetMs)}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  from {validSeries.length} valid analyzed{" "}
                  {validSeries.length === 1 ? "solve" : "solves"}
                </span>
              </div>

              <div className="grid gap-2 sm:grid-cols-3">
                {COMPLEXITY_BUCKETS.map((bucket) => {
                  const attempts = bucketAttempts(adjustedSeries, bucket);
                  return (
                    <div
                      key={bucket}
                      data-complexity-bucket={bucket}
                      className="rounded-lg border bg-background/60 px-3 py-2"
                    >
                      <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                        {BUCKET_LABELS[bucket]}
                      </div>
                      <div className="mt-0.5 text-lg font-semibold tabular-nums">
                        {formatMs(summary.medianByComplexityBucket[bucket])}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Median time / target · n={attempts}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        DNF rate{" "}
                        {formatPercent(
                          summary.dnfRateByComplexityBucket[bucket],
                          1,
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {skippedCount > 0 && (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  {skippedCount}{" "}
                  {skippedCount === 1 ? "scramble was" : "scrambles were"}{" "}
                  skipped because the scramble could not be analyzed.
                </p>
              )}
            </>
          )}
        </div>
      </ChartCard>

      {summary && (
        <ChartCard
          title="Time per target progression"
          description="Chronological time per target for valid solves with an analyzed scramble."
          sampleCount={validSeries.length}
          tableData={
            adjustedSeries.length > 0 ? progressionTable : undefined
          }
        >
          {validSeries.length > 0 ? (
            <ScrambleComplexityProgressionChart points={adjustedSeries} />
          ) : (
            <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
              No valid scramble-adjusted solve times yet.
            </p>
          )}
        </ChartCard>
      )}

      {scrambleAttempts.length > 0 && (
        <ChartCard
          title="Scramble Trainer correlation"
          description="Daily average timer time per target compared with Scramble Trainer accuracy on shared practice days."
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <MetricCard
              label="Timer time per target"
              value={formatMs(correlation.timerTimePerTargetMs)}
              sampleCount={correlation.sampleDays}
              hint={`Across ${correlation.sampleDays} shared practice ${correlation.sampleDays === 1 ? "day" : "days"}`}
              icon={Shuffle}
            />
            <MetricCard
              label="Scramble Trainer accuracy"
              value={formatPercent(correlation.scrambleAccuracy, 1)}
              sampleCount={scrambleAttempts.length}
              hint={`${validScrambleAttempts} of ${scrambleAttempts.length} scramble trainer attempts valid`}
              icon={Target}
            />
            <MetricCard
              label="Timer–scramble correlation"
              value={formatCorrelation(correlation.correlation)}
              sampleCount={correlation.sampleDays}
              hint={
                correlation.correlation === null
                  ? "Needs ≥ 3 shared practice days"
                  : "Daily timer pace vs scramble accuracy"
              }
              icon={Brain}
            />
          </div>
        </ChartCard>
      )}
    </div>
  );
}
