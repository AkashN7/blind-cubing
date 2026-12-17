# WP-2G: Scramble Complexity, Scramble/Cubie Analytics & Goal Projections

- **Stage / Dependencies:** Stage 2; depends on `WP-1A`, `WP-2A`, `WP-2B`. Can run in parallel with WP-2C..2F.
- **Goal:** Build the scramble-complexity analyzer (with memoization), Scramble & Cubie analytics selectors, and Goal pace/projection range calculator.

## Files to Read First

- `src/lib/cube/scramble-trainer.ts`
- `src/lib/cube/cycle-tracer.ts`
- `src/lib/stats/goals.ts` (from WP-1E)
- `src/stores/settings-store.ts`

## Files to Create

- `src/lib/stats/scramble-complexity.ts`
- `src/lib/stats/scramble-complexity.test.ts`
- `src/lib/stats/scramble-analytics.ts`
- `src/lib/stats/scramble-analytics.test.ts`
- `src/lib/stats/cubie-analytics.ts`
- `src/lib/stats/cubie-analytics.test.ts`

## Files to Modify

- `src/lib/stats/goals.ts`
- `src/lib/stats/goals.test.ts`

## Detailed Specification

1. Create `src/lib/stats/scramble-complexity.ts`:
   - Define `ScrambleComplexityMetrics`: `{ totalTargets: number; edgeTargets: number; cornerTargets: number; edgeCycles: number; cornerCycles: number; edgeBreakIns: number; cornerBreakIns: number; edgeFlips: number; cornerTwists: number; parity: boolean; complexityScore: number; bucket: "light" | "standard" | "heavy" }`.
   - Implement async `analyzeScrambleComplexity(scramble, method, buffers)` using `buildExpectedLettersFromScramble` with an in-memory `Map<string, ScrambleComplexityMetrics>` cache keyed by `${scramble}|${method}|${corner}|${edge}|${parityEdgeSwap}`.
   - Implement `analyzeSolvesComplexityBatch(solves, context, options?: { chunkSize?: number; onProgress?: (done, total) => void })` yielding `Map<number, ScrambleComplexityMetrics>` plus `summarizeScrambleAdjustedSolves(solves, complexityMap)` (`timePerTargetMs`, `medianByComplexityBucket`, `dnfRateByComplexityBucket`, `adjustedSeries`).

2. Create `src/lib/stats/scramble-analytics.ts`:
   - `summarizeScrambleAttempts(attempts)`: overall valid accuracy, `solutionShownRate`, `medianElapsedMs`, `p90ElapsedMs`, section accuracy (`edges`, `corners`, `flips`, `twists`, `parity`), `errorTaxonomyCounts`, `methodAndBufferBreakdown`, and correlation summary vs timer DNF rate.

3. Create `src/lib/stats/cubie-analytics.ts`:
   - `summarizeCubieAttempts(attempts)`: overall accuracy, edge vs corner accuracy & median latency, per-letter (`A–X`) stats (`attempts`, `accuracy`, `medianElapsedMs`), 24×24 confusion matrix (`userAnswer` × `correctAnswer`), and `recommendWeakCubieLetters(letterStats, minAttempts = 3)`.

4. Extend `src/lib/stats/goals.ts`:
   - Add `projectGoalCompletion(goal, timeSeriesPoints)`: computes recent slope using rolling medians over valid points (`>= MIN_PROJECTION_N`) and returns `{ status: "insufficient_data" | "achieved" | "on_track" | "stalled" | "regressing"; optimisticMsOrDays?: number; medianMsOrDays?: number; conservativeMsOrDays?: number; note: string }` — always a **range** at current pace, never a single false-precision date.

## Acceptance Criteria & Verification

- Verify `analyzeScrambleComplexity` correctly counts targets, cycles, break-ins, flips, twists, parity.
- Verify `projectGoalCompletion` returns a range and respects `MIN_PROJECTION_N`.
- Run `npm run test -- src/lib/stats/scramble-complexity.test.ts src/lib/stats/scramble-analytics.test.ts src/lib/stats/cubie-analytics.test.ts src/lib/stats/goals.test.ts`.