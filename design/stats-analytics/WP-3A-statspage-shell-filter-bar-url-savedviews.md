# WP-3A: StatsPage Shell, Header, Filter Bar, URL Sync, Saved Views Menu

- **Stage / Dependencies:** Stage 3; depends on `WP-2A`, `WP-2B`, `WP-2C`.
- **Goal:** Build the main `StatsPage` shell with header, tab navigation, global filter bar, URL search-param sync, saved views dropdown, and the overview placeholder content. Establish the layout that all tabs render into.

## Files to Read First

- `src/pages/stats/StatsPage.tsx`
- `src/lib/stats/global-filters.ts`
- `src/lib/stats/queries.ts`
- `src/lib/stats/overview.ts`
- `src/components/ui/select.tsx`, `tabs.tsx`, `dialog.tsx`, `dropdown-menu.tsx`, `button.tsx`

## Files to Create

- `src/pages/stats/StatsFiltersBar.tsx`
- `src/pages/stats/SavedViewsMenu.tsx`
- `src/pages/stats/StatsHeader.tsx`

## Files to Modify

- `src/pages/stats/StatsPage.tsx`
- `src/pages/stats/StatsPage.test.tsx`

## Detailed Specification

1. Create `src/pages/stats/StatsHeader.tsx`:
   - Page title "Statistics", subtitle.
   - Tab navigation: `Overview`, `Solves`, `Memo`, `Algorithms`, `Scramble`, `Cubie` (matching `StatsTab`).
   - Integrate `StatsFiltersBar` (right-aligned on desktop, collapsible on mobile).
   - Integrate `SavedViewsMenu` (dropdown button next to filters).

2. Create `src/pages/stats/StatsFiltersBar.tsx`:
   - Renders active filter chips from `StatsFilterState` (using `serializeStatsSearchParams` / `parseStatsSearchParams`).
   - Each chip shows `key: value` with `×` to remove.
   - Clicking a chip value opens a small popover/dropdown to change it (e.g., change method, change range).
   - "Clear all" button when any filters active.
   - Uses `global-filters.ts` for parsing/serializing; never reads/writes URL directly.

3. Create `src/pages/stats/SavedViewsMenu.tsx`:
   - Dropdown with saved view names from `loadSavedViews()`.
   - "Save current view…" opens dialog to name and save current `StatsFilterState`.
   - "Manage views…" opens a dialog to rename/delete saved views.
   - Selecting a view calls `router.replace` with serialized params.

4. Update `src/pages/stats/StatsPage.tsx`:
   - Use `useSearchParams` + `useNavigate` for URL sync.
   - On mount: `parseStatsSearchParams(searchParams)` → `filters`.
   - On filter change: `serializeStatsSearchParams(newFilters)` → `navigate({ search: params.toString() }, { replace: false })`.
   - Subscribe to `useStatsData(filters)` (from `queries.ts`).
   - Render `StatsHeader` + `Tabs` + active tab content (placeholder for now).
   - Overview tab renders hero metrics from `buildOverviewHeroMetrics`, calendar heatmap from `buildCalendarHeatmap`, "What changed" insights, "Focus next" items, due readiness, milestones.

## Acceptance Criteria & Verification

- URL updates on every filter change; browser back/forward restores exact filter state.
- Saved views persist across reloads; "Save current view" captures all filter state including compare window.
- Overview tab renders hero metrics, 6-month heatmap, 2–3 insights, focus-next items, due readiness, milestones.
- Run `npm run test -- src/pages/stats/StatsPage.test.tsx`.