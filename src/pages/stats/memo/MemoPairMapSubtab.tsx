import { Fragment, useId, useMemo, useState } from "react";
import { Brain } from "lucide-react";
import type { MemoPairMatrixCell } from "@/lib/stats/memo-analytics";
import { buildMemoPairMatrix } from "@/lib/stats/memo-analytics";
import { SPEFFZ_LETTERS } from "@/lib/cube/speffz";
import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/timer/solve-stats";
import {
  ChartCard,
  ChartTableToggle,
  EmptyStateWithTrainerLink,
} from "../StatsUi";
import {
  formatMemoLatency,
  formatMemoPercent,
  type MemoSubtabProps,
} from "./memo-shared";

const PAIR_MAP_METRICS = [
  { value: "accuracy", label: "Accuracy" },
  { value: "volume", label: "Volume" },
  { value: "due", label: "Due now" },
  { value: "latency", label: "Median latency" },
] as const;

type PairMapMetric = (typeof PAIR_MAP_METRICS)[number]["value"];

function cellAriaLabel(cell: MemoPairMatrixCell): string {
  if (cell.sameLetter) {
    return `${cell.pairId} N/A same-letter pair`;
  }
  return [
    `${cell.pairId} memo pair`,
    `n=${cell.attempts}`,
    `typed accuracy ${formatMemoPercent(cell.typedAccuracy)}`,
    `all-review accuracy ${formatMemoPercent(cell.allAccuracy)}`,
    cell.dueNow ? "due now" : "not due",
    `median latency ${formatMemoLatency(cell.medianElapsedMs)}`,
    `leech score ${cell.leechScore.toFixed(2)}`,
  ].join(", ");
}

function cellStyle(
  cell: MemoPairMatrixCell,
  metric: PairMapMetric,
  maxAttempts: number,
  maxLatency: number,
): React.CSSProperties {
  if (!cell.exists && cell.attempts === 0) {
    return { backgroundColor: "var(--muted)", opacity: 0.18 };
  }

  switch (metric) {
    case "accuracy": {
      if (cell.typedAccuracy === null) {
        return { backgroundColor: "var(--muted-foreground)", opacity: 0.35 };
      }
      const hue = Math.round(cell.typedAccuracy * 140);
      return {
        backgroundColor: `hsl(${hue} 68% 44%)`,
        opacity: 0.3 + 0.7 * Math.min(1, cell.attempts / 8),
      };
    }
    case "volume":
      return {
        backgroundColor: "var(--chart-2)",
        opacity:
          cell.attempts === 0
            ? 0.08
            : 0.16 + 0.84 * Math.min(1, cell.attempts / maxAttempts),
      };
    case "due":
      return cell.dueNow
        ? { backgroundColor: "var(--chart-3)", opacity: 0.9 }
        : { backgroundColor: "var(--muted)", opacity: cell.attempts > 0 ? 0.5 : 0.18 };
    case "latency":
      if (cell.medianElapsedMs === null) {
        return { backgroundColor: "var(--muted)", opacity: 0.3 };
      }
      return {
        backgroundColor: "var(--chart-4)",
        opacity:
          0.25 + 0.75 * Math.min(1, cell.medianElapsedMs / maxLatency),
      };
  }
}

function cellDisplay(cell: MemoPairMatrixCell, metric: PairMapMetric): string {
  if (cell.sameLetter) return "N/A";
  switch (metric) {
    case "accuracy":
      return cell.attempts === 0
        ? "—"
        : cell.typedAccuracy === null
          ? "--"
          : formatMemoPercent(cell.typedAccuracy);
    case "volume":
      return cell.attempts === 0 ? "—" : String(cell.attempts);
    case "due":
      return cell.dueNow ? "Due" : "—";
    case "latency":
      return cell.medianElapsedMs === null
        ? "Not captured"
        : formatDuration(cell.medianElapsedMs);
  }
}

function marginalAriaLabel(
  position: "first" | "second",
  letter: string,
  attempts: number,
  typedAccuracy: number | null,
  dueNow: number,
): string {
  return `${position === "first" ? "First" : "Second"} letter ${letter}: n=${attempts}, typed accuracy ${formatMemoPercent(typedAccuracy)}, ${dueNow} due now`;
}

