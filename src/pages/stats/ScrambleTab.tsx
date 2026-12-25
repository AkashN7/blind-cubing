import type { ColumnDef } from "@tanstack/react-table";
import { Activity, CheckCircle2, Clock3, Eye, Shuffle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ScrambleAttempt, ScrambleErrorType } from "@/db/database";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import { parseSpeffzLetter } from "@/lib/cube/speffz";
import type { CsvColumn } from "@/lib/stats/csv-export";
import type { StatsFilterState } from "@/lib/stats/global-filters";
import {
  formatCount,
  formatDateTime,
  formatPercent,
  median,
} from "@/lib/stats/format";
import {
  SCRAMBLE_ERROR_TYPES,
  SCRAMBLE_SECTION_KEYS,
  summarizeScrambleAttempts,
  type ScrambleMethodBufferBreakdownRow,
  type ScrambleSectionKey,
} from "@/lib/stats/scramble-analytics";
import {
  analyzeScrambleComplexity,
  type ScrambleComplexityBucket,
} from "@/lib/stats/scramble-complexity";
import {
  filterByRange,
  type StatsRange,
} from "@/lib/stats/time-range";
import { formatDuration } from "@/lib/timer/solve-stats";
import {
  buildCountCompare,
  buildDurationCompare,
  buildRateCompare,
} from "./compare-helpers";
import { StatsDataTable } from "./StatsDataTable";
import {
  Badge,
  ChartCard,
  EmptyChart,
  EmptyStateWithTrainerLink,
  MetricCard,
  ProgressBar,
  type ChartTableData,
} from "./StatsUi";
import type { StatsData } from "./stats-data";

const SECTION_LABELS: Record<ScrambleSectionKey, string> = {
  edges: "Edges",
  corners: "Corners",
  flips: "Edge flips",
  twists: "Corner twists",
  parity: "Parity",
};

const ERROR_LABELS: Record<ScrambleErrorType, string> = {
  wrong_target: "Wrong target",
  missed_flip: "Missed flip",
  extra_flip: "Extra flip",
  twist_direction: "Wrong twist direction",
  missed_twist: "Missed twist",
  extra_twist: "Extra twist",
  parity: "Parity error",
  invalid_cycle: "Invalid cycle",
  invalid_input: "Invalid input",
};

const COMPLEXITY_BUCKETS: readonly ScrambleComplexityBucket[] = [
  "light",
  "standard",
  "heavy",
];

const COMPLEXITY_LABELS: Record<ScrambleComplexityBucket, string> = {
  light: "Light",
  standard: "Standard",
  heavy: "Heavy",
};

const COMPLEXITY_CHUNK_SIZE = 8;

const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 11 };
const GRID_STROKE = "var(--border)";
const TOOLTIP_STYLE = {
  backgroundColor: "var(--popover)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  color: "var(--popover-foreground)",
  fontSize: 12,
};
const TOOLTIP_ITEM_STYLE = {
  color: "var(--popover-foreground)",
  fontSize: 12,
};
const TOOLTIP_LABEL_STYLE = {
  color: "var(--popover-foreground)",
  fontWeight: 600,
  fontSize: 12,
};

interface SectionAccuracyRow {
  key: ScrambleSectionKey;
  label: string;
  correct: number;
  total: number;
  accuracy: number | null;
}

interface ComplexityBucketAccumulator {
  attempts: number;
  validCount: number;
  elapsed: number[];
}

type ComplexityBucketAccumulators = Record<
  ScrambleComplexityBucket,
  ComplexityBucketAccumulator
>;

interface ComplexityBreakdownRow {
  bucket: ScrambleComplexityBucket;
  label: string;
  attempts: number;
  validCount: number;
  validAccuracy: number | null;
  medianElapsedMs: number | null;
}

interface ScrambleTabProps {
  data: StatsData;
  range: StatsRange;
  now: number;
  filters?: StatsFilterState;
  onUpdateFilters?: (next: StatsFilterState) => void;
}

function formatDurationOrDash(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "--";
  return formatDuration(ms);
}

function createComplexityBuckets(): ComplexityBucketAccumulators {
  return {
    light: { attempts: 0, validCount: 0, elapsed: [] },
    standard: { attempts: 0, validCount: 0, elapsed: [] },
    heavy: { attempts: 0, validCount: 0, elapsed: [] },
  };
}

