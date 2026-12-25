import type { BldMethod, ScrambleAttempt, Solve } from "@/db/database";
import {
  DEFAULT_PARITY_EDGE_SWAP,
  buildExpectedLettersFromScramble,
  type ScrambleBufferSelection,
} from "@/lib/cube/scramble-trainer";
import { DEFAULT_BUFFERS } from "@/lib/cube/speffz";
import { applyPenaltyToTime } from "@/lib/timer/solve-stats";
import { median } from "./format";

export type ScrambleComplexityBucket = "light" | "standard" | "heavy";

export interface ScrambleComplexityMetrics {
  totalTargets: number;
  edgeTargets: number;
  cornerTargets: number;
  edgeCycles: number;
  cornerCycles: number;
  edgeBreakIns: number;
  cornerBreakIns: number;
  edgeFlips: number;
  cornerTwists: number;
  parity: boolean;
  complexityScore: number;
  bucket: ScrambleComplexityBucket;
}

const LIGHT_COMPLEXITY_MAX = 18;
const STANDARD_COMPLEXITY_MAX = 28;
const BREAK_IN_WEIGHT = 1.5;
const FLIP_TWIST_WEIGHT = 1.5;
const PARITY_WEIGHT = 2;
const DEFAULT_CHUNK_SIZE = 8;

const complexityCache = new Map<string, ScrambleComplexityMetrics>();

function classifyComplexityBucket(
  score: number,
): ScrambleComplexityBucket {
  if (score <= LIGHT_COMPLEXITY_MAX) return "light";
  if (score <= STANDARD_COMPLEXITY_MAX) return "standard";
  return "heavy";
}

export interface ScrambleComplexityContext {
  method: BldMethod;
  buffers?: ScrambleBufferSelection;
}

export async function analyzeScrambleComplexity(
  scramble: string,
  method: BldMethod,
  buffers: ScrambleBufferSelection = {},
): Promise<ScrambleComplexityMetrics> {
  const defaults = DEFAULT_BUFFERS[method];
  const corner = buffers.corner ?? defaults.corner;
  const edge = buffers.edge ?? defaults.edge;
  const parityEdgeSwap = buffers.parityEdgeSwap ?? DEFAULT_PARITY_EDGE_SWAP;
  const cacheKey = `${scramble}|${method}|${corner}|${edge}|${parityEdgeSwap}`;
  const cached = complexityCache.get(cacheKey);
  if (cached) return cached;

  const target = await buildExpectedLettersFromScramble(scramble, method, {
    corner,
    edge,
    parityEdgeSwap,
  });
  const edgeTargets = target.edges.length;
  const cornerTargets = target.corners.length;
  const edgeFlips = target.edgeFlips.length;
  const cornerTwists = target.cornerTwists.length;
  const totalTargets =
    edgeTargets + cornerTargets + edgeFlips + cornerTwists;
  const edgeBreakIns = target.edgeTrace.cycles.filter(
    (cycle) => !cycle.isBufferCycle,
  ).length;
  const cornerBreakIns = target.cornerTrace.cycles.filter(
    (cycle) => !cycle.isBufferCycle,
  ).length;
  const complexityScore =
    totalTargets +
    (edgeBreakIns + cornerBreakIns) * BREAK_IN_WEIGHT +
    (edgeFlips + cornerTwists) * FLIP_TWIST_WEIGHT +
    (target.parity ? PARITY_WEIGHT : 0);

  const metrics: ScrambleComplexityMetrics = {
    totalTargets,
    edgeTargets,
    cornerTargets,
    edgeCycles: target.edgeTrace.cycles.length,
    cornerCycles: target.cornerTrace.cycles.length,
    edgeBreakIns,
    cornerBreakIns,
    edgeFlips,
    cornerTwists,
    parity: target.parity,
    complexityScore,
    bucket: classifyComplexityBucket(complexityScore),
  };
  complexityCache.set(cacheKey, metrics);
  return metrics;
}

