import type { ColumnDef } from "@tanstack/react-table";
import { Activity, CheckCircle2, Clock3, Layers3 } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { CubieAttempt, PieceType } from "@/db/database";
import { CUBIE_TRAINING_MODE_LABELS } from "@/lib/cube/cubie-trainer";
import {
  SPEFFZ_LETTERS,
  formatStickerLabel,
  parseSpeffzLetter,
} from "@/lib/cube/speffz";
import type { CsvColumn } from "@/lib/stats/csv-export";
import {
  recommendWeakCubieLetters,
  summarizeCubieAttempts,
  type CubieConfusionCell,
  type CubieLatencyStats,
  type CubieLetterStats,
} from "@/lib/stats/cubie-analytics";
import { formatCount, formatDateTime, formatPercent } from "@/lib/stats/format";
import type { StatsFilterState } from "@/lib/stats/global-filters";
import {
  MIN_PAIR_ATTEMPTS_DEFAULT,
  MIN_RETENTION_BUCKET_N,
} from "@/lib/stats/sample-size";
import { filterByRange, type StatsRange } from "@/lib/stats/time-range";
import { formatDuration } from "@/lib/timer/solve-stats";
import { cn } from "@/lib/utils";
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

const LETTER_METRICS = [
  { value: "accuracy", label: "Accuracy" },
  { value: "latency", label: "Latency" },
] as const;

type LetterMetric = (typeof LETTER_METRICS)[number]["value"];

const PIECE_TYPE_LABELS: Record<PieceType, string> = {
  edge: "Edge",
  corner: "Corner",
};

const TOP_CONFUSION_LIMIT = 5;
const WEAK_LETTER_LIMIT = 8;

const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 10 };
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

interface CubieTabProps {
  data: StatsData;
  range: StatsRange;
  now: number;
  filters?: StatsFilterState;
  onUpdateFilters?: (next: StatsFilterState) => void;
}

interface PieceSplitRow {
  key: PieceType;
  label: string;
  stats: CubieLatencyStats;
}

function formatDurationOrDash(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "--";
  return formatDuration(ms);
}

function attemptModeLabel(mode: CubieAttempt["mode"]): string {
  if (mode === "edge") return CUBIE_TRAINING_MODE_LABELS.edges;
  if (mode === "corner") return CUBIE_TRAINING_MODE_LABELS.corners;
  return CUBIE_TRAINING_MODE_LABELS.both;
}

function stickerLabel(pieceType: PieceType, raw: string): string {
  const letter = parseSpeffzLetter(raw);
  if (!letter) return raw.trim() || "—";
  return formatStickerLabel(pieceType, letter);
}

function percentAxisFormatter(value: unknown): string {
  return `${Math.round(Number(value) * 100)}%`;
}

function latencyAxisFormatter(value: unknown): string {
  const ms = Number(value);
  return Number.isFinite(ms) ? formatDuration(ms) : "--";
}

function accuracyTone(accuracy: number): "success" | "warning" | "danger" {
  if (accuracy >= 0.8) return "success";
  if (accuracy >= 0.6) return "warning";
  return "danger";
}

function confusionCellLabel(cell: CubieConfusionCell): string {
  const count = formatCount(cell.count);
  const rate = formatPercent(cell.rate, 1);
  if (cell.userAnswer === cell.correctAnswer) {
    return `Correct ${cell.correctAnswer}: ${count} attempts, ${rate} of ${cell.correctAnswer} checks`;
  }
  return `Answered ${cell.userAnswer} for correct ${cell.correctAnswer}: ${count} attempts, ${rate} of ${cell.correctAnswer} checks`;
}

