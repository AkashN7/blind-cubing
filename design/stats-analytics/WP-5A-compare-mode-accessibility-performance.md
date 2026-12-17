# WP-5A: Compare Mode, Accessibility & Performance Pass

- **Stage / Dependencies:** Stage 5; depends on `WP-4A..4D`.
- **Goal:** Implement Compare Mode (dual-window diff views across all tabs), full keyboard accessibility audit, and performance optimizations (virtualization tuning, memoization, bundle analysis).

## Files to Read First

- `src/lib/stats/global-filters.ts` (compare window fields)
- `src/lib/stats/queries.ts` (dual-window fetch)
- `src/pages/stats/StatsPage.tsx`
- `src/components/stats/*` (all primitives)

## Files to Create

- `src/pages/stats/CompareModeProvider.tsx`
- `src/components/stats/CompareToggle.tsx`
- `src/components/stats/CompareDelta.tsx` (reusable delta display)

## Files to Modify

- `src/pages/stats/StatsPage.tsx`
- `src/pages/stats/OverviewTab.tsx`
- `src/pages/stats/SolvesTab.tsx`
- `src/pages/stats/MemoTab.tsx`
- `src/pages/stats/AlgorithmsTab.tsx`
- `src/components/stats/MetricCard.tsx`, `ChartCard.tsx`, `VirtualizedTable.tsx`

## Detailed Specification

1. **Compare Mode**:
   - Add `CompareToggle` to `StatsHeader` (enabled when `compareEnabled` in filter state).
   - When active, `useStatsData` fetches both primary and compare windows via `fetchStatsDataForWindows`.
   - All tabs receive `primaryData` and `compareData` (or `primaryWindow`/`compareWindow` + both data sets).
   - `MetricCard` shows delta (already supported via `delta` prop).
   - `ChartCard` overlays compare series (dashed line, lighter color) with legend "Current" / "Previous".
   - `VirtualizedTable` adds "Δ" column showing primary vs compare for sortable metrics.
   - Compare window defaults to "Previous period" (same length, immediately preceding); user can customize via filter bar.

2. **Accessibility**:
   - All interactive elements: keyboard focusable, visible focus rings, ARIA labels.
   - Tables: `role="grid"`, column headers `aria-sort`, row navigation via arrows.
   - Charts: SVG `role="img"`, `aria-label` with summary, data available as downloadable CSV.
   - Color contrast: verify all metric cards, badges, heatmaps meet WCAG AA.
   - Screen reader: "What changed" insights announced as live region; filter chips `aria-label` includes removable hint.
   - Run `npm run test:a11y` (axe-core) on each tab.

3. **Performance**:
   - Virtualized tables: tune `rowHeight`, `overscan` for 60fps scroll at 10k rows.
   - Memoize derived data in `useStatsData` with `useMemo` keyed by window boundaries.
   - Lazy-load Recharts and heavy analytics modules with `React.lazy` + `Suspense`.
   - Bundle analysis: `npm run build -- --mode analyze` → verify stats chunk < 200KB gzipped.
   - `useLiveQuery` subscriptions: ensure no duplicate subscriptions across tabs.

## Acceptance Criteria & Verification

- Compare mode toggles cleanly; all tabs show deltas/overlays without data re-fetch.
- Axe-core reports 0 violations on all 4 tabs.
- Lighthouse performance score > 90 on `/stats` with 5k solves, 2k memo reviews, 1k alg attempts.
- Run `npm run test -- src/pages/stats/*.test.tsx` and `npm run test:a11y`.