export interface AnalyzeSolvesComplexityBatchOptions {
  chunkSize?: number;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

function yieldToNextChunk(signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve();
  if (!signal) {
    return new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
  }

  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timeoutId);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timeoutId = setTimeout(finish, 0);
    signal.addEventListener("abort", finish, { once: true });
  });
}

export async function analyzeSolvesComplexityBatch(
  solves: readonly Solve[],
  context: ScrambleComplexityContext,
  options: AnalyzeSolvesComplexityBatchOptions = {},
): Promise<Map<number, ScrambleComplexityMetrics>> {
  const eligible = solves.filter(
    (solve) => solve.id !== undefined && solve.scramble?.trim(),
  );
  const total = eligible.length;
  const chunkSize =
    Number.isFinite(options.chunkSize) && (options.chunkSize ?? 0) > 0
      ? Math.max(1, Math.floor(options.chunkSize as number))
      : DEFAULT_CHUNK_SIZE;
  const results = new Map<number, ScrambleComplexityMetrics>();
  const signal = options.signal;

  for (let index = 0; index < eligible.length; index += chunkSize) {
    if (signal?.aborted) break;
    const chunk = eligible.slice(index, index + chunkSize);
    const metrics = await Promise.all(
      chunk.map(async (solve) => {
        try {
          return await analyzeScrambleComplexity(
            solve.scramble as string,
            context.method,
            context.buffers,
          );
        } catch {
          return null;
        }
      }),
    );
    if (signal?.aborted) break;
    chunk.forEach((solve, chunkIndex) => {
      const result = metrics[chunkIndex];
      if (result) {
        results.set(solve.id as number, result);
      }
    });
    options.onProgress?.(Math.min(index + chunk.length, total), total);

    if (index + chunkSize < eligible.length) {
      await yieldToNextChunk(signal);
    }
  }

  return results;
}

