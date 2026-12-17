# WP-3B: Shared Primitives, Chart/Table Toggle, Virtualized Table, CSV Export

- **Stage / Dependencies:** Stage 3; depends on `WP-3A`.
- **Goal:** Extract reusable UI primitives used by all tabs: metric cards, chart cards, virtualized data tables with column visibility, chart/table toggle, and CSV export button. Move away from ad-hoc table/chart code in each tab.

## Files to Read First

- `src/components/ui/card.tsx`, `badge.tsx`, `tooltip.tsx`
- `src/components/data-table/DataTable.tsx` (existing TanStack Table wrapper)
- `src/lib/stats/format.ts` (formatting helpers)

## Files to Create

- `src/components/stats/MetricCard.tsx`
- `src/components/stats/ChartCard.tsx`
- `src/components/stats/VirtualizedTable.tsx`
- `src/components/stats/ChartTableToggle.tsx`
- `src/components/stats/CSVExportButton.tsx`
- `src/components/stats/EmptyState.tsx`

## Files to Modify

- `src/components/data-table/DataTable.tsx` (enhance with virtualization, column visibility, CSV)
- `src/pages/stats/StatsPage.tsx` (import and use primitives)

## Detailed Specification

1. Create `src/components/stats/MetricCard.tsx`:
   - Props: `label`, `value`, `delta?: { value: number; label: string; lowerIsBetter?: boolean }`, `trend?: "up" | "down" | "neutral"`, `insufficient?: boolean`.
   - Shows value large, label small, delta as `+6.0 pp` or `-3.2%` with color coding.
   - `insufficient` renders a tooltip "Sample size too small (n=3, min=20)" and shows `value` as `—`.

2. Create `src/components/stats/ChartCard.tsx`:
   - Props: `title`, `chart: ReactNode`, `table: ReactNode`, `defaultView?: "chart" | "table"`, `exportFilename?: string`.
   - Renders `ChartTableToggle` in header.
   - Switches between chart (Recharts `ResponsiveContainer`) and `VirtualizedTable`.

3. Create `src/components/stats/VirtualizedTable.tsx`:
   - Wrapper around `@tanstack/react-table` + `@tanstack/react-virtual`.
   - Props: `columns: ColumnDef[]`, `data: T[]`, `rowHeight = 40`, `overscan = 5`, `enableColumnVisibility = true`, `enableSorting = true`, `exportFilename?: string`.
   - Integrates `CSVExportButton` in toolbar when `exportFilename` provided.
   - Keyboard navigation (arrow keys, home/end) for accessibility.

4. Create `src/components/stats/ChartTableToggle.tsx`:
   - Two icon buttons: `BarChart` / `Table` with active state.
   - ARIA labels "View as chart", "View as table".

5. Create `src/components/stats/CSVExportButton.tsx`:
   - Props: `filename`, `getRows: () => T[]`, `columns: ColumnDef<T>[]`.
   - Uses PapaParse `unparse` with `header: true`.
   - Triggers download via `URL.createObjectURL`.

6. Create `src/components/stats/EmptyState.tsx`:
   - Props: `icon`, `title`, `description`, `action?: ReactNode`.
   - Centered, muted, with optional primary action button.

7. Enhance `src/components/data-table/DataTable.tsx`:
   - Add `useVirtualizer` integration (opt-in via `virtualized` prop).
   - Add column visibility menu (checkbox list in toolbar).
   - Add CSV export to toolbar (reuses `CSVExportButton`).

## Acceptance Criteria & Verification

- All tab components in WP-4 can import and use these primitives without duplication.
- Virtualized table handles 10,000+ rows smoothly (test with `performance.now()`).
- CSV export matches visible columns and sort order.
- Run `npm run test -- src/components/stats/*.test.tsx` (create basic render tests).