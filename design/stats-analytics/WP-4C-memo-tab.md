# WP-4C: Memo Tab

- **Stage / Dependencies:** Stage 4; depends on `WP-2E`, `WP-3A`, `WP-3B`.
- **Goal:** Build the full Memo tab with true-vs-assisted retention cards, 24×24 ordered pair matrix, direction asymmetry, due forecast, weak-spot ranking, capture-dependent interval/latency/lapse analysis, and full review log.

## Files to Read First

- `src/lib/stats/memo-analytics.ts`
- `src/lib/cube/speffz.ts`
- `src/components/stats/MetricCard.tsx`, `ChartCard.tsx`, `VirtualizedTable.tsx`, `ChartTableToggle.tsx`
- `src/lib/stats/sample-size.ts`

## Files to Create

- `src/pages/stats/MemoTab.tsx`
- `src/pages/stats/MemoPairMatrix.tsx`
- `src/pages/stats/MemoDirectionAsymmetry.tsx`

## Files to Modify

- `src/pages/stats/StatsPage.tsx` (render `MemoTab` for memo tab)

## Detailed Specification

1. Create `src/pages/stats/MemoTab.tsx`:
   - Accept `data`, `primaryWindow`, `compareWindow`, `now`, `includePreReset` (toggle from filter bar).
   - Summary row: `MetricCard`s for typed accuracy, all-review accuracy, reveal rate, median latency, due now, overdue.
   - **True vs Assisted Retention** (`MetricCard` row): `typedOnlyAccuracy`, `allReviewAccuracy`, `revealCount`, `revealRate` (from `summarizeTrueVsAssistedRetention` for both directions side-by-side).
   - **24×24 Pair Matrix** (`MemoPairMatrix`): ordered A–X × A–X grid from `buildMemoPairMatrix`. Cells color-coded by `typedAccuracy` (green→red), show `dueNow` badge, `leechScore` tooltip. Same-letter diagonal marked `N/A`. Click cell → deep-link to pair drilldown (sets `pairId` filter).
   - **Direction Asymmetry** (`MemoDirectionAsymmetry`): table of pairs with `accuracyGapPoints` and `latencyGapMs` > threshold, sortable.
   - **Due Forecast** (`ChartCard`): `buildMemoDueForecast` bar chart (overdue buckets + 7/14/30 day forecast).
   - **Weak Spots** (`VirtualizedTable`): `rankWeakMemoPairs` with columns (pair, direction, attempts, typed accuracy, median latency, leech score, due status).
   - **Interval Retention** (`ChartCard`): `buildRetentionByInterval` buckets (New, <1d, 1–6d, 7–20d, 21d+ Mature) guarded by `MIN_RETENTION_BUCKET_N`.
   - **Latency & Efficiency** (`ChartCard`): `summarizeMemoLatencyAndEfficiency` quadrants scatter + `correctPerMinute`.
   - **Lapses & Adherence** (`MetricCard` row): lapse rate, late-review penalty, recovery rate.
   - **Sitting Fatigue** (`ChartCard`): `analyzeMemoSittingFatigue` accuracy/latency by order index.
   - **Review Log** (`VirtualizedTable`): `buildMemoReviewRows` with columns (date, pair, direction, elapsed, interval before, answer, word snapshot, correct), "Not captured" for nulls, CSV export.

2. Create `src/pages/stats/MemoPairMatrix.tsx`:
   - 24×24 grid using CSS Grid, hover tooltip with full cell data.
   - Color scale: typed accuracy 0%→100% (red→green), opacity by attempt count.

3. Create `src/pages/stats/MemoDirectionAsymmetry.tsx`:
   - Table with `pairId`, `p2wAccuracy`, `w2pAccuracy`, `accuracyGap`, `p2wLatency`, `w2pLatency`, `latencyGap`.

## Acceptance Criteria & Verification

- `resetAt` toggle (`includePreReset`) filters events correctly; default = since reset.
- `pair-to-word` and `word-to-pair` never pooled; matrix and all selectors respect direction.
- 24×24 matrix preserves `AB ≠ BA`; same-letter diagonal marked distinct.
- "Not captured" shown for null `elapsedMs`, `intervalBefore`, `answer`, `wordSnapshot`.
- Run `npm run test -- src/pages/stats/MemoTab.test.tsx`.