import type { ColumnDef } from "@tanstack/react-table";
import {
  Brain,
  CalendarClock,
  CircleCheck,
  Target,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FilterBuilder } from "@/components/FilterBuilder";
import type { MemoTrainingMode } from "@/db/database";
import {
  STATS_MEMO_FILTERS,
  type ActiveFilter,
} from "@/lib/filters/filter-definitions";
import type { ReviewStatus } from "@/lib/algorithms/spaced-repetition";
import {
  MEMO_TRAINING_MODE_LABELS,
  isMemoTrainingMode,
} from "@/lib/memo/memo-progress";
import {
  buildMemoActivity,
  buildMemoCoverage,
  buildMemoDueForecast,
  buildMemoMostMissed,
  buildMemoPairRows,
  buildMemoStatusBreakdown,
  summarizeMemoReviews,
  summarizeMemoSnapshot,
  type MemoPairKind,
  type MemoPairRow,
} from "@/lib/stats/memo-analytics";
import {
  formatDueDate,
  formatPercent,
} from "@/lib/stats/format";
import { filterMemoPairRows } from "@/lib/stats/stats-filters";
import type { CsvColumn } from "@/lib/stats/csv-export";
import type { StatsRange } from "@/lib/stats/time-range";
import { useSettingsStore } from "@/stores/settings-store";
import type { StatsData } from "./stats-data";
import {
  Badge,
  ChartCard,
  EmptyStateWithTrainerLink,
  MetricCard,
  ProgressBar,
  SectionHeading,
} from "./StatsUi";
import { StatsDataTable } from "./StatsDataTable";
import {
  MemoActivityChart,
  MemoDueChart,
  MemoStatusList,
} from "./StatsCharts";

const STATUS_TONES: Record<
  ReviewStatus,
  "neutral" | "warning" | "info" | "success"
> = {
  new: "neutral",
  learning: "warning",
  reviewing: "info",
  mastered: "success",
};

const KIND_LABELS: Record<MemoPairKind, string> = {
  edge: "Edge",
  corner: "Corner",
  both: "Edge + corner",
  other: "Other",
};

