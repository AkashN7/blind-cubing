import type { ColumnDef } from "@tanstack/react-table";
import { Brain, X } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import type { CsvColumn } from "@/lib/stats/csv-export";
import { formatDateTime } from "@/lib/stats/format";
import {
  buildMemoReviewRows,
  type MemoReviewLogRow,
} from "@/lib/stats/memo-analytics";
import { cn } from "@/lib/utils";
import { ChartCard, EmptyStateWithTrainerLink } from "../StatsUi";
import { StatsDataTable } from "../StatsDataTable";
import {
  formatMemoInterval,
  formatMemoLatency,
  NOT_CAPTURED,
  type MemoSubtabProps,
} from "./memo-shared";

export function MemoLogSubtab({
  data,
  direction,
  activeFilters,
  onClearPair,
  rangeDirectionEvents,
}: MemoSubtabProps) {
  const pairMap = useMemo(
    () => new Map(data.memoPairs.map((pair) => [pair.id, pair])),
    [data.memoPairs],
  );
  const sessionMap = useMemo(
    () => new Map(data.sessions.map((session) => [session.id, session])),
    [data.sessions],
  );

  const rows = useMemo(
    () => buildMemoReviewRows(rangeDirectionEvents, pairMap, sessionMap),
    [pairMap, rangeDirectionEvents, sessionMap],
  );

  const columns = useMemo<ColumnDef<MemoReviewLogRow, unknown>[]>(
    () => [
      {
        accessorKey: "timestamp",
        header: "Timestamp",
        size: 155,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatDateTime(row.original.timestamp)}
          </span>
        ),
      },
      {
        id: "pair",
        accessorFn: (row) => `${row.pairId} ${row.pairWord ?? ""}`.trim(),
        header: "Pair",
        size: 140,
        cell: ({ row }) => (
          <span className="block truncate">
            <span className="font-mono font-medium">{row.original.pairId}</span>
            {row.original.pairWord && (
              <span className="ml-2 text-muted-foreground">
                {row.original.pairWord}
              </span>
            )}
          </span>
        ),
      },
      {
        id: "mode",
        accessorFn: (row) => row.mode,
        header: "Direction",
        size: 110,
        cell: ({ row }) => (
          <span className="text-xs">
            {row.original.mode === "pair-to-word"
              ? "Pair → Word"
              : "Word → Pair"}
          </span>
        ),
      },
      {
        id: "wordSnapshot",
        accessorFn: (row) => row.wordSnapshot ?? "",
        header: "Word snapshot",
        size: 140,
        cell: ({ row }) => (
          <span
            className={cn(
              "block truncate",
              !row.original.wordSnapshot && "text-muted-foreground",
            )}
          >
            {row.original.wordSnapshot ?? NOT_CAPTURED}
          </span>
        ),
      },
      {
        id: "answer",
        accessorFn: (row) => row.answer ?? "",
        header: "Typed answer",
        size: 140,
        cell: ({ row }) => (
          <span
            className={cn(
              "block truncate font-mono",
              !row.original.answer && "text-muted-foreground",
            )}
          >
            {row.original.answer ?? NOT_CAPTURED}
          </span>
        ),
      },
      {
        accessorKey: "source",
        header: "Source",
        size: 90,
        cell: ({ row }) => (
          <span className="text-xs">{row.original.source}</span>
        ),
      },
      {
        id: "result",
        accessorFn: (row) => (row.correct ? "correct" : "incorrect"),
        header: "Result",
        size: 100,
        cell: ({ row }) => (
          <span
            className={cn(
              "font-medium",
              row.original.correct
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400",
            )}
          >
            {row.original.correct ? "Correct" : "Incorrect"}
          </span>
        ),
      },
      {
        id: "elapsedMs",
        accessorFn: (row) => row.elapsedMs,
        header: "Latency",
        size: 115,
        cell: ({ row }) => (
          <span
            className={cn(
              "tabular-nums",
              row.original.elapsedMs === null && "text-muted-foreground",
            )}
          >
            {formatMemoLatency(row.original.elapsedMs)}
          </span>
        ),
      },
      {
        id: "intervalBefore",
        accessorFn: (row) => row.intervalBefore,
        header: "Interval before",
        size: 130,
        cell: ({ row }) => (
          <span
            className={cn(
              "tabular-nums",
              row.original.intervalBefore === null && "text-muted-foreground",
            )}
          >
            {formatMemoInterval(row.original.intervalBefore)}
          </span>
        ),
      },
    ],
    [],
  );

  const exportColumns = useMemo<CsvColumn<MemoReviewLogRow>[]>(
    () => [
      {
        header: "Timestamp",
        accessor: (row) => new Date(row.timestamp).toISOString(),
      },
      { header: "Pair", accessor: (row) => row.pairId },
      {
        header: "Direction",
        accessor: (row) =>
          row.mode === "pair-to-word" ? "pair-to-word" : "word-to-pair",
      },
      { header: "Word snapshot", accessor: (row) => row.wordSnapshot ?? "" },
      { header: "Typed answer", accessor: (row) => row.answer ?? "" },
      { header: "Source", accessor: (row) => row.source },
      { header: "Result", accessor: (row) => (row.correct ? "correct" : "incorrect") },
      {
        header: "Latency (ms)",
        accessor: (row) => row.elapsedMs ?? "",
      },
      {
        header: "Interval before (days)",
        accessor: (row) => row.intervalBefore ?? "",
      },
    ],
    [],
  );

  const activePairId = activeFilters.pairId;

  if (data.memoPairs.length === 0) {
    return (
      <ChartCard
        title="Memo review log"
        description="Create memo pairs and record reviews to inspect the log."
      >
        <EmptyStateWithTrainerLink
          message="Memo reviews will appear here after training."
          icon={Brain}
          to="/memo/train"
          actionLabel="Open memo trainer"
        />
      </ChartCard>
    );
  }

  return (
    <ChartCard
      title="Memo review log"
      description={`Every ${direction === "pair-to-word" ? "Pair → Word" : "Word → Pair"} review in the current range and global filters. Missing legacy capture fields show “Not captured”.`}
      sampleCount={rows.length}
    >
      <StatsDataTable
        data={rows}
        columns={columns}
        initialSorting={[{ id: "timestamp", desc: true }]}
        emptyMessage="No memo reviews match these filters."
        tableHeight="h-[460px]"
        exportConfig={{
          filename: "memo-review-log",
          columns: exportColumns,
        }}
        toolbar={
          activePairId ? (
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 items-center gap-1 rounded-full border bg-muted/50 px-2.5 text-xs">
                Pair: <span className="font-mono font-semibold">{activePairId}</span>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onClearPair}
                aria-label={`Clear pair filter ${activePairId}`}
              >
                <X />
                Clear pair
              </Button>
            </div>
          ) : null
        }
      />
    </ChartCard>
  );
}
