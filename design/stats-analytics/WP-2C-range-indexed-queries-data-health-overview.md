# WP-2C: Range-Indexed Queries, Data Health & Overview Engine

- **Stage / Dependencies:** Stage 2; depends on `WP-1A`, `WP-2A`, `WP-2B`.
- **Goal:** Replace full-table unconditional loads with compound-index range queries, compute data health diagnostics across all tables, and build the Overview analytics engine ("What changed", "Focus next", calendar heatmap, readiness, training mix, PBs/milestones).

## Files to Read First

- `src/db/database.ts`
- `src/lib/stats/overview.ts`
- `src/lib/stats/overview.test.ts`
- `src/lib/stats/time-range.ts`
- `src/lib/stats/global-filters.ts`

## Files to Create

- `src/lib/stats/queries.ts`
- `src/lib/stats/data-health.ts`
- `src/lib/stats/data-health.test.ts`

## Files to Modify

- `src/lib/stats/overview.ts`
- `src/lib/stats/overview.test.ts`

## Detailed Specification

1. Create `src/lib/stats/queries.ts`:
   - Export `fetchStatsDataForWindows(primaryWindow: TimeWindow | null, compareWindow: TimeWindow | null)`:
     - When `primaryWindow` is bounded and `compareWindow` is bounded, compute the minimal enclosing `[minStart, maxEnd]` (or two indexed queries) using `[trainerType+timestamp]` on `db.solves`, `[mode+timestamp]` or `timestamp` on `db.memoReviews`, and `timestamp` on `db.scrambleAttempts` / `db.cubieAttempts`.
     - Always load lightweight reference tables (`sessions`, `subsets`, `memoPairs`, `algorithms`, `goals`).
   - Export `useStatsData(filters: StatsFilterState)` wrapping `useLiveQuery`.

2. Create `src/lib/stats/data-health.ts`:
   - Export `analyzeDataHealth(data, now)`:
     - Timer: count of single-phase vs multi-phase solves, multi-phase solves missing valid splits, solves referencing missing `sessionId`.
     - Memo: count of pairs with `resetAt` edits, duplicate `word` strings across pairs, orphan `memoReviews` missing a `memoPairs` entry, pairs where `progress.correctCount + incorrectCount` diverges from post-reset `memoReviews` count.
     - Algorithms: attempts referencing deleted/missing `algorithmId`, count of `invalid` / `unverified` 3-Style algorithms, legacy attempts missing `outcome` (so pass/fail retention is partial).
     - Returns structured `DataHealthIssue[]` (`severity: "info" | "warning"`, `module`, `title`, `detail`, `count`).

3. Extend `src/lib/stats/overview.ts`:
   - Keep `buildTrainingActivity` backward-compatible, plus add:
     - `buildOverviewHeroMetrics(data, primaryWindow, compareWindow, now)`: valid solves, median time, DNF rate, memo share (multi-phase only), due reviews (memo + algorithm), practice minutes (timer + algorithm + captured memo latency; annotate if memo latency is partially uncaptured).
     - `buildCalendarHeatmap(data, months = 6, now)`: daily buckets (`dayKey`, `total`, `timer`, `memo`, `algorithm`, `scramble`, `cubie`, `minutes`, `level: 0..4`).
     - `buildWhatChangedInsights(data, primaryWindow, compareWindow, now)`: 2–3 ranked plain-language insight cards with metric name, delta (percentage points for rates, duration/percent for times), `n` in both periods, and low-`n` caveat when below `sample-size.ts` thresholds.
     - `buildFocusNextItems(data, now)`: prioritized actionable items (due memo pairs count, top recency-weighted weak pairs, stalled/due algorithms, uncovered targets) with deep-link routes.
     - `buildDueReadinessSummary(memoPairs, algorithms, now)`: due now, overdue (`> 24h`), next 7 days, next 14 days split by Memo vs Algorithms.
     - `buildMilestonesAndStreaks(timerSolves, memoReviews, algorithmAttempts, now)`: active days, current/longest training streak, single/ao5/ao12/ao50/ao100/mo3 PBs with dates.

## Acceptance Criteria & Verification

- Verify `analyzeDataHealth` catches orphan IDs, duplicate memo words, reset divergence, unverified algs, and missing splits.
- Verify `buildWhatChangedInsights` uses percentage points for DNF/retention deltas and respects minimum `n`.
- Run `npm run test -- src/lib/stats/data-health.test.ts src/lib/stats/overview.test.ts`.