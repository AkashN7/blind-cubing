# WP-5B: Scramble & Cubie Tabs

- **Stage / Dependencies:** Stage 5; depends on `WP-1D`, `WP-2G`, `WP-3A`, `WP-3B`.
- **Goal:** Build the Scramble and Cubie tabs with their respective analytics, complexity-adjusted views, and confusion matrices.

## Files to Read First

- `src/lib/stats/scramble-analytics.ts`
- `src/lib/stats/cubie-analytics.ts`
- `src/lib/stats/scramble-complexity.ts`
- `src/components/stats/MetricCard.tsx`, `ChartCard.tsx`, `VirtualizedTable.tsx`, `ChartTableToggle.tsx`

## Files to Create

- `src/pages/stats/ScrambleTab.tsx`
- `src/pages/stats/CubieTab.tsx`
- `src/pages/stats/ScrambleComplexityView.tsx`

## Files to Modify

- `src/pages/stats/StatsPage.tsx` (render `ScrambleTab` and `CubieTab`)

## Detailed Specification

### Scramble Tab (`ScrambleTab.tsx`)

- Accept `data`, `primaryWindow`, `compareWindow`, `now`.
- Summary row: `MetricCard`s for total attempts, valid accuracy, solution shown rate, median elapsed, `p90` elapsed.
- **Accuracy by Section** (`ChartCard`): grouped bar chart for `edges`, `corners`, `flips`, `twists`, `parity` accuracy.
- **Error Taxonomy** (`VirtualizedTable`): `errorTaxonomyCounts` from `summarizeScrambleAttempts` with counts and rates.
- **Method/Buffer Breakdown** (`ChartCard`): accuracy and median time per `(method, cornerBuffer, edgeBuffer)`.
- **Complexity-Adjusted** (`ScrambleComplexityView`): from `analyzeSolvesComplexityBatch` + `summarizeScrambleAdjustedSolves`. Shows `timePerTargetMs`, `medianByComplexityBucket` (light/standard/heavy), `dnfRateByComplexityBucket`. Toggle to view raw vs adjusted series.
- **Correlation vs Timer** (`MetricCard`): scramble accuracy vs timer DNF rate correlation summary.
- **Attempt Log** (`VirtualizedTable`): columns (date, scramble, method, buffers, sections valid/invalid, error types, elapsed, solution shown), CSV export.

### Cubie Tab (`CubieTab.tsx`)

- Accept `data`, `primaryWindow`, `compareWindow`, `now`.
- Summary row: `MetricCard`s for total attempts, overall accuracy, edge accuracy, corner accuracy, median latency.
- **Per-Letter Stats** (`VirtualizedTable`): 24 rows (A–X) with `attempts`, `accuracy`, `medianElapsedMs`, `p90ElapsedMs`.
- **Confusion Matrix** (`ChartCard`): 24×24 heatmap (`userAnswer` × `correctAnswer`) from `summarizeCubieAttempts`. Color = count, diagonal = correct. Hover shows exact count/rate.
- **Weak Letters** (`VirtualizedTable`): `recommendWeakCubieLetters` with columns (letter, attempts, accuracy, median latency).
- **Attempt Log** (`VirtualizedTable`): columns (date, mode, piece type, marked sticker, correct answer, user answer, correct, elapsed), CSV export.

### Scramble Complexity View (`ScrambleComplexityView.tsx`)

- Reusable component for complexity-adjusted analysis.
- Props: `complexityMap`, `solves`.
- Renders: bucket distribution pie, time-per-target by bucket, DNF rate by bucket, adjusted trend line.

## Acceptance Criteria & Verification

- Scramble tab complexity-adjusted series toggles correctly; memoization avoids re-analysis on filter change.
- Cubie confusion matrix renders 24×24 with correct diagonal; hover shows precise data.
- Both tabs respect global filters (range, compare, session, method, buffer).
- Run `npm run test -- src/pages/stats/ScrambleTab.test.tsx src/pages/stats/CubieTab.test.tsx`.