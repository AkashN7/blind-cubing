import type { ColumnDef } from "@tanstack/react-table";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type {
  MemoDirectionAsymmetryRow,
  MemoImprovedPairRow,
  MemoWeakPairRow,
} from "@/lib/stats/memo-analytics";
import {
  buildMemoDirectionAsymmetry,
  findMostImprovedPairs,
  rankWeakMemoPairs,
} from "@/lib/stats/memo-analytics";
import { MIN_PAIR_ATTEMPTS_DEFAULT } from "@/lib/stats/sample-size";
import { Badge, ChartCard, SectionHeading } from "../StatsUi";
import { StatsDataTable } from "../StatsDataTable";
import { MemoDirectionAsymmetryScatter } from "./MemoCharts";
import {
  formatMemoLatency,
  formatMemoPercent,
  formatSignedLatency,
  formatSignedPoints,
  type MemoSubtabProps,
} from "./memo-shared";

export function MemoDirectionsSubtab({
  data,
  direction,
  now,
  includePreReset,
  rangeDirectionEvents,
  rangeGlobalEvents,
  allGlobalEvents,
  onSelectPair,
}: MemoSubtabProps) {
  const [minAttemptsInput, setMinAttemptsInput] = useState(
    String(MIN_PAIR_ATTEMPTS_DEFAULT),
  );
  const parsedMinAttempts = Number.parseInt(minAttemptsInput, 10);
  const minAttempts =
    Number.isFinite(parsedMinAttempts) && parsedMinAttempts > 0
      ? parsedMinAttempts
      : MIN_PAIR_ATTEMPTS_DEFAULT;

  const asymmetry = useMemo(
    () =>
      buildMemoDirectionAsymmetry(
        data.memoPairs,
        rangeGlobalEvents,
        MIN_PAIR_ATTEMPTS_DEFAULT,
        includePreReset,
      ),
    [data.memoPairs, includePreReset, rangeGlobalEvents],
  );
  const weakRows = useMemo(
    () =>
      rankWeakMemoPairs(
        data.memoPairs,
        rangeDirectionEvents,
        direction,
        now,
        {
          minAttempts,
          includePreReset,
        },
      ),
    [
      data.memoPairs,
      direction,
      includePreReset,
      minAttempts,
      now,
      rangeDirectionEvents,
    ],
  );
  const improvedRows = useMemo(
    () =>
      findMostImprovedPairs(data.memoPairs, allGlobalEvents, direction, now, {
        includePreReset,
      }),
    [allGlobalEvents, data.memoPairs, direction, includePreReset, now],
  );

  const asymmetryColumns = useMemo<
    ColumnDef<MemoDirectionAsymmetryRow, unknown>[]
  >(
    () => [
      {
        id: "pair",
        accessorFn: (row) => row.pairId,
        header: "Pair",
        size: 90,
        cell: ({ row }) => (
          <span className="font-mono font-medium">{row.original.pairId}</span>
        ),
      },
      {
        id: "pairToWordAccuracy",
        accessorFn: (row) => row.pairToWord.typedAccuracy,
        header: "Pair → Word",
        size: 115,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatMemoPercent(row.original.pairToWord.typedAccuracy)}
          </span>
        ),
      },
      {
        id: "wordToPairAccuracy",
        accessorFn: (row) => row.wordToPair.typedAccuracy,
        header: "Word → Pair",
        size: 115,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatMemoPercent(row.original.wordToPair.typedAccuracy)}
          </span>
        ),
      },
      {
        id: "accuracyGap",
        accessorFn: (row) => row.accuracyGapPoints,
        header: "Accuracy gap",
        size: 115,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatSignedPoints(row.original.accuracyGapPoints)}
          </span>
        ),
      },
      {
        id: "pairToWordLatency",
        accessorFn: (row) => row.pairToWord.medianElapsedMs,
        header: "P→W median",
        size: 110,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatMemoLatency(row.original.pairToWord.medianElapsedMs)}
          </span>
        ),
      },
      {
        id: "wordToPairLatency",
        accessorFn: (row) => row.wordToPair.medianElapsedMs,
        header: "W→P median",
        size: 110,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatMemoLatency(row.original.wordToPair.medianElapsedMs)}
          </span>
        ),
      },
      {
        id: "latencyGap",
        accessorFn: (row) => row.latencyGapMs,
        header: "Latency gap",
        size: 110,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatSignedLatency(row.original.latencyGapMs)}
          </span>
        ),
      },
    ],
    [],
  );

  const weakColumns = useMemo<ColumnDef<MemoWeakPairRow, unknown>[]>(
    () => [
      {
        id: "pair",
        accessorFn: (row) => `${row.pair.id} ${row.pair.word}`,
        header: "Pair",
        size: 160,
        cell: ({ row }) => (
          <span className="block truncate">
            <span className="font-mono font-medium">
              {row.original.pair.id}
            </span>
            <span className="ml-2 text-muted-foreground">
              {row.original.pair.word}
            </span>
          </span>
        ),
      },
      {
        accessorKey: "attempts",
        header: "Reviews",
        size: 85,
        cell: ({ row }) => (
          <span className="tabular-nums">{row.original.attempts}</span>
        ),
      },
      {
        accessorKey: "typedAttempts",
        header: "Typed n",
        size: 80,
        cell: ({ row }) => (
          <span className="tabular-nums">{row.original.typedAttempts}</span>
        ),
      },
      {
        id: "typedAccuracy",
        accessorFn: (row) => row.typedAccuracy,
        header: "Typed accuracy",
        size: 110,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatMemoPercent(row.original.typedAccuracy)}
          </span>
        ),
      },
      {
        id: "allAccuracy",
        accessorFn: (row) => row.allAccuracy,
        header: "All-review accuracy",
        size: 125,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatMemoPercent(row.original.allAccuracy)}
          </span>
        ),
      },
      {
        id: "medianLatency",
        accessorFn: (row) => row.medianElapsedMs,
        header: "Median latency",
        size: 115,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatMemoLatency(row.original.medianElapsedMs)}
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        size: 95,
        cell: ({ row }) => (
          <Badge tone={row.original.dueNow ? "warning" : "neutral"}>
            {row.original.dueNow ? "Due" : row.original.status}
          </Badge>
        ),
      },
      {
        accessorKey: "overdueDays",
        header: "Overdue",
        size: 90,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {row.original.dueNow
              ? `${row.original.overdueDays.toFixed(1)} d`
              : "--"}
          </span>
        ),
      },
      {
        accessorKey: "leechScore",
        header: "Leech score",
        size: 100,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {row.original.leechScore.toFixed(2)}
          </span>
        ),
      },
    ],
    [],
  );

  const improvedColumns = useMemo<ColumnDef<MemoImprovedPairRow, unknown>[]>(
    () => [
      {
        id: "pair",
        accessorFn: (row) => `${row.pair.id} ${row.pair.word}`,
        header: "Pair",
        size: 160,
        cell: ({ row }) => (
          <span className="block truncate">
            <span className="font-mono font-medium">
              {row.original.pair.id}
            </span>
            <span className="ml-2 text-muted-foreground">
              {row.original.pair.word}
            </span>
          </span>
        ),
      },
      {
        accessorKey: "recentAttempts",
        header: "Recent n",
        size: 85,
        cell: ({ row }) => (
          <span className="tabular-nums">{row.original.recentAttempts}</span>
        ),
      },
      {
        accessorKey: "priorAttempts",
        header: "Prior n",
        size: 80,
        cell: ({ row }) => (
          <span className="tabular-nums">{row.original.priorAttempts}</span>
        ),
      },
      {
        id: "recentAccuracy",
        accessorFn: (row) => row.recentAccuracy,
        header: "Recent accuracy",
        size: 120,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatMemoPercent(row.original.recentAccuracy)}
          </span>
        ),
      },
      {
        id: "priorAccuracy",
        accessorFn: (row) => row.priorAccuracy,
        header: "Prior accuracy",
        size: 115,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatMemoPercent(row.original.priorAccuracy)}
          </span>
        ),
      },
      {
        id: "accuracyGain",
        accessorFn: (row) => row.accuracyGainPoints,
        header: "Accuracy gain",
        size: 115,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatSignedPoints(row.original.accuracyGainPoints)}
          </span>
        ),
      },
      {
        id: "latencyGain",
        accessorFn: (row) => row.latencyGainMs,
        header: "Latency gain",
        size: 110,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatSignedLatency(row.original.latencyGainMs)}
          </span>
        ),
      },
      {
        accessorKey: "improvementScore",
        header: "Score",
        size: 80,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {row.original.improvementScore.toFixed(1)}
          </span>
        ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <SectionHeading
          title="Direction asymmetry"
          description={`Ordered pairs with at least ${MIN_PAIR_ATTEMPTS_DEFAULT} typed reviews in both directions. Accuracy gaps are in percentage points; latency gaps are Pair → Word minus Word → Pair.`}
        />
        <ChartCard
          title="Accuracy scatter"
          description="Each point is one ordered pair. Points away from the diagonal have a direction advantage."
          sampleCount={asymmetry.length}
          tableData={{
            columns: [
              { header: "Pair", accessor: (row) => row.pairId },
              {
                header: "Pair → Word",
                accessor: (row) => formatMemoPercent(row.pairToWord.typedAccuracy),
              },
              {
                header: "Word → Pair",
                accessor: (row) => formatMemoPercent(row.wordToPair.typedAccuracy),
              },
              {
                header: "Accuracy gap",
                accessor: (row) => formatSignedPoints(row.accuracyGapPoints),
              },
              {
                header: "Typed n",
                accessor: (row) =>
                  String(row.pairToWord.typedAttempts + row.wordToPair.typedAttempts),
              },
            ],
            rows: asymmetry,
          }}
        >
          {asymmetry.length > 0 ? (
            <MemoDirectionAsymmetryScatter rows={asymmetry} />
          ) : (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No ordered pair has at least {MIN_PAIR_ATTEMPTS_DEFAULT} typed
              reviews in both directions yet.
            </p>
          )}
        </ChartCard>
        <StatsDataTable
          data={asymmetry}
          columns={asymmetryColumns}
          emptyMessage={`No ordered pair has at least ${MIN_PAIR_ATTEMPTS_DEFAULT} typed reviews in both directions yet.`}
          initialSorting={[{ id: "accuracyGap", desc: true }]}
          tableHeight="h-[340px]"
        />
      </section>

      <section className="space-y-3">
        <SectionHeading
          title="Weak spots"
          description={`Recency-weighted leech ranking for ${direction === "pair-to-word" ? "Pair → Word" : "Word → Pair"}. Click a row to filter the review log.`}
          action={
            <div className="flex items-center gap-2">
              <Label
                htmlFor="memo-weak-min-attempts"
                className="text-xs text-muted-foreground"
              >
                Min attempts
              </Label>
              <Input
                id="memo-weak-min-attempts"
                aria-label="Minimum weak-spot attempts"
                type="number"
                min={1}
                max={100}
                value={minAttemptsInput}
                onChange={(event) => setMinAttemptsInput(event.target.value)}
                className="h-8 w-20"
              />
            </div>
          }
        />
        <StatsDataTable
          data={weakRows}
          columns={weakColumns}
          emptyMessage={`No pair has at least ${minAttempts} reviews in this range.`}
          initialSorting={[{ id: "leechScore", desc: true }]}
          tableHeight="h-[360px]"
          onRowClick={(row) => onSelectPair(row.pair.id)}
        />
      </section>

      <section className="space-y-3">
        <SectionHeading
          title="Most improved pairs"
          description="Recent 14-day accuracy and latency compared with the previous 14 days. Positive latency gain means faster."
        />
        <StatsDataTable
          data={improvedRows}
          columns={improvedColumns}
          emptyMessage="No pair improved in both recent accuracy and latency yet."
          initialSorting={[{ id: "improvementScore", desc: true }]}
          tableHeight="h-[320px]"
        />
      </section>
    </div>
  );
}
