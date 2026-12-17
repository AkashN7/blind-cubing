# WP-2B: Global Filter Model, Custom Time Ranges, Compare Windows & Saved Views

- **Stage / Dependencies:** Stage 2; depends on `WP-1A` types. Can run in parallel with WP-2A.
- **Goal:** Support custom date ranges, compare-period windows, global cross-tab filter state, URL search-param serialization, and saved views persistence.

## Files to Read First

- `src/lib/stats/time-range.ts`
- `src/lib/stats/time-range.test.ts`
- `src/lib/stats/stats-filters.ts`
- `src/lib/stats/stats-filters.test.ts`

## Files to Create

- `src/lib/stats/global-filters.ts`
- `src/lib/stats/global-filters.test.ts`

## Files to Modify

- `src/lib/stats/time-range.ts`
- `src/lib/stats/time-range.test.ts`
- `src/lib/stats/stats-filters.ts`
- `src/lib/stats/stats-filters.test.ts`

## Detailed Specification

1. Extend `src/lib/stats/time-range.ts`:
   - Extend `StatsRange = "all" | "7d" | "30d" | "90d" | "365d" | "week" | "ytd" | "custom"`.
   - Add `resolveTimeWindow(range: StatsRange, now?: number, custom?: { start?: number; end?: number }): TimeWindow | null`.
   - Add `resolveCompareWindow(primary: TimeWindow | null, mode: "previous" | "custom", customCompare?: { start?: number; end?: number }, now?: number): TimeWindow | null`.
   - Update `filterByRange`, `buildTimeBuckets` to accept `TimeWindow | StatsRange` cleanly without breaking existing callers.

2. Create `src/lib/stats/global-filters.ts`:
   - Define `StatsTab = "overview" | "solves" | "memo" | "algorithms" | "scramble" | "cubie"`.
   - Define `StatsFilterState`:
     - `tab: StatsTab`
     - `subTab?: string`
     - `range: StatsRange`
     - `customStart?: number`
     - `customEnd?: number`
     - `compareEnabled: boolean`
     - `compareMode: "previous" | "custom"`
     - `compareStart?: number`
     - `compareEnd?: number`
     - `compareSessionId?: string`
     - `sessionId?: string`
     - `method?: BldMethod`
     - `pieceType?: PieceType`
     - `memoMode?: MemoTrainingMode`
     - `subsetId?: string`
     - `outcome?: "all" | "valid" | "dnf" | "plus2" | "correct" | "incorrect" | "revealed" | "unassisted" | "hinted" | "fail"`
     - `dayKey?: string` (`YYYY-MM-DD` from clickable calendar heatmap)
     - `weekday?: number` (`0..6` from clickable weekday bar)
     - `hour?: number` (`0..23` from clickable hour bar)
     - `pairId?: string` (clickable 24×24 cell)
     - `verifiedOnly: boolean`
     - `includePreReset: boolean`
   - Implement `parseStatsSearchParams(searchParams: URLSearchParams): StatsFilterState` and `serializeStatsSearchParams(state: StatsFilterState): URLSearchParams` (omitting defaults for clean URLs).
   - Implement Saved Views persistence under localStorage key `"blind-cubing-stats-views"` with `STARTER_SAVED_VIEWS` (`"Last 30 days"`, `"Memo weak spots"`, `"Stalled algorithms"`, `"This week"`), `loadSavedViews()`, `saveView(name, state)`, `deleteSavedView(id)`.

3. Update `src/lib/stats/stats-filters.ts`: add `applyGlobalSolveFilters`, `applyGlobalMemoReviewFilters`, `applyGlobalAlgorithmFilters`, and `applyGlobalScrambleFilters` that apply `dayKey`, `weekday`, `hour`, `sessionId`, `method`, `pieceType`, `memoMode`, `subsetId`, `outcome`, `pairId`, `verifiedOnly` consistently while keeping all existing table filter helpers intact.

## Acceptance Criteria & Verification

- Verify URL serialization round-trips every field and omits default values.
- Verify `"week"`, `"ytd"`, `"custom"`, and compare window math at fixed `now` timestamps (including timezone-safe day boundaries).
- Run `npm run test -- src/lib/stats/time-range.test.ts src/lib/stats/global-filters.test.ts src/lib/stats/stats-filters.test.ts`.