import { Activity, Clock3, Timer, TrendingUp } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  buildTimerAttemptSeries,
  buildTimerMilestones,
  calculateTimerTrendPercent,
  summarizeTimerMode,
  type TimerAttemptPoint,
  type TimerMilestoneKind,
} from "@/lib/stats/timer-analytics";
import { formatDateShort } from "@/lib/stats/format";
import { buildCountCompare, buildDurationCompare } from "../compare-helpers";
import { Badge, ChartCard, MetricCard } from "../StatsUi";
import {
  TIMER_PROGRESSION_AVERAGES,
  TimerProgressionChart,
  type TimerProgressionAverage,
} from "./SolvesCharts";
import { formatMs, type SolvesSubtabProps } from "./solves-shared";

const MILESTONE_KINDS: readonly TimerMilestoneKind[] = [
  "single",
  "mo3",
  "ao5",
  "ao12",
  "ao50",
  "ao100",
];

const MILESTONE_LABELS: Record<TimerMilestoneKind, string> = {
  single: "Single",
  mo3: "mo3",
  ao5: "ao5",
  ao12: "ao12",
  ao50: "ao50",
  ao100: "ao100",
};

const DEFAULT_VISIBLE_AVERAGES: readonly TimerProgressionAverage[] = [
  "mo3",
  "ao5",
  "ao12",
];

interface PbSummaryRow {
  kind: TimerMilestoneKind;
  label: string;
  valueMs: number;
  timestamp: number;
  solveIndex: number;
  improvements: number;
  gapLabel: string;
}

