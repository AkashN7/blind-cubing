import type { ColumnDef } from "@tanstack/react-table";
import { Activity, Clock3, History, Timer } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { FilterBuilder } from "@/components/FilterBuilder";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Solve, TimerMode } from "@/db/database";
import {
  STATS_TIMER_SESSION_FILTERS,
  STATS_TIMER_SOLVE_FILTERS,
  type ActiveFilter,
} from "@/lib/filters/filter-definitions";
import {
  formatDateShort,
  formatDateTime,
  formatPercent,
  percentChange,
} from "@/lib/stats/format";
import {
  filterByRange,
  filterByWindow,
  previousTimeWindow,
  type StatsRange,
} from "@/lib/stats/time-range";
import {
  buildTimerActivity,
  buildTimerAttemptSeries,
  buildTimerDistribution,
  buildTimerSessionSummaries,
  buildTimerSolveRows,
  buildTimerSplitSeries,
  calculateTimerTrendPercent,
  classifyTimerMode,
  summarizeTimerMode,
  type TimerSessionSummary,
  type TimerSolveRow,
} from "@/lib/stats/timer-analytics";
import {
  filterTimerSessionRows,
  filterTimerSolveRows,
} from "@/lib/stats/stats-filters";
import type { CsvColumn } from "@/lib/stats/csv-export";
import { formatDuration } from "@/lib/timer/solve-stats";
import { cn } from "@/lib/utils";
import { TimerSolveDetailsDialog } from "@/pages/timer/TimerSolveDetailsDialog";
import type { StatsData } from "./stats-data";
import {
  ChartCard,
  EmptyChart,
  EmptyStateWithTrainerLink,
  METRIC_TOOLTIPS,
  MetricCard,
  SectionHeading,
} from "./StatsUi";
import { StatsDataTable } from "./StatsDataTable";
import {
  TimerActivityChart,
  TimerAttemptChart,
  TimerDistributionChart,
  TimerSplitChart,
} from "./StatsCharts";

function formatMs(value: number | null): string {
  return value === null ? "--" : formatDuration(value);
}

