# WP-2A: Sample-Size Policy, Percentiles, Rolling Averages & Delta Primitives

- **Stage / Dependencies:** Stage 2; depends on `WP-1A` types. Can run in parallel with WP-2B.
- **Goal:** Establish shared statistical primitives, WCA rolling metrics (`mo3`, `ao5`, `ao12`, `ao50`, `ao100`, best rolling averages), percentiles (`p10`–`p99`), IQR, CV, percentage-point deltas, and the central minimum-`n` policy.

## Files to Read First

- `src/lib/timer/solve-stats.ts`
- `src/lib/timer/solve-stats.test.ts`
- `src/lib/stats/format.ts`

## Files to Create

- `src/lib/stats/sample-size.ts`
- `src/lib/stats/sample-size.test.ts`

## Files to Modify

- `src/lib/timer/solve-stats.ts`
- `src/lib/timer/solve-stats.test.ts`
- `src/lib/stats/format.ts`

## Detailed Specification

1. Create `src/lib/stats/sample-size.ts`:
   - Export constants: `MIN_PERCENTILES_N = 20`, `MIN_P99_N = 100`, `MIN_RETENTION_BUCKET_N = 30`, `MIN_TIME_OF_DAY_N = 20`, `MIN_PAIR_ATTEMPTS_DEFAULT = 3`, `MIN_ALG_ATTEMPTS_DEFAULT = 3`, `MIN_PROJECTION_N = 15`.
   - Export `checkSampleSize(actual: number, required: number): { sufficient: boolean; actual: number; required: number; message: string }`.

2. Extend `src/lib/timer/solve-stats.ts`:
   - Add `calculateMeanOf3(solves: readonly number[]): number | null` (WCA: returns `null` if `< 3`; returns `Infinity` if any of last 3 is non-finite; else mean of last 3).
   - Add `calculateAo50(solves: readonly number[]): number | null`.
   - Add `calculateBestRollingAverage(effectiveTimes: readonly number[], count: number, mode?: "wca" | "mean"): { value: number; endIndex: number } | null` (ignores `Infinity` when scanning best finite rolling window; if all windows are `Infinity` and at least one window exists, returns `Infinity` at first index).

3. Extend `src/lib/stats/format.ts`:
   - Add `percentile(values: readonly number[], p: number): number | null` (linear interpolation on sorted finite values, `p` in `0..100`).
   - Add `interquartileRange(values: readonly number[]): number | null` (`p75 - p25`).
   - Add `coefficientOfVariation(values: readonly number[]): number | null` (`standardDeviation / average`, guarded against `mean === 0` or `n < 2`).
   - Add `percentagePointChange(currentRate: number | null, previousRate: number | null): number | null` (returns `(currentRate - previousRate) * 100` in percentage points).
   - Add `formatPercentagePointDelta(points: number | null, digits = 1): string` (e.g. `"+6.0 pp"`, `"-3.2 pp"`, `"0.0 pp"`).

## Acceptance Criteria & Verification

- Unit tests cover `calculateMeanOf3` with DNF, `calculateAo50`, `calculateBestRollingAverage`, `percentile` (p10/p25/p50/p75/p90/p95/p99), `IQR`, `CV`, `percentagePointChange`, and `checkSampleSize`.
- Run `npm run test -- src/lib/timer/solve-stats.test.ts src/lib/stats/sample-size.test.ts`.