export function SolvesProgressionSubtab({
  solves,
  compareSolves,
  compareLabel,
}: SolvesSubtabProps) {
  const [visibleAverages, setVisibleAverages] = useState<
    ReadonlySet<TimerProgressionAverage>
  >(() => new Set(DEFAULT_VISIBLE_AVERAGES));

  const attempts = useMemo(() => buildTimerAttemptSeries(solves), [solves]);
  const milestones = useMemo(() => buildTimerMilestones(solves), [solves]);
  const summary = useMemo(() => summarizeTimerMode(solves), [solves]);
  const trend = useMemo(() => calculateTimerTrendPercent(solves), [solves]);

  const compareAttempts = useMemo(
    () => (compareSolves ? buildTimerAttemptSeries(compareSolves) : null),
    [compareSolves],
  );
  const compareSummary = useMemo(
    () => (compareSolves ? summarizeTimerMode(compareSolves) : null),
    [compareSolves],
  );

  const progressTable = useMemo(
    () => ({
      columns: [
        {
          header: "Solve",
          accessor: (row: TimerAttemptPoint & { baselineMedianMs?: number | null }) =>
            `#${row.index}`,
        },
        {
          header: "Date",
          accessor: (row: TimerAttemptPoint & { baselineMedianMs?: number | null }) =>
            formatDateShort(row.timestamp),
        },
        {
          header: "Time",
          accessor: (row: TimerAttemptPoint & { baselineMedianMs?: number | null }) =>
            row.dnf ? "DNF" : formatMs(row.timeMs),
        },
        {
          header: "Rolling median",
          accessor: (row: TimerAttemptPoint & { baselineMedianMs?: number | null }) =>
            formatMs(row.rollingMedianMs),
        },
        ...(compareAttempts
          ? [
              {
                header: "Baseline median",
                accessor: (
                  row: TimerAttemptPoint & { baselineMedianMs?: number | null },
                ) => formatMs(row.baselineMedianMs ?? null),
              },
            ]
          : []),
        {
          header: "mo3",
          accessor: (row: TimerAttemptPoint & { baselineMedianMs?: number | null }) =>
            formatMs(row.mo3Ms),
        },
        {
          header: "ao5",
          accessor: (row: TimerAttemptPoint & { baselineMedianMs?: number | null }) =>
            formatMs(row.ao5Ms),
        },
        {
          header: "ao12",
          accessor: (row: TimerAttemptPoint & { baselineMedianMs?: number | null }) =>
            formatMs(row.ao12Ms),
        },
        {
          header: "ao50",
          accessor: (row: TimerAttemptPoint & { baselineMedianMs?: number | null }) =>
            formatMs(row.ao50Ms),
        },
        {
          header: "ao100",
          accessor: (row: TimerAttemptPoint & { baselineMedianMs?: number | null }) =>
            formatMs(row.ao100Ms),
        },
      ],
      rows: compareAttempts
        ? attempts.map((point, index) => ({
            ...point,
            baselineMedianMs: compareAttempts[index]?.rollingMedianMs ?? null,
          }))
        : attempts,
    }),
    [attempts, compareAttempts],
  );

  const pbSummary = useMemo<PbSummaryRow[]>(() => {
    return MILESTONE_KINDS.flatMap((kind) => {
      const records = milestones.pbHistory.filter(
        (item) => item.kind === kind,
      );
      const latest = records.at(-1);
      if (!latest) return [];
      return [
        {
          kind,
          label: MILESTONE_LABELS[kind],
          valueMs: latest.valueMs,
          timestamp: latest.timestamp,
          solveIndex: latest.solveIndex,
          improvements: records.length,
          gapLabel:
            latest.solvesSinceLastPb === null
              ? "First PB"
              : `${latest.solvesSinceLastPb} solves · ${(
                  latest.daysSinceLastPb ?? 0
                ).toFixed(1)}d`,
        },
      ];
    });
  }, [milestones]);

  const toggleAverage = (average: TimerProgressionAverage) => {
    setVisibleAverages((current) => {
      const next = new Set(current);
      if (next.has(average)) {
        next.delete(average);
      } else {
        next.add(average);
      }
      return next;
    });
  };

  const averageToggles = (
    <div
      role="group"
      aria-label="Rolling averages"
      className="flex flex-wrap items-center gap-1"
    >
      {TIMER_PROGRESSION_AVERAGES.map((average) => {
        const pressed = visibleAverages.has(average);
        return (
          <Button
            key={average}
            type="button"
            variant={pressed ? "secondary" : "outline"}
            size="sm"
            aria-pressed={pressed}
            onClick={() => toggleAverage(average)}
            className="h-7 px-2 text-[11px]"
          >
            {average}
          </Button>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Attempts"
          value={String(summary.totalCount)}
          sampleCount={summary.totalCount}
          hint={`${summary.count} valid · ${summary.dnfCount} DNF`}
          compare={
            compareSummary
              ? buildCountCompare(
                  summary.totalCount,
                  compareSummary.totalCount,
                  summary.totalCount,
                  compareSummary.totalCount,
                  { baselineLabel: compareLabel },
                )
              : undefined
          }
          icon={Activity}
        />
        <MetricCard
          label="Best"
          value={formatMs(summary.bestMs)}
          hint="Fastest valid solve"
          compare={
            compareSummary
              ? buildDurationCompare(
                  summary.bestMs,
                  compareSummary.bestMs,
                  summary.count,
                  compareSummary.count,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
          icon={Timer}
        />
        <MetricCard
          label="Median"
          value={formatMs(summary.medianMs)}
          hint="Middle valid solve time"
          compare={
            compareSummary
              ? buildDurationCompare(
                  summary.medianMs,
                  compareSummary.medianMs,
                  summary.count,
                  compareSummary.count,
                  { baselineLabel: compareLabel, lowerIsBetter: true },
                )
              : undefined
          }
          icon={Clock3}
        />
        <MetricCard
          label="Recent trend"
          value={
            trend === null
              ? "--"
              : `${Math.abs(trend).toFixed(1)}% ${trend <= 0 ? "faster" : "slower"}`
          }
          hint="Last 12 valid vs prior 12"
          icon={TrendingUp}
        />
      </div>

      <ChartCard
        title="Solve progression"
        description={
          compareAttempts
            ? `Raw solve times with rolling median vs ${compareLabel ?? "Baseline"} (nA=${attempts.length} vs nB=${compareAttempts.length}).`
            : "Raw solve times with a 12-solve rolling median, p25–p75 band, optional rolling averages, and PB markers. DNFs leave gaps."
        }
        sampleCount={compareAttempts ? undefined : attempts.length}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {compareAttempts && (
              <Badge tone="neutral" className="tabular-nums">
                nA={attempts.length} vs nB={compareAttempts.length}
              </Badge>
            )}
            {averageToggles}
          </div>
        }
        tableData={progressTable}
        minSample={{ actual: attempts.length, required: 1 }}
        minSampleHref="/timer"
      >
        <TimerProgressionChart
          points={attempts}
          visibleAverages={visibleAverages}
          comparePoints={compareAttempts ?? undefined}
          compareLabel={compareLabel}
        />
      </ChartCard>

      <ChartCard
        title="PB & milestone summary"
        description="Current personal best for each rolling milestone and sub-X achievements."
        sampleCount={solves.length}
      >
        <div className="space-y-4">
          {pbSummary.length > 0 ? (
            <div className="overflow-auto rounded-lg border">
              <table className="w-full text-left text-xs">
                <caption className="sr-only">
                  Personal best summary by milestone
                </caption>
                <thead className="border-b bg-muted/95 text-[11px] uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Milestone
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Best
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Set on
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Solve
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Since previous
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {pbSummary.map((row) => (
                    <tr key={row.kind} className="hover:bg-muted/30">
                      <td className="px-3 py-1.5 font-medium">{row.label}</td>
                      <td className="px-3 py-1.5 font-mono tabular-nums">
                        {formatMs(row.valueMs)}
                      </td>
                      <td className="px-3 py-1.5 tabular-nums">
                        {formatDateShort(row.timestamp)}
                      </td>
                      <td className="px-3 py-1.5 tabular-nums">
                        #{row.solveIndex}
                      </td>
                      <td className="px-3 py-1.5 tabular-nums text-muted-foreground">
                        {row.gapLabel} · {row.improvements} PB
                        {row.improvements === 1 ? "" : "s"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              No PB history yet. Record valid solve times to start tracking
              milestones.
            </p>
          )}

          <div className="space-y-1.5">
            <h3 className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Sub-X milestones
            </h3>
            {milestones.subXMilestones.length > 0 ? (
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {milestones.subXMilestones.map((milestone) => (
                  <li
                    key={milestone.thresholdMs}
                    className="flex items-center justify-between gap-2 rounded-md border bg-background/60 px-3 py-2 text-xs"
                  >
                    <span className="font-medium">{milestone.label}</span>
                    <span className="font-mono tabular-nums">
                      {formatMs(milestone.valueMs)}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {formatDateShort(milestone.timestamp)} · #
                      {milestone.solveIndex}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">
                No sub-X milestones reached yet.
              </p>
            )}
          </div>
        </div>
      </ChartCard>
    </div>
  );
}