function LetterPerformanceChart({
  rows,
  metric,
}: {
  rows: CubieLetterStats[];
  metric: LetterMetric;
}) {
  const dataKey = metric === "accuracy" ? "accuracy" : "medianElapsedMs";
  const attempted = rows.filter((row) => row.attempts > 0);
  const summary =
    attempted.length === 0
      ? "no checks recorded"
      : attempted
          .map((row) =>
            metric === "accuracy"
              ? `${row.letter} ${formatPercent(row.accuracy, 0)}`
              : `${row.letter} ${formatDurationOrDash(row.medianElapsedMs)}`,
          )
          .join(", ");
  const label = `24-letter ${metric === "accuracy" ? "accuracy" : "median latency"} bar chart: ${summary}`;
  const valueFormatter =
    metric === "accuracy"
      ? (value: unknown) => formatPercent(Number(value), 1)
      : (value: unknown) => {
          const ms = Number(value);
          return Number.isFinite(ms) ? formatDuration(ms) : "--";
        };

  return (
    <div className="h-64 w-full" role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={rows}
          margin={{ top: 8, right: 8, left: -6, bottom: 0 }}
        >
          <CartesianGrid vertical={false} stroke={GRID_STROKE} />
          <XAxis dataKey="letter" tick={AXIS_TICK} interval={0} />
          <YAxis
            domain={metric === "accuracy" ? [0, 1] : ["auto", "auto"]}
            tick={AXIS_TICK}
            tickFormatter={
              metric === "accuracy" ? percentAxisFormatter : latencyAxisFormatter
            }
            width={metric === "accuracy" ? 40 : 52}
          />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            itemStyle={TOOLTIP_ITEM_STYLE}
            labelStyle={TOOLTIP_LABEL_STYLE}
            labelFormatter={(value) => `Letter ${String(value)}`}
            formatter={valueFormatter}
          />
          <Bar
            dataKey={dataKey}
            name={metric === "accuracy" ? "Accuracy" : "Median latency"}
            fill={metric === "accuracy" ? "var(--chart-2)" : "var(--chart-1)"}
            radius={[2, 2, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CubieTab({ data, range, now }: CubieTabProps) {
  const [letterMetric, setLetterMetric] = useState<LetterMetric>("accuracy");

  const effectiveRange = data.primaryWindow ?? range;

  const rangeAttempts = useMemo(
    () => filterByRange(data.cubieAttempts, effectiveRange, now),
    [data.cubieAttempts, effectiveRange, now],
  );

  const summary = useMemo(
    () => summarizeCubieAttempts(rangeAttempts),
    [rangeAttempts],
  );

  const compareAttempts = useMemo(() => {
    if (data.compareData) {
      if (data.compareData.sessionId) return undefined;
      return data.compareData.cubieAttempts;
    }
    if (data.compareWindow) {
      return filterByRange(data.cubieAttempts, data.compareWindow, now);
    }
    return undefined;
  }, [data.compareData, data.compareWindow, data.cubieAttempts, now]);

  const compareSummary = useMemo(
    () => (compareAttempts ? summarizeCubieAttempts(compareAttempts) : null),
    [compareAttempts],
  );

  const compareLabel = data.compareData?.label ?? "Baseline";
  const collectionCompare = Boolean(data.compareData?.sessionId);

  const letterTableData = useMemo<ChartTableData<CubieLetterStats>>(
    () => ({
      columns: [
        { header: "Letter", accessor: (row) => row.letter },
        { header: "Checks", accessor: (row) => formatCount(row.attempts) },
        { header: "Correct", accessor: (row) => formatCount(row.correct) },
        { header: "Accuracy", accessor: (row) => formatPercent(row.accuracy, 1) },
        {
          header: "Median latency",
          accessor: (row) => formatDurationOrDash(row.medianElapsedMs),
        },
        {
          header: "P90 latency",
          accessor: (row) => formatDurationOrDash(row.p90ElapsedMs),
        },
      ],
      rows: summary.letterStats,
    }),
    [summary.letterStats],
  );

  const pieceSplitRows = useMemo<PieceSplitRow[]>(
    () => [
      { key: "edge", label: "Edge", stats: summary.edge },
      { key: "corner", label: "Corner", stats: summary.corner },
    ],
    [summary.edge, summary.corner],
  );

  const topConfusions = useMemo(
    () =>
      summary.confusionMatrix.cells
        .flat()
        .filter(
          (cell) => cell.userAnswer !== cell.correctAnswer && cell.count > 0,
        )
        .sort(
          (left, right) =>
            right.count - left.count ||
            (right.rate ?? 0) - (left.rate ?? 0) ||
            left.correctAnswer.localeCompare(right.correctAnswer) ||
            left.userAnswer.localeCompare(right.userAnswer),
        )
        .slice(0, TOP_CONFUSION_LIMIT),
    [summary.confusionMatrix.cells],
  );

  const topConfusionKeys = useMemo(
    () =>
      new Set(
        topConfusions.map(
          (cell) => `${cell.userAnswer}|${cell.correctAnswer}`,
        ),
      ),
    [topConfusions],
  );

  const weakLetterRecommendations = useMemo(
    () => recommendWeakCubieLetters(summary.letterStats, MIN_PAIR_ATTEMPTS_DEFAULT),
    [summary.letterStats],
  );

  const logColumns = useMemo<ColumnDef<CubieAttempt, unknown>[]>(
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
        accessorKey: "mode",
        header: "Mode",
        size: 100,
        cell: ({ row }) => (
          <span className="text-xs">
            {attemptModeLabel(row.original.mode)}
          </span>
        ),
      },
      {
        accessorKey: "pieceType",
        header: "Piece",
        size: 95,
        cell: ({ row }) => (
          <span className="text-xs">
            {PIECE_TYPE_LABELS[row.original.pieceType]}
          </span>
        ),
      },
      {
        accessorKey: "markedSticker",
        header: "Marked sticker",
        size: 145,
        cell: ({ row }) => (
          <span className="text-xs">
            {stickerLabel(row.original.pieceType, row.original.markedSticker)}
          </span>
        ),
      },
      {
        accessorKey: "correctAnswer",
        header: "Correct",
        size: 130,
        cell: ({ row }) => (
          <span className="text-xs">
            {stickerLabel(row.original.pieceType, row.original.correctAnswer)}
          </span>
        ),
      },
      {
        accessorKey: "userAnswer",
        header: "Your answer",
        size: 130,
        cell: ({ row }) => (
          <span className="text-xs">
            {stickerLabel(row.original.pieceType, row.original.userAnswer)}
          </span>
        ),
      },
      {
        id: "result",
        accessorFn: (row) => (row.correct ? 1 : 0),
        header: "Result",
        size: 100,
        cell: ({ row }) => (
          <Badge tone={row.original.correct ? "success" : "danger"}>
            {row.original.correct ? "Correct" : "Incorrect"}
          </Badge>
        ),
      },
      {
        id: "elapsedMs",
        accessorFn: (row) => row.elapsedMs ?? -1,
        header: "Latency",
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
    ],
    [],
  );

  const logExportColumns = useMemo<CsvColumn<CubieAttempt>[]>(
    () => [
      {
        header: "Date",
        accessor: (row) => new Date(row.timestamp).toISOString(),
      },
      { header: "Mode", accessor: (row) => attemptModeLabel(row.mode) },
      { header: "Piece", accessor: (row) => PIECE_TYPE_LABELS[row.pieceType] },
      {
        header: "Marked sticker",
        accessor: (row) => stickerLabel(row.pieceType, row.markedSticker),
      },
      {
        header: "Correct answer",
        accessor: (row) => stickerLabel(row.pieceType, row.correctAnswer),
      },
      {
        header: "Your answer",
        accessor: (row) => stickerLabel(row.pieceType, row.userAnswer),
      },
      {
        header: "Correct",
        accessor: (row) => (row.correct ? "yes" : "no"),
      },
      { header: "Latency (ms)", accessor: (row) => row.elapsedMs ?? "" },
    ],
    [],
  );

  if (
    rangeAttempts.length === 0 &&
    (!compareAttempts || compareAttempts.length === 0)
  ) {
    return (
      <ChartCard
        title="No cubie checks yet"
        description="Complete a cubie recognition check in the cubie trainer to unlock cubie analytics."
      >
        <EmptyStateWithTrainerLink
          message="Per-letter accuracy, latency, and confusion patterns will appear after your first cubie check."
          icon={Layers3}
          to="/cubie-trainer"
          actionLabel="Open cubie trainer"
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
          Collection compare does not include cubie checks because cubie
          attempts are not linked to a collection.
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total checks"
          value={formatCount(summary.total)}
          icon={Activity}
          hint={`${formatCount(summary.correctCount)} correct · ${formatCount(
            summary.total - summary.correctCount,
          )} incorrect`}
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
          label="Overall accuracy"
          value={formatPercent(summary.accuracy, 1)}
          icon={CheckCircle2}
          sampleCount={summary.total}
          hint={`${formatCount(summary.correctCount)} of ${formatCount(
            summary.total,
          )} checks correct`}
          compare={
            compareSummary
              ? buildRateCompare(
                  summary.accuracy,
                  compareSummary.accuracy,
                  summary.total,
                  compareSummary.total,
                  { baselineLabel: compareLabel },
                )
              : undefined
          }
        />
        <MetricCard
          label="Edge vs corner accuracy"
          value={`${formatPercent(summary.edge.accuracy, 1)} / ${formatPercent(
            summary.corner.accuracy,
            1,
          )}`}
          icon={Layers3}
          sampleCount={summary.total}
          hint={`Edge / Corner · ${formatCount(
            summary.edge.attempts,
          )} edge, ${formatCount(summary.corner.attempts)} corner checks`}
          compare={
            compareSummary
              ? {
                  baselineValue: `${formatPercent(
                    compareSummary.edge.accuracy,
                    1,
                  )} / ${formatPercent(compareSummary.corner.accuracy, 1)}`,
                  baselineLabel: compareLabel,
                  currentN: summary.total,
                  baselineN: compareSummary.total,
                }
              : undefined
          }
        />
        <MetricCard
          label="Median recognition latency"
          value={formatDurationOrDash(summary.medianElapsedMs)}
          icon={Clock3}
          sampleCount={summary.capturedLatencyCount}
          hint={
            summary.capturedLatencyCount === 0
              ? "No recognition latencies captured"
              : `${formatCount(
                  summary.capturedLatencyCount,
                )} of ${formatCount(summary.total)} checks captured latency`
          }
          compare={
            compareSummary
              ? buildDurationCompare(
                  summary.medianElapsedMs,
                  compareSummary.medianElapsedMs,
                  summary.capturedLatencyCount,
                  compareSummary.capturedLatencyCount,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
        />
      </div>

      <ChartCard
        title="24-letter accuracy & latency"
        description="Recognition accuracy and response time for every letter from A to X. Letters with no checks stay empty."
        sampleCount={summary.total}
        tableData={letterTableData}
        action={
          <div
            role="group"
            aria-label="Letter metric"
            className="inline-flex h-7 items-center rounded-md border bg-muted/50 p-0.5 text-xs"
          >
            {LETTER_METRICS.map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={letterMetric === option.value}
                onClick={() => setLetterMetric(option.value)}
                className={cn(
                  "inline-flex h-6 items-center rounded px-2 font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                  letterMetric === option.value
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        }
      >
        {summary.total === 0 ? (
          <EmptyChart message="No cubie checks in this period." />
        ) : (
          <LetterPerformanceChart
            rows={summary.letterStats}
            metric={letterMetric}
          />
        )}
      </ChartCard>

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          title="Edge vs corner split"
          description="Accuracy and recognition latency split by piece type."
          sampleCount={summary.total}
        >
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[620px] text-left text-xs">
              <caption className="sr-only">
                Edge vs corner recognition split
              </caption>
              <thead className="border-b bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Piece type
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Checks
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Correct
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Accuracy
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Median latency
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    P90 latency
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {pieceSplitRows.map((row) => (
                  <tr key={row.key}>
                    <th scope="row" className="px-3 py-2 font-medium">
                      {row.label}
                    </th>
                    <td className="px-3 py-2 tabular-nums">
                      {formatCount(row.stats.attempts)}
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {formatCount(row.stats.correct)}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span className="w-12 tabular-nums">
                          {formatPercent(row.stats.accuracy, 1)}
                        </span>
                        <ProgressBar
                          value={row.stats.accuracy}
                          className="max-w-28 min-w-16"
                        />
                      </div>
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {formatDurationOrDash(row.stats.medianElapsedMs)}
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {formatDurationOrDash(row.stats.p90ElapsedMs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ChartCard>

        <ChartCard
          title="Weak-letter drill recommendations"
          description={`Letters with at least ${MIN_PAIR_ATTEMPTS_DEFAULT} checks, ranked by low accuracy and slow median recognition.`}
          sampleCount={summary.total}
        >
          {weakLetterRecommendations.length === 0 ? (
            <div
              role="status"
              className="flex h-44 flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-4 text-center"
            >
              <p className="text-sm font-medium">Not enough data yet</p>
              <p className="max-w-sm text-xs text-muted-foreground">
                Each letter needs at least {MIN_PAIR_ATTEMPTS_DEFAULT} checks
                before it can be recommended as a weak-letter drill.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <ol
                className="grid gap-2 sm:grid-cols-2"
                aria-label="Weak letter drill recommendations"
              >
                {weakLetterRecommendations
                  .slice(0, WEAK_LETTER_LIMIT)
                  .map((recommendation, index) => (
                    <li
                      key={recommendation.letter}
                      className="rounded-lg border px-3 py-2"
                    >
                      <div className="flex items-center gap-2 text-xs">
                        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-medium tabular-nums">
                          {index + 1}
                        </span>
                        <span className="font-medium">
                          Letter {recommendation.letter}
                        </span>
                        <Badge
                          tone={accuracyTone(recommendation.accuracy)}
                          className="ml-auto tabular-nums"
                        >
                          {formatPercent(recommendation.accuracy, 1)}
                        </Badge>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {formatCount(recommendation.attempts)} checks ·
                        median{" "}
                        {formatDurationOrDash(recommendation.medianElapsedMs)}
                      </p>
                      <ProgressBar
                        className="mt-1.5"
                        value={recommendation.accuracy}
                      />
                    </li>
                  ))}
              </ol>
              {weakLetterRecommendations.length > WEAK_LETTER_LIMIT && (
                <p className="text-[11px] text-muted-foreground">
                  Showing top {WEAK_LETTER_LIMIT} of{" "}
                  {formatCount(weakLetterRecommendations.length)} weak letters.
                </p>
              )}
            </div>
          )}
        </ChartCard>
      </div>

      <ChartCard
        title="Confusion matrix"
        description="Rows are your answer and columns are the correct letter. Diagonal cells are correct recognitions; off-diagonal cells are confusions."
        sampleCount={summary.confusionMatrix.total}
        minSample={{
          actual: summary.confusionMatrix.total,
          required: MIN_RETENTION_BUCKET_N,
        }}
        minSampleHref="/cubie-trainer"
        minSampleActionLabel="Open cubie trainer"
      >
        <div className="space-y-3">
          {topConfusions.length > 0 ? (
            <div className="space-y-1.5">
              <h3 className="text-xs font-medium">
                Top confused letter pairs
              </h3>
              <ul
                role="list"
                aria-label="Top confused letter pairs"
                className="flex flex-wrap gap-1.5"
              >
                {topConfusions.map((cell) => (
                  <li key={`${cell.userAnswer}-${cell.correctAnswer}`}>
                    <Badge tone="warning" className="gap-1 tabular-nums">
                      <span>
                        Correct {cell.correctAnswer} → answered{" "}
                        {cell.userAnswer}
                      </span>
                      <span>· {formatCount(cell.count)}</span>
                      <span>· {formatPercent(cell.rate, 1)}</span>
                    </Badge>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              No confused letter pairs recorded yet.
            </p>
          )}

          <div className="max-h-[34rem] overflow-auto rounded-lg border">
            <table className="min-w-[44rem] border-collapse text-center text-[10px] tabular-nums">
              <caption className="sr-only">
                Cubie confusion matrix. Rows are your answer, columns are the
                correct letter. Diagonal cells are correct recognitions;
                off-diagonal cells are confusions.
              </caption>
              <thead className="sticky top-0 z-20 bg-muted/95">
                <tr>
                  <th
                    scope="col"
                    className="sticky left-0 z-30 min-w-24 border-b border-r bg-muted/95 px-2 py-1 text-left font-medium"
                  >
                    Answered \ Correct
                  </th>
                  {SPEFFZ_LETTERS.map((letter) => (
                    <th
                      key={letter}
                      scope="col"
                      className="border-b border-r px-1 py-1 font-medium last:border-r-0"
                    >
                      {letter}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {summary.confusionMatrix.cells.map((row) => {
                  const rowLetter = row[0].userAnswer;
                  return (
                    <tr key={rowLetter}>
                      <th
                        scope="row"
                        className="sticky left-0 z-10 border-b border-r bg-muted/95 px-2 py-1 text-left font-medium"
                      >
                        {rowLetter}
                      </th>
                      {row.map((cell) => {
                        const diagonal = cell.userAnswer === cell.correctAnswer;
                        const topConfusion = topConfusionKeys.has(
                          `${cell.userAnswer}|${cell.correctAnswer}`,
                        );
                        const cellStyle =
                          cell.count === 0
                            ? undefined
                            : diagonal
                              ? { backgroundColor: "rgba(16, 185, 129, 0.12)" }
                              : {
                                  backgroundColor: `rgba(225, 29, 72, ${(
                                    0.08 +
                                    0.32 *
                                      Math.min(1, cell.rate ?? 0)
                                  ).toFixed(3)})`,
                                };
                        return (
                          <td
                            key={`${cell.userAnswer}-${cell.correctAnswer}`}
                            aria-label={confusionCellLabel(cell)}
                            title={confusionCellLabel(cell)}
                            data-confusion-cell={`${cell.userAnswer}-${cell.correctAnswer}`}
                            data-top-confusion={
                              topConfusion ? "true" : undefined
                            }
                            style={cellStyle}
                            className={cn(
                              "border-b border-r p-0 text-center align-middle last:border-r-0",
                              diagonal && cell.count > 0 && "font-medium",
                              !diagonal &&
                                cell.count > 0 &&
                                "text-rose-700 dark:text-rose-300",
                              topConfusion &&
                                "border-2 border-rose-500 font-semibold",
                              cell.count === 0 && "text-muted-foreground/60",
                            )}
                          >
                            <span className="flex min-h-6 min-w-5 items-center justify-center px-1 py-0.5">
                              {cell.count > 0 ? formatCount(cell.count) : "—"}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </ChartCard>

      <ChartCard
        title="Cubie attempt log"
        description="Every cubie recognition check in this range with the marked sticker, your answer, and the correct letter."
        sampleCount={rangeAttempts.length}
      >
        <StatsDataTable
          data={rangeAttempts}
          columns={logColumns}
          initialSorting={[{ id: "timestamp", desc: true }]}
          emptyMessage="No cubie checks match these filters."
          tableHeight="h-[420px]"
          minWidth="min-w-[980px]"
          exportConfig={{
            filename: "cubie-attempts",
            columns: logExportColumns,
          }}
        />
      </ChartCard>
    </div>
  );
}