function dayKey(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function pearsonCorrelation(
  xs: readonly number[],
  ys: readonly number[],
): number | null {
  if (xs.length !== ys.length || xs.length < 3) return null;
  const meanX = xs.reduce((sum, value) => sum + value, 0) / xs.length;
  const meanY = ys.reduce((sum, value) => sum + value, 0) / ys.length;
  let numerator = 0;
  let sumX2 = 0;
  let sumY2 = 0;
  for (let index = 0; index < xs.length; index += 1) {
    const dx = xs[index] - meanX;
    const dy = ys[index] - meanY;
    numerator += dx * dy;
    sumX2 += dx * dx;
    sumY2 += dy * dy;
  }
  if (sumX2 === 0 || sumY2 === 0) return null;
  return Math.max(
    -1,
    Math.min(1, numerator / Math.sqrt(sumX2 * sumY2)),
  );
}

export interface ScrambleTrainerCorrelationSummary {
  sampleDays: number;
  timerTimePerTargetMs: number | null;
  scrambleAccuracy: number | null;
  correlation: number | null;
}

export function summarizeScrambleTrainerCorrelation(
  series: readonly ScrambleAdjustedSeriesPoint[],
  attempts: readonly ScrambleAttempt[],
): ScrambleTrainerCorrelationSummary {
  const timerByDay = new Map<string, number[]>();
  for (const point of series) {
    if (point.timePerTargetMs === null) continue;
    const key = dayKey(point.timestamp);
    const values = timerByDay.get(key) ?? [];
    values.push(point.timePerTargetMs);
    timerByDay.set(key, values);
  }

  const attemptByDay = new Map<string, { valid: number; total: number }>();
  for (const attempt of attempts) {
    const key = dayKey(attempt.timestamp);
    const day = attemptByDay.get(key) ?? { valid: 0, total: 0 };
    day.total += 1;
    if (attempt.valid) day.valid += 1;
    attemptByDay.set(key, day);
  }

  const timePerTarget: number[] = [];
  const scrambleAccuracy: number[] = [];
  for (const [key, times] of timerByDay) {
    const day = attemptByDay.get(key);
    if (!day || day.total === 0) continue;
    const dailyTime = times.reduce((sum, value) => sum + value, 0) / times.length;
    timePerTarget.push(dailyTime);
    scrambleAccuracy.push(day.valid / day.total);
  }

  const validAttempts = attempts.filter((attempt) => attempt.valid).length;
  const validSeries = series
    .map((point) => point.timePerTargetMs)
    .filter((value): value is number => value !== null);

  return {
    sampleDays: timePerTarget.length,
    timerTimePerTargetMs: median(validSeries),
    scrambleAccuracy:
      attempts.length > 0 ? validAttempts / attempts.length : null,
    correlation: pearsonCorrelation(timePerTarget, scrambleAccuracy),
  };
}

export interface ScrambleAdjustedSeriesPoint {
  solveId: number;
  timestamp: number;
  bucket: ScrambleComplexityBucket;
  totalTargets: number;
  complexityScore: number;
  dnf: boolean;
  timeMs: number;
  timePerTargetMs: number | null;
}

export interface ScrambleAdjustedSummary {
  timePerTargetMs: number | null;
  medianByComplexityBucket: Record<
    ScrambleComplexityBucket,
    number | null
  >;
  dnfRateByComplexityBucket: Record<
    ScrambleComplexityBucket,
    number | null
  >;
  adjustedSeries: ScrambleAdjustedSeriesPoint[];
}

function emptyBucketRecord<T>(
  create: () => T,
): Record<ScrambleComplexityBucket, T> {
  return { light: create(), standard: create(), heavy: create() };
}

export function summarizeScrambleAdjustedSolves(
  solves: readonly Solve[],
  complexityMap: ReadonlyMap<number, ScrambleComplexityMetrics>,
): ScrambleAdjustedSummary {
  const points: ScrambleAdjustedSeriesPoint[] = [];

  for (const solve of solves) {
    if (solve.id === undefined) continue;
    const complexity = complexityMap.get(solve.id);
    if (!complexity) continue;

    const dnf = solve.penalty === "DNF";
    const timeMs = dnf
      ? solve.totalTimeMs
      : applyPenaltyToTime(solve.totalTimeMs, solve.penalty);
    const validTime = Number.isFinite(timeMs) && timeMs > 0 ? timeMs : null;
    points.push({
      solveId: solve.id,
      timestamp: solve.timestamp,
      bucket: complexity.bucket,
      totalTargets: complexity.totalTargets,
      complexityScore: complexity.complexityScore,
      dnf,
      timeMs,
      timePerTargetMs:
        !dnf && validTime !== null && complexity.totalTargets > 0
          ? validTime / complexity.totalTargets
          : null,
    });
  }

  points.sort((left, right) => left.timestamp - right.timestamp);

  const validPerTarget = points
    .map((point) => point.timePerTargetMs)
    .filter((value): value is number => value !== null);

  const medianByBucket = emptyBucketRecord<number[]>(() => []);
  const dnfByBucket = emptyBucketRecord(() => ({
    dnf: 0,
    total: 0,
  }));

  for (const point of points) {
    const bucketTimes = medianByBucket[point.bucket];
    if (point.timePerTargetMs !== null) {
      bucketTimes.push(point.timePerTargetMs);
    }
    const bucketDnf = dnfByBucket[point.bucket];
    bucketDnf.total += 1;
    if (point.dnf) bucketDnf.dnf += 1;
  }

  return {
    timePerTargetMs: median(validPerTarget),
    medianByComplexityBucket: {
      light: median(medianByBucket.light),
      standard: median(medianByBucket.standard),
      heavy: median(medianByBucket.heavy),
    },
    dnfRateByComplexityBucket: {
      light:
        dnfByBucket.light.total > 0
          ? dnfByBucket.light.dnf / dnfByBucket.light.total
          : null,
      standard:
        dnfByBucket.standard.total > 0
          ? dnfByBucket.standard.dnf / dnfByBucket.standard.total
          : null,
      heavy:
        dnfByBucket.heavy.total > 0
          ? dnfByBucket.heavy.dnf / dnfByBucket.heavy.total
          : null,
    },
    adjustedSeries: points,
  };
}