export function MemoTab({
  data,
  range,
  now,
}: {
  data: StatsData;
  range: StatsRange;
  now: number;
}) {
  const cornerBuffer = useSettingsStore((state) => state.cornerBuffer);
  const edgeBuffer = useSettingsStore((state) => state.edgeBuffer);
  const [filters, setFilters] = useState<ActiveFilter[]>([]);
  const [mode, setMode] = useState<MemoTrainingMode>("pair-to-word");

  const snapshot = summarizeMemoSnapshot(data.memoPairs, now, mode);
  const reviewSummary = summarizeMemoReviews(
    data.memoReviews,
    range,
    now,
    mode,
  );
  const statusRows = buildMemoStatusBreakdown(data.memoPairs, mode);
  const activity = buildMemoActivity(data.memoReviews, range, now, mode);
  const due = buildMemoDueForecast(
    data.memoPairs,
    mode,
    now,
    14,
    data.memoReviews,
  );
  const coverage = buildMemoCoverage(
    data.memoPairs,
    cornerBuffer,
    edgeBuffer,
    mode,
  );
  const mostMissed = buildMemoMostMissed(data.memoPairs, 8, mode);
  const pairRows = buildMemoPairRows(
    data.memoPairs,
    data.memoReviews,
    range,
    cornerBuffer,
    edgeBuffer,
    now,
    mode,
  );
  const filteredRows = filterMemoPairRows(pairRows, filters);

  const columns = useMemo<ColumnDef<MemoPairRow, unknown>[]>(
    () => [
      {
        id: "pair",
        accessorFn: (row) => `${row.pair.id} ${row.pair.word}`,
        header: "Pair",
        cell: ({ row }) => (
          <span className="truncate block" title={`${row.original.pair.id} ${row.original.pair.word}`}>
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
        accessorKey: "kind",
        header: "Type",
        size: 90,
        cell: ({ row }) => KIND_LABELS[row.original.kind],
      },
      {
        accessorKey: "status",
        header: "Status",
        size: 100,
        cell: ({ row }) => (
          <Badge tone={STATUS_TONES[row.original.status]}>
            {row.original.status}
          </Badge>
        ),
      },
      {
        accessorKey: "attempts",
        header: "Reviews",
        size: 90,
        cell: ({ row }) => <span className="tabular-nums">{row.original.attempts}</span>,
      },
      {
        accessorKey: "accuracy",
        header: "Accuracy",
        size: 95,
        cell: ({ row }) => <span className="tabular-nums">{formatPercent(row.original.accuracy)}</span>,
      },
      {
        accessorKey: "lifetimeAccuracy",
        header: "Lifetime",
        size: 130,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatPercent(row.original.lifetimeAccuracy)}
            <span className="ml-1 text-xs text-muted-foreground">
              ({row.original.incorrectCount} missed)
            </span>
          </span>
        ),
      },
      {
        accessorKey: "due",
        header: "Due",
        size: 110,
        cell: ({ row }) =>
          row.original.due ? (
            <Badge tone="warning">Due</Badge>
          ) : row.original.nextReviewAt ? (
            <span className="tabular-nums">{formatDueDate(row.original.nextReviewAt)}</span>
          ) : (
            <span className="text-muted-foreground">Not scheduled</span>
          ),
      },
      {
        accessorKey: "lastReviewed",
        header: "Last reviewed",
        size: 120,
        cell: ({ row }) =>
          row.original.lastReviewed ? (
            <span className="tabular-nums">{formatDueDate(row.original.lastReviewed)}</span>
          ) : (
            "--"
          ),
      },
    ],
    [],
  );

  const pairExportColumns = useMemo<CsvColumn<MemoPairRow>[]>(
    () => [
      { header: "Pair", accessor: (row) => row.pair.id },
      { header: "Word", accessor: (row) => row.pair.word },
      { header: "Type", accessor: (row) => KIND_LABELS[row.kind] },
      { header: "Status", accessor: (row) => row.status },
      { header: "Reviews", accessor: (row) => row.attempts },
      { header: "Correct", accessor: (row) => row.correct },
      { header: "Incorrect", accessor: (row) => row.incorrect },
      {
        header: "Accuracy",
        accessor: (row) =>
          row.accuracy === null ? "" : formatPercent(row.accuracy, 1),
      },
      {
        header: "Lifetime accuracy",
        accessor: (row) =>
          row.lifetimeAccuracy === null
            ? ""
            : formatPercent(row.lifetimeAccuracy, 1),
      },
      { header: "Lifetime correct", accessor: (row) => row.correctCount },
      { header: "Lifetime missed", accessor: (row) => row.incorrectCount },
      {
        header: "Due",
        accessor: (row) =>
          row.due
            ? "Due"
            : row.nextReviewAt
              ? new Date(row.nextReviewAt).toISOString()
              : "",
      },
      {
        header: "Last reviewed",
        accessor: (row) =>
          row.lastReviewed
            ? new Date(row.lastReviewed).toISOString()
            : "",
      },
    ],
    [],
  );

  const directionTabs = (
    <Tabs
      value={mode}
      onValueChange={(value) => {
        if (isMemoTrainingMode(value)) setMode(value);
      }}
    >
      <TabsList aria-label="Memo statistics direction">
        <TabsTrigger value="pair-to-word">
          {MEMO_TRAINING_MODE_LABELS["pair-to-word"]}
        </TabsTrigger>
        <TabsTrigger value="word-to-pair">
          {MEMO_TRAINING_MODE_LABELS["word-to-pair"]}
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );

  if (snapshot.total === 0) {
    const hasPairs = data.memoPairs.length > 0;
    return (
      <div className="space-y-5">
        {directionTabs}
        <ChartCard
          title={hasPairs ? "No trainable pairs in this direction" : "No memo pairs yet"}
          description={
            hasPairs
              ? "Add memo words in the memo manager to train Word → Pair."
              : "Create memo pairs before collecting review analytics."
          }
        >
          <EmptyStateWithTrainerLink
            message={
              hasPairs
                ? "This direction has no pairs with memo words yet."
                : "Memo pair statistics will appear here."
            }
            icon={Brain}
            to="/memo/train"
            actionLabel="Open memo trainer"
          />
        </ChartCard>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {directionTabs}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Due now"
          value={String(snapshot.dueNow)}
          icon={CalendarClock}
          sampleCount={snapshot.total}
          tooltip="Memo pairs whose next review is due at or before now in this direction."
          hint={`${snapshot.dueSoon} due within 7 days`}
        />
        <MetricCard
          label="Reviews in range"
          value={String(reviewSummary.current.total)}
          icon={Brain}
          sampleCount={reviewSummary.current.total}
          hint={`${reviewSummary.current.uniquePairs} unique pairs · ${reviewSummary.current.reveals} reveals`}
        />
        <MetricCard
          label="Range accuracy"
          value={formatPercent(reviewSummary.current.accuracy)}
          icon={Target}
          sampleCount={reviewSummary.current.total}
          tooltip="Share of recorded memo reviews in this range answered correctly."
          hint={
            reviewSummary.previous
              ? `Previous period ${formatPercent(reviewSummary.previous.accuracy)}`
              : "Previous period unavailable"
          }
        />
        <MetricCard
          label="Lifetime accuracy"
          value={formatPercent(snapshot.lifetimeAccuracy)}
          icon={CircleCheck}
          sampleCount={snapshot.lifetimeCorrect + snapshot.lifetimeIncorrect}
          tooltip="Share of all recorded lifetime memo reviews answered correctly."
          hint={`${snapshot.lifetimeCorrect} correct · ${snapshot.lifetimeIncorrect} missed`}
        />
        <MetricCard
          label="Mastered"
          value={formatPercent(snapshot.masteredRate)}
          sampleCount={snapshot.total}
          tooltip="Share of pairs in this direction that reached a mastered review interval."
          hint={`${snapshot.newCount} new pairs`}
        />
        <MetricCard
          label="Practiced pairs"
          value={`${snapshot.reviewed} / ${snapshot.total}`}
          sampleCount={snapshot.total}
          hint="At least one lifetime review"
        />
        <MetricCard
          label="Edge coverage"
          value={formatPercent(coverage.edge.rate, 1)}
          tooltip="Share of possible edge pairs with at least one lifetime review."
          hint={`${coverage.edge.trained} of ${coverage.edge.total} possible`}
        />
        <MetricCard
          label="Corner coverage"
          value={formatPercent(coverage.corner.rate, 1)}
          tooltip="Share of possible corner pairs with at least one lifetime review."
          hint={`${coverage.corner.trained} of ${coverage.corner.total} possible`}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <ChartCard
          title="Review activity"
          description="Correct and missed reviews with accuracy per period."
          className="xl:col-span-2"
        >
          {activity.points.some((point) => point.total > 0) ? (
            <MemoActivityChart points={activity.points} />
          ) : (
            <EmptyStateWithTrainerLink
              message="No memo reviews recorded in this range."
              icon={Brain}
              to="/memo/train"
              actionLabel="Open memo trainer"
            />
          )}
        </ChartCard>
        <ChartCard
          title="Due forecast"
          description={`${due.overdue} overdue · current buffers ${cornerBuffer} corner / ${edgeBuffer} edge.`}
        >
          <MemoDueChart days={due.days} />
        </ChartCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="flex flex-col justify-between">
          <div>
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm">Status breakdown</CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-2">
              <MemoStatusList rows={statusRows} />
            </CardContent>
          </div>
        </Card>
        <Card className="flex flex-col justify-between">
          <div>
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm">Pair coverage</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 p-4 pt-2 text-sm">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span>Edges</span>
                  <span className="text-muted-foreground tabular-nums">
                    {coverage.edge.trained} / {coverage.edge.total}
                  </span>
                </div>
                <ProgressBar value={coverage.edge.rate} />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span>Corners</span>
                  <span className="text-muted-foreground tabular-nums">
                    {coverage.corner.trained} / {coverage.corner.total}
                  </span>
                </div>
                <ProgressBar value={coverage.corner.rate} />
              </div>
              <p className="text-xs text-muted-foreground">
                Coverage uses the buffer pieces from Settings and counts pairs
                with at least one lifetime review.
              </p>
            </CardContent>
          </div>
        </Card>
        <Card className="flex flex-col justify-between">
          <div>
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm">Most missed pairs</CardTitle>
            </CardHeader>
            <CardContent className="p-4 pt-2">
              {mostMissed.length > 0 ? (
                <div className="space-y-1">
                  {mostMissed.map((row) => (
                    <div
                      key={row.pair.id}
                      className="flex items-center justify-between gap-3 border-b py-1.5 text-sm last:border-0"
                    >
                      <span className="min-w-0 truncate">
                        <span className="font-mono font-medium">{row.pair.id}</span>{" "}
                        <span className="text-muted-foreground">
                          {row.pair.word}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-muted-foreground tabular-nums">
                        {row.incorrectCount} · {formatPercent(row.accuracy)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No missed pairs yet.
                </p>
              )}
            </CardContent>
          </div>
        </Card>
      </div>

      <div className="space-y-3">
        <SectionHeading
          title="Pair performance"
          description={`${MEMO_TRAINING_MODE_LABELS[mode]} review counts, accuracy, and scheduled review status.`}
        />

        <StatsDataTable
          data={filteredRows}
          columns={columns}
          initialSorting={[{ id: "lastReviewed", desc: true }]}
          emptyMessage="No pairs match these filters."
          tableHeight="h-[400px]"
          totalCount={pairRows.length}
          exportConfig={{
            filename: `memo-pair-performance-${mode}`,
            columns: pairExportColumns,
          }}
          toolbar={
            <FilterBuilder
              availableFilters={STATS_MEMO_FILTERS}
              value={filters}
              onChange={setFilters}
              placeholder="Add filter"
            />
          }
        />
      </div>
    </div>
  );
}
