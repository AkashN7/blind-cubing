# WP-4A: Overview Tab + Goals UI

- **Stage / Dependencies:** Stage 4; depends on `WP-2C`, `WP-3A`, `WP-3B`, `WP-1E` (goals CRUD).
- **Goal:** Build the full Overview tab with hero metrics, calendar heatmap, "What changed" insights, "Focus next" actionable items, due readiness summary, and milestones/streaks. Add Goals management UI (list, create, edit, archive, progress bars).

## Files to Read First

- `src/lib/stats/overview.ts`
- `src/lib/stats/goals.ts`
- `src/components/stats/MetricCard.tsx`, `ChartCard.tsx`, `VirtualizedTable.tsx`, `EmptyState.tsx`
- `src/components/ui/dialog.tsx`, `input.tsx`, `select.tsx`, `button.tsx`

## Files to Create

- `src/pages/stats/OverviewTab.tsx`
- `src/pages/stats/GoalsManager.tsx`
- `src/pages/stats/GoalDialog.tsx`

## Files to Modify

- `src/pages/stats/StatsPage.tsx` (render `OverviewTab` for overview tab)

## Detailed Specification

1. Create `src/pages/stats/OverviewTab.tsx`:
   - Accept `data` (from `useStatsData`), `primaryWindow`, `compareWindow`, `now`.
   - Hero row: 4–5 `MetricCard`s (valid solves, median time, DNF rate, memo share, due reviews).
   - Calendar heatmap: 6-month grid using `buildCalendarHeatmap` data, color-coded 0–4 levels, clickable days set `dayKey` filter.
   - "What changed" section: 2–3 insight cards from `buildWhatChangedInsights` (metric name, delta with pp/% formatting, `n` in both periods, caveat badge if low `n`).
   - "Focus next" section: list from `buildFocusNextItems` with deep-link buttons (`/memo/train?subset=...`, `/algorithms/train?alg=...`).
   - Due readiness: `MetricCard` grid for memo/algorithm due now, overdue, 7d, 14d.
   - Milestones & streaks: `MetricCard` row for active days, current streak, longest streak, single/ao5/ao12/ao50/ao100/mo3 PBs with dates.

2. Create `src/pages/stats/GoalsManager.tsx`:
   - Fetches `db.goals.toArray()` via `useLiveQuery`.
   - Renders each goal as a card: title, metric badge, target value, progress bar (from `evaluateGoalProgress`), status badge (`achieved`, `on_track`, `stalled`, `regressing`), `Edit` / `Archive` / `Delete` actions.
   - "Create goal" button opens `GoalDialog`.

3. Create `src/pages/stats/GoalDialog.tsx`:
   - Form: `title` (input), `metric` (select from `GoalMetric`), `targetValue` (number input, step based on metric), `targetDate` (optional date input).
   - On submit: calls `createGoal` or `updateGoal`.
   - For editing: pre-fills form, shows "Archive" button.

## Acceptance Criteria & Verification

- Overview tab renders all sections with real data; heatmap clickable; insights use percentage-point deltas.
- Goals CRUD works; progress bars reflect `evaluateGoalProgress`; projections show ranges.
- Run `npm run test -- src/pages/stats/OverviewTab.test.tsx src/pages/stats/GoalsManager.test.tsx`.