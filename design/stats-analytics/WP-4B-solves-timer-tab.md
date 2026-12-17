# WP-4B: Solves / Timer Tab

- **Stage / Dependencies:** Stage 4; depends on `WP-2D`, `WP-3A`, `WP-3B`.
- **Goal:** Build the full Solves tab with time trend chart, rolling averages chart, memo/exec decomposition, risk/summary cards, sitting analysis, time-of-day/weekday heatmaps, and PB milestone table.

## Files to Read First

- `src/lib/stats/timer-analytics.ts`
- `src/components/stats/MetricCard.tsx`, `ChartCard.tsx`, `VirtualizedTable.tsx`, `ChartTableToggle.tsx`
- `src/lib/stats/sample-size.ts`

## Files to Create

- `src/pages/stats/SolvesTab.tsx`
- `src/pages/stats/SolvesCharts.tsx`
- `src/pages/stats/SolvesSittingAnalysis.tsx`

## Files to Modify

- `src/pages/stats/StatsPage.tsx` (render `SolvesTab` for solves tab)

## Detailed Specification

1. Create `src/pages/stats/SolvesTab.tsx`:
   - Accept `data`, `primaryWindow`, `compareWindow`, `now`.
   - Summary row: `MetricCard`s for valid solves, median, DNF rate, `p90`, `mo3`, `ao5`, `ao12`, `ao50`, `ao100`, best rolling `ao5`/`ao12`.
   - **Time Trend** (`ChartCard`): line chart of `buildTimerAttemptSeries` (date → `medianMs`, `ao5Ms`, `ao12Ms`, `ao50Ms`, `ao100Ms`) with PB markers (`isSinglePb`, `isAo5Pb`, `isAo12Pb`).
   - **Rolling Averages** (`ChartCard`): `mo3Ms`, `ao5Ms`, `ao12Ms`, `ao50Ms`, `ao100Ms` over time.
   - **Risk Summary** (`MetricCard` grid): `p10`–`p99`, IQR, CV, blow-up rate, tail loss, DNF streaks, clean-round probability (guarded by `MIN_PERCENTILES_N`/`MIN_P99_N`).
   - **Memo/Exec Decomposition** (`ChartCard`): only for multi-phase. Scatter + marginal histograms for memo vs exec, correlation `r`, memo-share trend.
   - **Sitting Analysis** (`SolvesSittingAnalysis`): warm-up curve, fatigue slope, optimal sitting length, time since last sitting.
   - **Time-of-Day / Weekday** (`ChartCard`): heatmaps from `analyzeTimerTimeOfDay` (hour × weekday grid with median/DNF rate).
   - **Milestones** (`VirtualizedTable`): PB history from `buildTimerMilestones` (single, `mo3`, `ao5`, `ao12`, `ao50`, `ao100`, sub-X milestones).
   - **Solve Log** (`VirtualizedTable`): `buildTimerSolveRows` with columns (time, memo, exec, penalty, session, date), CSV export.

2. Create `src/pages/stats/SolvesCharts.tsx`: shared Recharts components (line, area, scatter, heatmap) with consistent theming, tooltips, and responsive containers.

3. Create `src/pages/stats/SolvesSittingAnalysis.tsx`: renders sitting dynamics from `analyzeSittingDynamics`.

## Acceptance Criteria & Verification

- Single-phase and multi-phase never pooled; multi-phase section hidden when no multi-phase data.
- `p99` shows "Insufficient data (n=12, min=100)" when `n < 100`.
- PB markers visible on trend chart and never lost to downsampling.
- CSV export includes all visible columns in current sort order.
- Run `npm run test -- src/pages/stats/SolvesTab.test.tsx`.