export function TimerTab({
  data,
  range,
  now,
}: {
  data: StatsData;
  range: StatsRange;
  now: number;
}) {
  const [mode, setMode] = useState<TimerMode>("single");
  const [sessionId, setSessionId] = useState<string>("all");
  const [sessionFilters, setSessionFilters] = useState<ActiveFilter[]>([]);
  const [solveFilters, setSolveFilters] = useState<ActiveFilter[]>([]);
  const [selectedSolve, setSelectedSolve] = useState<Solve | null>(null);

  const timerSessions = useMemo(
    () =>
      [...data.sessions]
        .filter((session) => session.trainerType === "timer")
        .sort(
          (left, right) =>
            left.createdAt - right.createdAt ||
            left.id.localeCompare(right.id),
        ),
    [data.sessions],
  );
  const selectedSession =
    sessionId === "all"
      ? null
      : timerSessions.find((session) => session.id === sessionId) ?? null;
  const sessionSelection = selectedSession?.id ?? "all";

  const rangeSolves = useMemo(
    () => filterByRange(data.timerSolves, range, now),
    [data.timerSolves, now, range],
  );
  const previousWindow = previousTimeWindow(range, now);
  const previousSolves = previousWindow
    ? filterByWindow(data.timerSolves, previousWindow)
    : [];
  const sessionSolves = selectedSession
    ? data.timerSolves.filter(
        (solve) => solve.sessionId === selectedSession.id,
      )
    : data.timerSolves;
  const sessionRangeSolves = selectedSession
    ? rangeSolves.filter((solve) => solve.sessionId === selectedSession.id)
    : rangeSolves;
  const sessionPreviousSolves = selectedSession
    ? previousSolves.filter(
        (solve) => solve.sessionId === selectedSession.id,
      )
    : previousSolves;
  const modeSolves = sessionRangeSolves.filter(
    (solve) => classifyTimerMode(solve) === mode,
  );
  const previousModeSolves = sessionPreviousSolves.filter(
    (solve) => classifyTimerMode(solve) === mode,
  );
  const modeRangeSolves = rangeSolves.filter(
    (solve) => classifyTimerMode(solve) === mode,
  );
  const summary = summarizeTimerMode(modeSolves);
  const previous = summarizeTimerMode(previousModeSolves);
  const attempts = buildTimerAttemptSeries(modeSolves);
  const distribution = buildTimerDistribution(modeSolves);
  const activity = buildTimerActivity(sessionSolves, mode, range, now);
  const splitPoints =
    mode === "multi" ? buildTimerSplitSeries(modeSolves) : [];
  const sessions = buildTimerSessionSummaries(modeRangeSolves, data.sessions);
  const rows = buildTimerSolveRows(modeSolves, data.sessions);
  const filteredSessions = filterTimerSessionRows(sessions, sessionFilters);
  const filteredRows = filterTimerSolveRows(rows, solveFilters);
  const trend = calculateTimerTrendPercent(modeSolves);
  const consistency =
    summary.averageMs && summary.standardDeviationMs !== null
      ? summary.standardDeviationMs / summary.averageMs
      : null;

  const singleCount = sessionRangeSolves.filter(
    (solve) => classifyTimerMode(solve) === "single",
  ).length;
  const multiCount = sessionRangeSolves.filter(
    (solve) => classifyTimerMode(solve) === "multi",
  ).length;

  const sessionColumns = useMemo<ColumnDef<TimerSessionSummary, unknown>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Session",
        cell: ({ row }) => (
          <span className="font-medium truncate block" title={row.original.name}>
            {row.original.name}
          </span>
        ),
      },
      {
        accessorKey: "count",
        header: "Solves",
        size: 80,
        cell: ({ row }) => <span className="tabular-nums">{row.original.count}</span>,
      },
      {
        accessorKey: "bestMs",
        header: "Best",
        size: 100,
        cell: ({ row }) => <span className="tabular-nums">{formatMs(row.original.bestMs)}</span>,
      },
      {
        accessorKey: "averageMs",
        header: "Mean",
        size: 100,
        cell: ({ row }) => <span className="tabular-nums">{formatMs(row.original.averageMs)}</span>,
      },
      {
        accessorKey: "ao12Ms",
        header: "Ao12",
        size: 100,
        cell: ({ row }) => <span className="tabular-nums">{formatMs(row.original.ao12Ms)}</span>,
      },
      {
        accessorKey: "dnfRate",
        header: "DNF",
        size: 80,
        cell: ({ row }) => <span className="tabular-nums">{formatPercent(row.original.dnfRate)}</span>,
      },
      {
        accessorKey: "lastAt",
        header: "Last solve",
        size: 120,
        cell: ({ row }) => <span className="tabular-nums">{formatDateShort(row.original.lastAt)}</span>,
      },
    ],
    [],
  );

  const solveColumns = useMemo<ColumnDef<TimerSolveRow, unknown>[]>(() => {
    const cols: ColumnDef<TimerSolveRow, unknown>[] = [
      {
        accessorKey: "timestamp",
        header: "Date",
        size: 140,
        cell: ({ row }) => <span className="tabular-nums">{formatDateTime(row.original.timestamp)}</span>,
      },
      {
        accessorKey: "effectiveMs",
        header: "Time",
        size: 120,
        cell: ({ row }) => {
          const penalty = row.original.solve.penalty;
          return (
            <span
              className={cn(
                "font-mono font-medium",
                row.original.dnf && "text-rose-600 dark:text-rose-400",
                penalty === "+2" && "text-amber-600 dark:text-amber-400",
              )}
            >
              {row.original.dnf
                ? "DNF"
                : penalty === "+2"
                  ? `${formatDuration(row.original.effectiveMs)} (+2)`
                  : formatDuration(row.original.effectiveMs)}
            </span>
          );
        },
      },
    ];

    if (mode === "multi") {
      cols.push(
        {
          accessorKey: "memoTimeMs",
          header: "Memo",
          size: 100,
          cell: ({ row }) => (
            <span className="font-mono text-xs">
              {row.original.memoTimeMs
                ? formatDuration(row.original.memoTimeMs)
                : "--"}
            </span>
          ),
        },
        {
          accessorKey: "execTimeMs",
          header: "Execution",
          size: 100,
          cell: ({ row }) => (
            <span className="font-mono text-xs">
              {row.original.execTimeMs
                ? formatDuration(row.original.execTimeMs)
                : "--"}
            </span>
          ),
        },
      );
    }

    cols.push(
      {
        accessorKey: "sessionName",
        header: "Session",
        cell: ({ row }) => (
          <span className="truncate block" title={row.original.sessionName}>
            {row.original.sessionName}
          </span>
        ),
      },
      {
        id: "actions",
        header: "",
        size: 60,
        enableSorting: false,
        cell: ({ row }) => (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setSelectedSolve(row.original.solve)}
          >
            View
          </Button>
        ),
      },
    );

    return cols;
  }, [mode]);

  const solveExportColumns = useMemo<CsvColumn<TimerSolveRow>[]>(() => {
    const cols: CsvColumn<TimerSolveRow>[] = [
      {
        header: "Date",
        accessor: (row) => new Date(row.timestamp).toISOString(),
      },
      {
        header: "Time (ms)",
        accessor: (row) => (row.dnf ? "DNF" : row.effectiveMs),
      },
      { header: "Penalty", accessor: (row) => row.solve.penalty },
    ];

    if (mode === "multi") {
      cols.push(
        { header: "Memo (ms)", accessor: (row) => row.memoTimeMs ?? "" },
        {
          header: "Execution (ms)",
          accessor: (row) => row.execTimeMs ?? "",
        },
      );
    }

    cols.push(
      { header: "Session", accessor: (row) => row.sessionName },
      { header: "Mode", accessor: (row) => row.mode },
    );
    return cols;
  }, [mode]);

  const sessionExportColumns = useMemo<
    CsvColumn<TimerSessionSummary>[]
  >(
    () => [
      { header: "Session", accessor: (row) => row.name },
      { header: "Solves", accessor: (row) => row.count },
      { header: "Best (ms)", accessor: (row) => row.bestMs ?? "" },
      { header: "Mean (ms)", accessor: (row) => row.averageMs ?? "" },
      { header: "Ao12 (ms)", accessor: (row) => row.ao12Ms ?? "" },
      {
        header: "DNF rate",
        accessor: (row) => formatPercent(row.dnfRate, 1),
      },
      {
        header: "Last solve",
        accessor: (row) => new Date(row.lastAt).toISOString(),
      },
    ],
    [],
  );

  if (data.timerSolves.length === 0) {
    return (
      <ChartCard
        title="No timer solves yet"
        description="Record a timed solve to unlock timer analytics."
      >
        <EmptyStateWithTrainerLink
          message="Timer statistics will appear after your first solve."
          icon={Timer}
          to="/timer"
          actionLabel="Open timer"
        />
      </ChartCard>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs value={mode} onValueChange={(value) => setMode(value as TimerMode)}>
          <TabsList>
            <TabsTrigger value="single">
              Single-phase ({singleCount})
            </TabsTrigger>
            <TabsTrigger value="multi">
              Memo / execution ({multiCount})
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex items-center gap-2">
          <label
            htmlFor="timer-stats-session"
            className="text-xs font-medium uppercase tracking-wide text-muted-foreground"
          >
            Session
          </label>
          <Select
            value={sessionSelection}
            onValueChange={(value) => setSessionId(value)}
          >
            <SelectTrigger id="timer-stats-session" className="w-48 sm:w-56 h-8 text-xs">
              <SelectValue placeholder="All sessions" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sessions</SelectItem>
              {timerSessions.map((session) => (
                <SelectItem key={session.id} value={session.id}>
                  {session.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {selectedSession && (
        <p className="text-xs text-muted-foreground">
          Showing stats for session "{selectedSession.name}" in the{" "}
          {selectedSession.trainerType === "timer" ? "Timer" : ""} section.
        </p>
      )}

      {modeSolves.length === 0 ? (
        <ChartCard
          title={
            mode === "single"
              ? "No single-phase solves in this range"
              : "No memo / execution solves in this range"
          }
          description="Choose another time range or record a solve in this mode."
        >
          <EmptyStateWithTrainerLink
            message="This mode has no attempts in the selected range."
            icon={Timer}
            to="/timer"
            actionLabel="Open timer"
          />
        </ChartCard>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Attempts"
              value={String(summary.totalCount)}
              delta={percentChange(summary.totalCount, previous.totalCount)}
              deltaLabel="vs previous period"
              sampleCount={summary.totalCount}
              icon={Activity}
              hint={`${summary.count} valid · ${summary.dnfCount} DNF`}
            />
            <MetricCard
              label="Best"
              value={formatMs(summary.bestMs)}
              delta={percentChange(summary.bestMs, previous.bestMs)}
              deltaLabel="vs previous period"
              lowerIsBetter
              icon={Timer}
            />
            <MetricCard
              label="Mean"
              value={formatMs(summary.averageMs)}
              delta={percentChange(summary.averageMs, previous.averageMs)}
              deltaLabel="vs previous period"
              lowerIsBetter
              icon={Clock3}
              hint={`Median ${formatMs(summary.medianMs)}`}
            />
            <MetricCard
              label="Recent trend"
              value={
                trend === null
                  ? "--"
                  : `${Math.abs(trend).toFixed(1)}% ${trend <= 0 ? "faster" : "slower"}`
              }
              icon={History}
              hint="Last 12 vs prior 12"
            />
            <MetricCard
              label="Ao5"
              value={formatMs(summary.ao5Ms)}
              delta={percentChange(summary.ao5Ms, previous.ao5Ms)}
              deltaLabel="vs previous period"
              lowerIsBetter
              sampleCount={summary.count}
              metricKey="ao5"
            />
            <MetricCard
              label="Ao12"
              value={formatMs(summary.ao12Ms)}
              delta={percentChange(summary.ao12Ms, previous.ao12Ms)}
              deltaLabel="vs previous period"
              lowerIsBetter
              sampleCount={summary.count}
              metricKey="ao12"
            />
            <MetricCard
              label="Ao100"
              value={formatMs(summary.ao100Ms)}
              delta={percentChange(summary.ao100Ms, previous.ao100Ms)}
              deltaLabel="vs previous period"
              lowerIsBetter
              sampleCount={summary.count}
              metricKey="ao100"
            />
            <MetricCard
              label="Consistency"
              value={formatPercent(consistency)}
              tooltip={METRIC_TOOLTIPS.cv}
              sampleCount={summary.count}
              hint={`DNF rate ${formatPercent(summary.dnfRate)}`}
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <ChartCard
              title="Attempt progression"
              description="Raw times with a 12-solve mean and rolling Ao12. DNFs leave gaps."
              className="xl:col-span-2"
            >
              <TimerAttemptChart points={attempts} />
            </ChartCard>
            <ChartCard
              title="Time distribution"
              description="Valid solves, +2 included."
            >
              <TimerDistributionChart bins={distribution} />
            </ChartCard>
          </div>

          {mode === "multi" && (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <MetricCard
                  label="Memo average"
                  value={formatMs(summary.averageMemoMs)}
                  hint={`${summary.splitCount} split solves`}
                />
                <MetricCard
                  label="Execution average"
                  value={formatMs(summary.averageExecMs)}
                  hint="Excludes DNFs"
                />
                <MetricCard
                  label="Memo share"
                  value={formatPercent(summary.memoShare)}
                  tooltip="Share of total split time spent memorizing on multi-phase solves."
                  hint="Of total split time"
                />
                <MetricCard
                  label="Split consistency"
                  value={formatPercent(consistency)}
                  tooltip={METRIC_TOOLTIPS.cv}
                  sampleCount={summary.splitCount}
                  hint={`DNF rate ${formatPercent(summary.dnfRate)}`}
                />
              </div>
              <ChartCard
                title="Memo vs execution"
                description="Valid split solves in chronological order."
              >
                {splitPoints.length > 0 ? (
                  <TimerSplitChart points={splitPoints} />
                ) : (
                  <EmptyChart
                    message="No valid memo / execution splits in this range."
                    icon={History}
                  />
                )}
              </ChartCard>
            </>
          )}

          <Separator className="my-6" />

          <SectionHeading
            title="Session overview"
            description="All sessions are shown regardless of the session filter above."
          />

          <div className="grid gap-4 xl:grid-cols-3">
            <ChartCard
              title="Solve volume"
              description="Attempts completed per period."
              className="xl:col-span-2"
            >
              <TimerActivityChart points={activity.points} />
            </ChartCard>
            <ChartCard
              title="Session totals"
              description="All sessions with attempts in this mode and range."
            >
              <div className="h-60 overflow-y-auto space-y-1 pr-1">
                {sessions.length > 0 ? (
                  sessions.slice(0, 5).map((session) => (
                    <div
                      key={session.id}
                      className="flex items-center justify-between gap-3 border-b py-2 text-sm last:border-0"
                    >
                      <span className="truncate" title={session.name}>{session.name}</span>
                      <span className="shrink-0 text-muted-foreground tabular-nums">
                        {session.count} · {formatMs(session.averageMs)}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="flex h-full items-center justify-center">
                    <p className="text-center text-sm text-muted-foreground">
                      No sessions in this range.
                    </p>
                  </div>
                )}
              </div>
            </ChartCard>
          </div>

          <ChartCard
            title="Session breakdown"
            description="All sessions with attempts in this mode and range. Filter sessions by name."
          >
            <StatsDataTable
              data={filteredSessions}
              columns={sessionColumns}
              initialSorting={[{ id: "lastAt", desc: true }]}
              emptyMessage="No sessions in this range."
              tableHeight="h-[400px]"
              totalCount={sessions.length}
              exportConfig={{
                filename: `timer-sessions-${mode}`,
                columns: sessionExportColumns,
              }}
              toolbar={
                <FilterBuilder
                  availableFilters={STATS_TIMER_SESSION_FILTERS}
                  value={sessionFilters}
                  onChange={setSessionFilters}
                  placeholder="Add filter"
                />
              }
            />
          </ChartCard>

          <ChartCard
            title="Solve history"
            description={
              mode === "multi"
                ? "All memo and execution split attempts, newest first."
                : "All single-phase attempts, newest first."
            }
          >
            <StatsDataTable
              data={filteredRows}
              columns={solveColumns}
              initialSorting={[{ id: "timestamp", desc: true }]}
              emptyMessage="No solves in this range."
              tableHeight="h-[400px]"
              totalCount={rows.length}
              exportConfig={{
                filename: `timer-solve-history-${mode}`,
                columns: solveExportColumns,
              }}
              onRowClick={(row) => setSelectedSolve(row.solve)}
              toolbar={
                <FilterBuilder
                  availableFilters={STATS_TIMER_SOLVE_FILTERS}
                  value={solveFilters}
                  onChange={setSolveFilters}
                  placeholder="Add filter"
                />
              }
            />
          </ChartCard>
        </>
      )}

      <TimerSolveDetailsDialog
        solve={selectedSolve}
        onClose={() => setSelectedSolve(null)}
        readOnly
      />
    </div>
  );
}