export function MemoPairMapSubtab({
  data,
  direction,
  now,
  includePreReset,
  activeFilters,
  rangeDirectionEvents,
  onSelectPair,
}: MemoSubtabProps) {
  const [metric, setMetric] = useState<PairMapMetric>("accuracy");
  const [view, setView] = useState<"chart" | "table">("chart");
  const [tooltipCell, setTooltipCell] = useState<MemoPairMatrixCell | null>(
    null,
  );
  const tooltipId = useId();

  const matrix = useMemo(
    () =>
      buildMemoPairMatrix(
        data.memoPairs,
        rangeDirectionEvents,
        direction,
        now,
        includePreReset,
      ),
    [data.memoPairs, direction, includePreReset, now, rangeDirectionEvents],
  );

  const allCells = useMemo(() => matrix.cells.flat(), [matrix.cells]);
  const totalAttempts = useMemo(
    () => allCells.reduce((sum, cell) => sum + cell.attempts, 0),
    [allCells],
  );
  const maxAttempts = useMemo(
    () => Math.max(1, ...allCells.map((cell) => cell.attempts)),
    [allCells],
  );
  const maxLatency = useMemo(
    () => Math.max(1, ...allCells.map((cell) => cell.medianElapsedMs ?? 0)),
    [allCells],
  );
  const selectedPairId = activeFilters.pairId;

  if (data.memoPairs.length === 0) {
    return (
      <ChartCard
        title="Memo pair map"
        description="Create memo pairs to populate the ordered 24×24 matrix."
      >
        <EmptyStateWithTrainerLink
          message="The pair map will appear after you add memo pairs."
          icon={Brain}
          to="/memo"
          actionLabel="Open memo manager"
        />
      </ChartCard>
    );
  }

  return (
    <ChartCard
      title="Memo pair map"
      description="Ordered 24×24 matrix: rows are the first letter and columns the second letter. AB and BA stay separate."
      sampleCount={totalAttempts}
      action={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <div
            role="group"
            aria-label="Pair map metric"
            className="inline-flex h-7 flex-wrap items-center rounded-md border bg-muted/50 p-0.5 text-xs"
          >
            {PAIR_MAP_METRICS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={metric === option.value}
                onClick={() => setMetric(option.value)}
                className={cn(
                  "inline-flex h-6 items-center rounded px-2 font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                  metric === option.value
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
          <ChartTableToggle value={view} onChange={setView} />
        </div>
      }
    >
      <div className="space-y-3">
        {view === "table" ? (
          <div className="max-h-[36rem] overflow-auto rounded-lg border">
            <table className="border-collapse text-center text-[10px]">
              <caption className="sr-only">
                Ordered memo pair matrix, rows are first letters and columns are
                second letters
              </caption>
              <thead className="sticky top-0 z-10 bg-muted/95">
                <tr>
                  <th scope="col" className="border-b px-1 py-1 text-left">
                    First \ Second
                  </th>
                  {SPEFFZ_LETTERS.map((letter) => (
                    <th
                      key={letter}
                      scope="col"
                      className="border-b px-1 py-1 font-medium"
                    >
                      {letter}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrix.cells.map((row) => (
                  <tr key={row[0].first}>
                    <th
                      scope="row"
                      className="border-b px-1 py-1 text-left font-medium"
                    >
                      {row[0].first}
                    </th>
                    {row.map((cell) => (
                      <td key={cell.pairId} className="border-b p-0">
                        <button
                          type="button"
                          data-pair-id={cell.pairId}
                          aria-label={cellAriaLabel(cell)}
                          aria-pressed={selectedPairId === cell.pairId}
                          disabled={cell.sameLetter}
                          onClick={() => onSelectPair(cell.pairId)}
                          className={cn(
                            "flex min-h-6 min-w-10 items-center justify-center px-1 py-0.5 tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                            cell.sameLetter
                              ? "cursor-not-allowed text-muted-foreground/50"
                              : "hover:bg-muted focus-visible:bg-muted",
                            selectedPairId === cell.pairId &&
                              "bg-primary/15 font-semibold text-foreground",
                          )}
                        >
                          {cellDisplay(cell, metric)}
                        </button>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto pb-1">
            <div
              className="grid min-w-[44rem] gap-0.5"
              style={{
                gridTemplateColumns:
                  "1.5rem repeat(24, minmax(1.25rem, 1fr))",
              }}
            >
              <div aria-hidden="true" />
              {SPEFFZ_LETTERS.map((letter) => (
                <div
                  key={`column-${letter}`}
                  className="pb-0.5 text-center text-[10px] font-medium text-muted-foreground"
                >
                  {letter}
                </div>
              ))}
              {matrix.cells.map((row) => (
                <Fragment key={row[0].first}>
                  <div className="flex items-center justify-end pr-1 text-[10px] font-medium text-muted-foreground">
                    {row[0].first}
                  </div>
                  {row.map((cell) => (
                    <button
                      key={cell.pairId}
                      type="button"
                      data-pair-id={cell.pairId}
                      aria-label={cellAriaLabel(cell)}
                      aria-pressed={selectedPairId === cell.pairId}
                      aria-describedby={
                        tooltipCell?.pairId === cell.pairId
                          ? tooltipId
                          : undefined
                      }
                      disabled={cell.sameLetter}
                      onClick={() => onSelectPair(cell.pairId)}
                      onMouseEnter={() => setTooltipCell(cell)}
                      onMouseLeave={() => setTooltipCell(null)}
                      onFocus={() => setTooltipCell(cell)}
                      onBlur={() => setTooltipCell(null)}
                      style={cellStyle(cell, metric, maxAttempts, maxLatency)}
                      className={cn(
                        "relative flex aspect-square items-center justify-center rounded-[2px] border text-[7px] font-medium leading-none outline-none transition-shadow focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring",
                        cell.sameLetter
                          ? "cursor-not-allowed border-dashed border-border/70 text-muted-foreground/70"
                          : "border-border/50 text-white/80 hover:z-10 hover:ring-2 hover:ring-ring",
                        selectedPairId === cell.pairId &&
                          "z-10 ring-2 ring-primary ring-offset-1 ring-offset-background",
                      )}
                    >
                      {cell.sameLetter ? "N/A" : cell.dueNow ? "!" : ""}
                      {cell.dueNow && !cell.sameLetter && (
                        <span
                          aria-hidden="true"
                          className="absolute right-0.5 top-0.5 size-1 rounded-full bg-amber-400 shadow-[0_0_0_1px_rgba(0,0,0,0.35)]"
                        />
                      )}
                    </button>
                  ))}
                </Fragment>
              ))}
            </div>
          </div>
        )}

        {tooltipCell && (
          <div
            id={tooltipId}
            role="tooltip"
            className="rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-semibold">
                {tooltipCell.pairId}
              </span>
              <span className="rounded-full border px-1.5 py-0 text-[10px] tabular-nums">
                n={tooltipCell.attempts}
              </span>
              {tooltipCell.dueNow && (
                <span className="rounded-full border border-amber-600/30 bg-amber-500/10 px-1.5 py-0 text-[10px] text-amber-700 dark:text-amber-300">
                  Due now
                </span>
              )}
              {!tooltipCell.exists && (
                <span className="text-[10px] text-muted-foreground">
                  No memo pair record
                </span>
              )}
            </div>
            <div className="mt-1 grid gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground sm:grid-cols-2">
              <span>Typed accuracy: {formatMemoPercent(tooltipCell.typedAccuracy)}</span>
              <span>All-review accuracy: {formatMemoPercent(tooltipCell.allAccuracy)}</span>
              <span>Median latency: {formatMemoLatency(tooltipCell.medianElapsedMs)}</span>
              <span>Leech score: {tooltipCell.leechScore.toFixed(2)}</span>
            </div>
          </div>
        )}

        <div className="grid gap-3 lg:grid-cols-2">
          {(
            [
              ["first", "First letter (rows)", matrix.firstLetterMarginals],
              ["second", "Second letter (columns)", matrix.secondLetterMarginals],
            ] as const
          ).map(([position, label, marginals]) => (
            <div key={position} className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                <span>{label}</span>
                <span>n / typed accuracy</span>
              </div>
              <div
                role="list"
                aria-label={label}
                className="grid gap-0.5"
                style={{
                  gridTemplateColumns: "repeat(24, minmax(0, 1fr))",
                }}
              >
                {marginals.map((marginal) => (
                  <div
                    key={marginal.letter}
                    role="listitem"
                    title={`${marginal.letter}: n=${marginal.attempts}, typed accuracy ${formatMemoPercent(marginal.typedAccuracy)}, ${marginal.dueNow} due now`}
                    aria-label={marginalAriaLabel(
                      position,
                      marginal.letter,
                      marginal.attempts,
                      marginal.typedAccuracy,
                      marginal.dueNow,
                    )}
                    className="rounded-[2px] border border-border/60 px-0.5 py-0.5 text-center text-[9px] tabular-nums"
                    style={
                      marginal.typedAccuracy === null
                        ? { backgroundColor: "var(--muted)", opacity: 0.5 }
                        : {
                            backgroundColor: `hsl(${Math.round(marginal.typedAccuracy * 140)} 68% 44%)`,
                            opacity:
                              0.3 + 0.7 * Math.min(1, marginal.attempts / 12),
                          }
                    }
                  >
                    {marginal.letter}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <p className="text-[11px] text-muted-foreground">
          Click a cell to filter the review log and weak spots to that ordered
          pair. Same-letter pairs are not used by Speffz. Median latency uses
          typed reviews only; legacy rows without captured timing show “Not
          captured”.
        </p>
      </div>
    </ChartCard>
  );
}