function percentAxisFormatter(value: unknown): string {
  return `${Math.round(Number(value) * 100)}%`;
}

function percentFormatter(value: unknown): string {
  return formatPercent(Number(value), 1);
}

function SectionAccuracyChart({ rows }: { rows: SectionAccuracyRow[] }) {
  const label = `Section accuracy bar chart: ${rows
    .map((row) => `${row.label} ${formatPercent(row.accuracy, 0)}`)
    .join(", ")}`;

  return (
    <div className="h-60 w-full" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
        >
          <CartesianGrid vertical={false} stroke={GRID_STROKE} />
          <XAxis dataKey="label" tick={AXIS_TICK} interval={0} />
          <YAxis
            domain={[0, 1]}
            tick={AXIS_TICK}
            tickFormatter={percentAxisFormatter}
            width={40}
          />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            itemStyle={TOOLTIP_ITEM_STYLE}
            labelStyle={TOOLTIP_LABEL_STYLE}
            formatter={percentFormatter}
          />
          <Bar
            dataKey="accuracy"
            name="Accuracy"
            fill="var(--chart-2)"
            radius={[3, 3, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function ScrambleAttemptDetailsDialog({
  attempt,
  onClose,
}: {
  attempt: ScrambleAttempt | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={attempt !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        {attempt && (
          <>
            <DialogHeader>
              <DialogTitle>Scramble attempt details</DialogTitle>
              <DialogDescription>
                {formatDateTime(attempt.timestamp)} ·{" "}
                {METHOD_LABELS[attempt.method]} · read-only from Statistics.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 text-sm">
              <div className="rounded-md border bg-muted/30 p-3">
                <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  Scramble
                </div>
                <div className="mt-1 break-words font-mono text-xs">
                  {attempt.scramble || "—"}
                </div>
              </div>

              <dl className="grid gap-2 text-xs sm:grid-cols-2">
                <div className="rounded-md border bg-background p-2">
                  <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    Full memo
                  </dt>
                  <dd className="mt-1">
                    <Badge tone={attempt.valid ? "success" : "danger"}>
                      {attempt.valid ? "Valid" : "Failed"}
                    </Badge>
                  </dd>
                </div>
                <div className="rounded-md border bg-background p-2">
                  <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    Verify time
                  </dt>
                  <dd className="mt-1 tabular-nums">
                    {attempt.elapsedMs === undefined
                      ? "Not captured"
                      : formatDuration(attempt.elapsedMs)}
                  </dd>
                </div>
                <div className="rounded-md border bg-background p-2">
                  <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    Buffers
                  </dt>
                  <dd className="mt-1">
                    Corner {attempt.buffers.corner} · Edge{" "}
                    {attempt.buffers.edge} · Parity swap{" "}
                    {attempt.buffers.parityEdgeSwap}
                  </dd>
                </div>
                <div className="rounded-md border bg-background p-2">
                  <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    Solution
                  </dt>
                  <dd className="mt-1">
                    {attempt.solutionShown ? "Shown" : "Not shown"}
                  </dd>
                </div>
              </dl>

              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-left text-xs">
                  <caption className="sr-only">
                    Raw inputs and verification result by section
                  </caption>
                  <thead className="border-b bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Section
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Raw input
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Result
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {(
                      [
                        ["Edges", attempt.edgesInput, attempt.result.edges],
                        [
                          "Corners",
                          attempt.cornersInput,
                          attempt.result.corners,
                        ],
                        [
                          "Edge flips",
                          attempt.flipsInput,
                          attempt.result.flips,
                        ],
                        [
                          "Corner twists",
                          attempt.twistsInput,
                          attempt.result.twists,
                        ],
                        ["Parity", "", attempt.result.parity],
                      ] as const
                    ).map(([label, rawInput, ok]) => (
                      <tr key={label}>
                        <th scope="row" className="px-3 py-1.5 font-medium">
                          {label}
                        </th>
                        <td className="px-3 py-1.5 font-mono">
                          {rawInput.trim() ? rawInput : "—"}
                        </td>
                        <td className="px-3 py-1.5">
                          <Badge tone={ok ? "success" : "danger"}>
                            {ok ? "Correct" : "Incorrect"}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-1">
                <div className="text-xs font-medium">Error taxonomy</div>
                {attempt.errorTypes.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No error types recorded.
                  </p>
                ) : (
                  <ul className="flex flex-wrap gap-1.5">
                    {attempt.errorTypes.map((type) => (
                      <li key={type}>
                        <Badge tone="danger">
                          {ERROR_LABELS[type]}
                          <span className="ml-1 font-mono text-[10px] opacity-80">
                            {type}
                          </span>
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex justify-end">
                <Button type="button" variant="outline" onClick={onClose}>
                  Close
                </Button>
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function ScrambleTab({ data, range, now }: ScrambleTabProps) {
  const [selectedAttempt, setSelectedAttempt] = useState<ScrambleAttempt | null>(
    null,
  );
  const [complexityState, setComplexityState] = useState<{
    loading: boolean;
    buckets: ComplexityBucketAccumulators | null;
    unclassified: number;
  }>({ loading: false, buckets: null, unclassified: 0 });

  const effectiveRange = data.primaryWindow ?? range;

  const rangeAttempts = useMemo(
    () => filterByRange(data.scrambleAttempts, effectiveRange, now),
    [data.scrambleAttempts, effectiveRange, now],
  );

  const rangeTimerSolves = useMemo(
    () => filterByRange(data.timerSolves, effectiveRange, now),
    [data.timerSolves, effectiveRange, now],
  );

  const summary = useMemo(
    () => summarizeScrambleAttempts(rangeAttempts, rangeTimerSolves),
    [rangeAttempts, rangeTimerSolves],
  );

  const compareAttempts = useMemo(() => {
    if (data.compareData) {
      if (data.compareData.sessionId) return undefined;
      return data.compareData.scrambleAttempts;
    }
    if (data.compareWindow) {
      return filterByRange(data.scrambleAttempts, data.compareWindow, now);
    }
    return undefined;
  }, [data.compareData, data.compareWindow, data.scrambleAttempts, now]);

  const compareSummary = useMemo(
    () => (compareAttempts ? summarizeScrambleAttempts(compareAttempts) : null),
    [compareAttempts],
  );

  const compareLabel = data.compareData?.label ?? "Baseline";
  const collectionCompare = Boolean(data.compareData?.sessionId);

  const sectionRows = useMemo<SectionAccuracyRow[]>(
    () =>
      SCRAMBLE_SECTION_KEYS.map((key) => ({
        key,
        label: SECTION_LABELS[key],
        ...summary.sectionAccuracy[key],
      })),
    [summary.sectionAccuracy],
  );

  const sectionTableData = useMemo<ChartTableData<SectionAccuracyRow>>(
    () => ({
      columns: [
        { header: "Section", accessor: (row) => row.label },
        { header: "Correct", accessor: (row) => formatCount(row.correct) },
        { header: "Attempts", accessor: (row) => formatCount(row.total) },
        { header: "Accuracy", accessor: (row) => formatPercent(row.accuracy, 1) },
      ],
      rows: sectionRows,
    }),
    [sectionRows],
  );

  useEffect(() => {
    let cancelled = false;

    if (rangeAttempts.length === 0) {
      setComplexityState({ loading: false, buckets: null, unclassified: 0 });
      return;
    }

    setComplexityState({ loading: true, buckets: null, unclassified: 0 });
    const buckets = createComplexityBuckets();
    let unclassified = 0;

    void (async () => {
      for (
        let index = 0;
        index < rangeAttempts.length;
        index += COMPLEXITY_CHUNK_SIZE
      ) {
        if (cancelled) return;
        const chunk = rangeAttempts.slice(
          index,
          index + COMPLEXITY_CHUNK_SIZE,
        );
        const results = await Promise.all(
          chunk.map(async (attempt) => {
            try {
              const metrics = await analyzeScrambleComplexity(
                attempt.scramble,
                attempt.method,
                {
                  corner: parseSpeffzLetter(attempt.buffers.corner),
                  edge: parseSpeffzLetter(attempt.buffers.edge),
                  parityEdgeSwap: parseSpeffzLetter(
                    attempt.buffers.parityEdgeSwap,
                  ),
                },
              );
              return { attempt, metrics };
            } catch {
              return { attempt, metrics: null };
            }
          }),
        );
        if (cancelled) return;

        for (const { attempt, metrics } of results) {
          if (!metrics) {
            unclassified += 1;
            continue;
          }
          const bucket = buckets[metrics.bucket];
          bucket.attempts += 1;
          if (attempt.valid) bucket.validCount += 1;
          if (
            attempt.elapsedMs !== undefined &&
            Number.isFinite(attempt.elapsedMs) &&
            attempt.elapsedMs >= 0
          ) {
            bucket.elapsed.push(attempt.elapsedMs);
          }
        }

        if (index + COMPLEXITY_CHUNK_SIZE < rangeAttempts.length) {
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }
      }

      if (cancelled) return;
      setComplexityState({ loading: false, buckets, unclassified });
    })();

    return () => {
      cancelled = true;
    };
  }, [rangeAttempts]);

  const complexityRows = useMemo<ComplexityBreakdownRow[]>(() => {
    if (!complexityState.buckets) return [];
    return COMPLEXITY_BUCKETS.map((bucket) => {
      const aggregate = complexityState.buckets?.[bucket];
      const attempts = aggregate?.attempts ?? 0;
      const validCount = aggregate?.validCount ?? 0;
      return {
        bucket,
        label: COMPLEXITY_LABELS[bucket],
        attempts,
        validCount,
        validAccuracy: attempts > 0 ? validCount / attempts : null,
        medianElapsedMs: median(aggregate?.elapsed ?? []),
      };
    });
  }, [complexityState.buckets]);

  const complexityClassifiedCount = useMemo(
    () => complexityRows.reduce((total, row) => total + row.attempts, 0),
    [complexityRows],
  );

  const methodBufferColumns = useMemo<
    ColumnDef<ScrambleMethodBufferBreakdownRow, unknown>[]
  >(
    () => [
      {
        accessorKey: "method",
        header: "Method",
        size: 125,
        cell: ({ row }) => (
          <span className="text-xs">
            {METHOD_LABELS[row.original.method] ?? row.original.method}
          </span>
        ),
      },
      {
        accessorKey: "cornerBuffer",
        header: "Corner buffer",
        size: 115,
        cell: ({ row }) => (
          <span className="font-mono text-xs">{row.original.cornerBuffer}</span>
        ),
      },
      {
        accessorKey: "edgeBuffer",
        header: "Edge buffer",
        size: 110,
        cell: ({ row }) => (
          <span className="font-mono text-xs">{row.original.edgeBuffer}</span>
        ),
      },
      {
        accessorKey: "parityEdgeSwap",
        header: "Parity swap",
        size: 115,
        cell: ({ row }) => (
          <span className="font-mono text-xs">
            {row.original.parityEdgeSwap}
          </span>
        ),
      },
      {
        accessorKey: "attempts",
        header: "Attempts",
        size: 95,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatCount(row.original.attempts)}
          </span>
        ),
      },
      {
        accessorKey: "validAccuracy",
        header: "Valid accuracy",
        size: 120,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatPercent(row.original.validAccuracy, 1)}
          </span>
        ),
      },
      {
        accessorKey: "solutionShownRate",
        header: "Solution shown",
        size: 130,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatPercent(row.original.solutionShownRate, 1)}
          </span>
        ),
      },
      {
        accessorKey: "medianElapsedMs",
        header: "Median verify",
        size: 120,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatDurationOrDash(row.original.medianElapsedMs)}
          </span>
        ),
      },
      {
        accessorKey: "p90ElapsedMs",
        header: "P90 verify",
        size: 110,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatDurationOrDash(row.original.p90ElapsedMs)}
          </span>
        ),
      },
    ],
    [],
  );

  const complexityColumns = useMemo<
    ColumnDef<ComplexityBreakdownRow, unknown>[]
  >(
    () => [
      {
        accessorKey: "label",
        header: "Complexity",
        size: 135,
        cell: ({ row }) => (
          <Badge tone="neutral">{row.original.label}</Badge>
        ),
      },
      {
        accessorKey: "attempts",
        header: "Attempts",
        size: 100,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatCount(row.original.attempts)}
          </span>
        ),
      },
      {
        accessorKey: "validCount",
        header: "Valid",
        size: 90,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatCount(row.original.validCount)}
          </span>
        ),
      },
      {
        accessorKey: "validAccuracy",
        header: "Full-memo accuracy",
        size: 155,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatPercent(row.original.validAccuracy, 1)}
          </span>
        ),
      },
      {
        accessorKey: "medianElapsedMs",
        header: "Median verify",
        size: 125,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatDurationOrDash(row.original.medianElapsedMs)}
          </span>
        ),
      },
    ],
    [],
  );

  const logColumns = useMemo<ColumnDef<ScrambleAttempt, unknown>[]>(
    () => [
      {
        accessorKey: "timestamp",
        header: "Date",
        size: 155,
        cell: ({ row }) => (
          <span className="tabular-nums text-xs">
            {formatDateTime(row.original.timestamp)}
          </span>
        ),
      },
      {
        accessorKey: "method",
        header: "Method",
        size: 110,
        cell: ({ row }) => (
          <span className="text-xs">
            {METHOD_LABELS[row.original.method] ?? row.original.method}
          </span>
        ),
      },
      {
        id: "result",
        accessorFn: (row) => (row.valid ? 1 : 0),
        header: "Result",
        size: 100,
        cell: ({ row }) => (
          <Badge tone={row.original.valid ? "success" : "danger"}>
            {row.original.valid ? "Valid" : "Failed"}
          </Badge>
        ),
      },
      {
        id: "elapsedMs",
        accessorFn: (row) => row.elapsedMs ?? -1,
        header: "Verify time",
        size: 110,
        cell: ({ row }) =>
          row.original.elapsedMs === undefined ? (
            <span className="text-xs text-muted-foreground">Not captured</span>
          ) : (
            <span className="tabular-nums text-xs">
              {formatDuration(row.original.elapsedMs)}
            </span>
          ),
      },
      {
        id: "solutionShown",
        accessorFn: (row) => (row.solutionShown ? 1 : 0),
        header: "Solution",
        size: 100,
        cell: ({ row }) => (
          <span
            className={
              row.original.solutionShown
                ? "text-xs text-amber-700 dark:text-amber-300"
                : "text-xs text-muted-foreground"
            }
          >
            {row.original.solutionShown ? "Shown" : "Not shown"}
          </span>
        ),
      },
      {
        id: "errors",
        accessorFn: (row) => row.errorTypes.length,
        header: "Errors",
        size: 200,
        cell: ({ row }) => {
          const { errorTypes } = row.original;
          if (errorTypes.length === 0) {
            return <span className="text-xs text-muted-foreground">—</span>;
          }
          const labels = errorTypes.map((type) => ERROR_LABELS[type] ?? type);
          return (
            <span
              className="block truncate text-xs"
              title={`${labels.join(", ")} (${errorTypes.join(", ")})`}
            >
              {labels.join(", ")}
            </span>
          );
        },
      },
      {
        accessorKey: "scramble",
        header: "Scramble",
        size: 230,
        cell: ({ row }) => (
          <span
            className="block truncate font-mono text-xs"
            title={row.original.scramble}
          >
            {row.original.scramble || "—"}
          </span>
        ),
      },
      {
        id: "actions",
        header: "",
        size: 70,
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setSelectedAttempt(row.original)}
          >
            View
          </Button>
        ),
      },
    ],
    [],
  );

  const logExportColumns = useMemo<CsvColumn<ScrambleAttempt>[]>(
    () => [
      {
        header: "Date",
        accessor: (row) => new Date(row.timestamp).toISOString(),
      },
      { header: "Scramble", accessor: (row) => row.scramble },
      { header: "Method", accessor: (row) => METHOD_LABELS[row.method] },
      { header: "Corner buffer", accessor: (row) => row.buffers.corner },
      { header: "Edge buffer", accessor: (row) => row.buffers.edge },
      {
        header: "Parity edge swap",
        accessor: (row) => row.buffers.parityEdgeSwap,
      },
      { header: "Edges input", accessor: (row) => row.edgesInput },
      { header: "Corners input", accessor: (row) => row.cornersInput },
      { header: "Edge flips input", accessor: (row) => row.flipsInput },
      { header: "Corner twists input", accessor: (row) => row.twistsInput },
      { header: "Valid", accessor: (row) => (row.valid ? "yes" : "no") },
      {
        header: "Edges correct",
        accessor: (row) => (row.result.edges ? "yes" : "no"),
      },
      {
        header: "Corners correct",
        accessor: (row) => (row.result.corners ? "yes" : "no"),
      },
      {
        header: "Edge flips correct",
        accessor: (row) => (row.result.flips ? "yes" : "no"),
      },
      {
        header: "Corner twists correct",
        accessor: (row) => (row.result.twists ? "yes" : "no"),
      },
      {
        header: "Parity correct",
        accessor: (row) => (row.result.parity ? "yes" : "no"),
      },
      {
        header: "Error types",
        accessor: (row) => row.errorTypes.join("; "),
      },
      { header: "Elapsed (ms)", accessor: (row) => row.elapsedMs ?? "" },
      {
        header: "Solution shown",
        accessor: (row) => (row.solutionShown ? "yes" : "no"),
      },
    ],
    [],
  );

  if (
    rangeAttempts.length === 0 &&
    (!compareAttempts || compareAttempts.length === 0)
  ) {
    return (
      <ChartCard
        title="No scramble attempts yet"
        description="Complete a scramble verification in the scramble trainer to unlock scramble analytics."
      >
        <EmptyStateWithTrainerLink
          message="Scramble accuracy, error types, and buffer breakdowns will appear after your first verified scramble."
          icon={Shuffle}
          to="/scramble-trainer"
          actionLabel="Open scramble trainer"
        />
      </ChartCard>
    );
  }

  return (
    <div className="space-y-4">
      {collectionCompare && rangeAttempts.length > 0 && (
        <div
          role="status"
          className="rounded-lg border border-dashed bg-muted/30 px-3 py-2 text-xs text-muted-foreground"
        >
          Collection compare does not include scramble attempts because scramble
          attempts are not linked to a collection.
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total attempts"
          value={formatCount(summary.total)}
          icon={Activity}
          hint={`${formatCount(summary.validCount)} valid · ${formatCount(
            summary.total - summary.validCount,
          )} failed`}
          compare={
            compareSummary
              ? buildCountCompare(
                  summary.total,
                  compareSummary.total,
                  summary.total,
                  compareSummary.total,
                  { baselineLabel: compareLabel },
                )
              : undefined
          }
        />
        <MetricCard
          label="Full-memo accuracy"
          value={formatPercent(summary.validAccuracy, 1)}
          icon={CheckCircle2}
          sampleCount={summary.total}
          hint={`${formatCount(summary.validCount)} of ${formatCount(
            summary.total,
          )} attempts fully valid`}
          compare={
            compareSummary
              ? buildRateCompare(
                  summary.validAccuracy,
                  compareSummary.validAccuracy,
                  summary.total,
                  compareSummary.total,
                  { baselineLabel: compareLabel },
                )
              : undefined
          }
        />
        <MetricCard
          label="Median verify time"
          value={formatDurationOrDash(summary.medianElapsedMs)}
          icon={Clock3}
          sampleCount={summary.capturedElapsedCount}
          hint={
            summary.capturedElapsedCount === 0
              ? "No verify times captured"
              : `${formatCount(summary.capturedElapsedCount)} of ${formatCount(
                  summary.total,
                )} attempts captured timing`
          }
          compare={
            compareSummary
              ? buildDurationCompare(
                  summary.medianElapsedMs,
                  compareSummary.medianElapsedMs,
                  summary.capturedElapsedCount,
                  compareSummary.capturedElapsedCount,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
        />
        <MetricCard
          label="Solution-shown rate"
          value={formatPercent(summary.solutionShownRate, 1)}
          icon={Eye}
          sampleCount={summary.total}
          hint={`${formatCount(summary.solutionShownCount)} of ${formatCount(
            summary.total,
          )} attempts viewed the solution`}
          compare={
            compareSummary
              ? buildRateCompare(
                  summary.solutionShownRate,
                  compareSummary.solutionShownRate,
                  summary.total,
                  compareSummary.total,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          title="Section accuracy"
          description="Share of attempts with each verification section correct."
          sampleCount={summary.total}
          tableData={sectionTableData}
        >
          {summary.total === 0 ? (
            <EmptyChart message="No scramble attempts in this period." />
          ) : (
            <SectionAccuracyChart rows={sectionRows} />
          )}
        </ChartCard>

        <ChartCard
          title="Error taxonomy"
          description="How often each verification error type appears. An attempt can record multiple error types."
          sampleCount={summary.total}
        >
          <div
            role="list"
            aria-label="Error taxonomy counts"
            className="grid gap-x-6 gap-y-3 md:grid-cols-2"
          >
            {SCRAMBLE_ERROR_TYPES.map((type) => {
              const count = summary.errorTaxonomyCounts[type];
              const rate = summary.errorTaxonomyRates[type];
              return (
                <div key={type} role="listitem" className="space-y-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-medium">{ERROR_LABELS[type]}</span>
                    <span className="font-mono text-[10px] text-muted-foreground">
                      {type}
                    </span>
                    <span className="ml-auto font-medium tabular-nums">
                      {formatCount(count)}
                    </span>
                    <span className="w-12 text-right tabular-nums text-muted-foreground">
                      {formatPercent(rate, 1)}
                    </span>
                  </div>
                  <ProgressBar value={rate} />
                </div>
              );
            })}
          </div>
        </ChartCard>
      </div>

      <ChartCard
        title="Method & buffer breakdown"
        description="Accuracy, solution reveals, and verify time for each method and buffer combination."
        sampleCount={summary.methodAndBufferBreakdown.length}
      >
        <StatsDataTable
          data={summary.methodAndBufferBreakdown}
          columns={methodBufferColumns}
          initialSorting={[{ id: "attempts", desc: true }]}
          emptyMessage="No method or buffer groupings in this period."
          tableHeight="h-64"
          minWidth="min-w-[980px]"
        />
      </ChartCard>

      <ChartCard
        title="Scramble complexity vs accuracy"
        description="Scramble notation is classified by targets, break-ins, flips, twists, and parity, then compared with full-memo accuracy."
        sampleCount={rangeAttempts.length}
      >
        {complexityState.loading ? (
          <div
            role="status"
            className="flex h-44 flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-xs text-muted-foreground"
          >
            <p className="font-medium">Analyzing scramble complexity...</p>
            <p>Classifying {formatCount(rangeAttempts.length)} attempts.</p>
          </div>
        ) : complexityState.buckets ? (
          complexityClassifiedCount > 0 ? (
            <div className="space-y-2">
              <StatsDataTable
                data={complexityRows}
                columns={complexityColumns}
                emptyMessage="No scramble complexity rows."
                tableHeight="h-48"
                minWidth="min-w-[620px]"
              />
              {complexityState.unclassified > 0 && (
                <p className="text-[11px] text-muted-foreground">
                  {formatCount(complexityState.unclassified)} of{" "}
                  {formatCount(rangeAttempts.length)} attempts could not be
                  analyzed for complexity.
                </p>
              )}
            </div>
          ) : (
            <EmptyChart message="No scrambles could be analyzed for complexity." />
          )
        ) : (
          <EmptyChart message="No scramble attempts in this period to analyze." />
        )}
      </ChartCard>

      <ChartCard
        title="Scramble attempt log"
        description="Every scramble verification attempt in this range. Select a row to inspect raw inputs and results."
        sampleCount={rangeAttempts.length}
      >
        <StatsDataTable
          data={rangeAttempts}
          columns={logColumns}
          initialSorting={[{ id: "timestamp", desc: true }]}
          emptyMessage="No scramble attempts match these filters."
          tableHeight="h-[420px]"
          minWidth="min-w-[1080px]"
          exportConfig={{
            filename: "scramble-attempts",
            columns: logExportColumns,
          }}
          onRowClick={(row) => setSelectedAttempt(row)}
        />
      </ChartCard>

      <ScrambleAttemptDetailsDialog
        attempt={selectedAttempt}
        onClose={() => setSelectedAttempt(null)}
      />
    </div>
  );
}
