# WP-4D: Algorithms Tab

- **Stage / Dependencies:** Stage 4; depends on `WP-2F`, `WP-3A`, `WP-3B`.
- **Goal:** Build the full Algorithms tab with coverage matrix, performance table (unassisted vs hinted), drill recommendations, verified-only toggle, move-count/time-per-move analysis, stagnation detection, and retention by interval.

## Files to Read First

- `src/lib/stats/algorithm-analytics.ts`
- `src/lib/algorithms/algorithm-verification-state.ts`
- `src/components/stats/MetricCard.tsx`, `ChartCard.tsx`, `VirtualizedTable.tsx`, `ChartTableToggle.tsx`
- `src/lib/stats/sample-size.ts`

## Files to Create

- `src/pages/stats/AlgorithmsTab.tsx`
- `src/pages/stats/AlgorithmCoverageMatrix.tsx`
- `src/pages/stats/AlgorithmDrillRecommendations.tsx`

## Files to Modify

- `src/pages/stats/StatsPage.tsx` (render `AlgorithmsTab` for algorithms tab)

## Detailed Specification

1. Create `src/pages/stats/AlgorithmsTab.tsx`:
   - Accept `data`, `primaryWindow`, `compareWindow`, `now`, `verifiedOnly` (toggle from filter bar).
   - Summary row: `MetricCard`s for total algorithms, learned, mastered, verified valid, unverified, invalid, uncovered targets.
   - **Coverage Matrix** (`AlgorithmCoverageMatrix`): from `buildAlgorithmCoverageMatrix`, grouped by `(method, pieceType, buffer)`. Shows expected targets, present, learned, mastered, verified valid/invalid/unverified, list of `uncoveredTargets` (clickable → deep-link to Algorithm Reference).
   - **Performance Table** (`VirtualizedTable`): `buildAlgorithmPerformanceRowsV2` columns (algorithm, method, piece, buffer, target, status, verified, attempts, unassisted median, hinted median, p90, CV, move count, time/move, attempts since PB, trend slope, stalled, weak spot score, captured pass rate). Sortable, filterable, CSV export.
   - **Verified Only Toggle**: filters performance table to `verifiedOnly: true` (excludes invalid/unverified 3-Style).
   - **Drill Recommendations** (`AlgorithmDrillRecommendations`): from `buildAlgorithmDrillRecommendations`, prioritized cards with deep-link to Algorithm Trainer.
   - **Distribution** (`ChartCard`): `buildAlgorithmDistribution` histogram (time bins).
   - **Method/Buffer Compare** (`ChartCard`): `compareAlgorithmMethodsAndBuffers` grouped bars.
   - **Retention by Interval** (`ChartCard`): `buildAlgorithmRetentionByInterval` buckets (New, <1d, 1–6d, 7–20d, 21d+ Mature) guarded by `MIN_RETENTION_BUCKET_N`.

2. Create `src/pages/stats/AlgorithmCoverageMatrix.tsx`:
   - Expandable sections per `(method, pieceType, buffer)`.
   - Lists `uncoveredTargets` with "Add algorithm" button (opens Algorithm Reference with pre-filled target).

3. Create `src/pages/stats/AlgorithmDrillRecommendations.tsx`:
   - Cards with algorithm, reason (`due`, `stalled`, `weak`, `unverified-valid`), priority badge, "Train now" button.

## Acceptance Criteria & Verification

- Legacy rows without `outcome` show `capturedPassRate = null`, never `100%` or `0%`.
- `verifiedOnly` toggle correctly filters 3-Style invalid/unverified; OP/M2 unaffected.
- `stalled` detection (`attempts >= 8 && attemptsSincePb >= 5 && slope >= 0`) highlighted in table.
- `timePerMoveMs` = `unassistedMedianMs / moveCount` calculated correctly.
- Run `npm run test -- src/pages/stats/AlgorithmsTab.test.tsx`.