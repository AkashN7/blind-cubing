import {
  BookOpenCheck,
  ChevronDown,
  ShieldCheck,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import {
  buildAlgorithmCoverageMatrix,
  buildAlgorithmStatusBreakdown,
  buildAlgorithmVerificationBreakdown,
  summarizeAlgorithmAttemptsV2,
  summarizeAlgorithms,
} from "@/lib/stats/algorithm-analytics";
import { formatCount } from "@/lib/stats/format";
import { cn } from "@/lib/utils";
import {
  buildCountCompare,
  buildDurationCompare,
  buildRateCompare,
} from "../compare-helpers";
import {
  Badge,
  ChartCard,
  MetricCard,
  ProgressBar,
} from "../StatsUi";
import {
  ALGORITHM_PIECE_LABELS,
  formatAlgMs,
  formatAlgPercent,
  verificationTone,
  type AlgSubtabProps,
} from "./alg-shared";

export function AlgCoverageSubtab({
  algorithms,
  attempts,
  compareAttempts,
  compareLabel,
  primaryMethod,
  cornerBuffer,
  edgeBuffer,
  now,
}: AlgSubtabProps) {
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(
    {},
  );

  const attemptSummary = useMemo(
    () => (compareAttempts ? summarizeAlgorithmAttemptsV2(attempts) : null),
    [attempts, compareAttempts],
  );
  const compareSummary = useMemo(
    () =>
      compareAttempts ? summarizeAlgorithmAttemptsV2(compareAttempts) : null,
    [compareAttempts],
  );

  const snapshot = useMemo(
    () => summarizeAlgorithms(algorithms, now),
    [algorithms, now],
  );
  const learnedCount = useMemo(
    () => algorithms.filter((algorithm) => algorithm.status !== "new").length,
    [algorithms],
  );
  const masteredCount = useMemo(
    () => algorithms.filter((algorithm) => algorithm.status === "mastered").length,
    [algorithms],
  );
  const verificationRows = useMemo(
    () => buildAlgorithmVerificationBreakdown(algorithms),
    [algorithms],
  );
  const statusRows = useMemo(
    () => buildAlgorithmStatusBreakdown(algorithms),
    [algorithms],
  );
  const coverageGroups = useMemo(
    () =>
      buildAlgorithmCoverageMatrix(algorithms, {
        primaryMethod,
        cornerBuffer,
        edgeBuffer,
      }),
    [algorithms, cornerBuffer, edgeBuffer, primaryMethod],
  );
  const uncoveredTargetCount = useMemo(
    () =>
      coverageGroups.reduce(
        (sum, group) => sum + group.uncoveredTargets.length,
        0,
      ),
    [coverageGroups],
  );

  const toggleGroup = (key: string) => {
    setExpandedGroups((current) => ({
      ...current,
      [key]: !current[key],
    }));
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <MetricCard
          label="Algorithms"
          value={formatCount(snapshot.total)}
          icon={BookOpenCheck}
          hint="Algorithms matching the current global filters"
        />
        <MetricCard
          label="Learned algorithms"
          value={formatCount(learnedCount)}
          hint={
            snapshot.total > 0
              ? `${formatAlgPercent(learnedCount / snapshot.total)} of filtered algorithms`
              : "No algorithms yet"
          }
        />
        <MetricCard
          label="Mastered algorithms"
          value={formatCount(masteredCount)}
          hint={`Mastered rate ${formatAlgPercent(snapshot.masteredRate)}`}
        />
        <MetricCard
          label="Verified valid"
          value={formatCount(snapshot.valid)}
          icon={ShieldCheck}
          hint="Verified 3-Style matching the stored algorithm text"
        />
        <MetricCard
          label="Invalid algorithms"
          value={formatCount(snapshot.invalid)}
          hint="Failed 3-Style verification"
        />
        <MetricCard
          label="Uncovered targets"
          value={formatCount(uncoveredTargetCount)}
          hint="Expected valid targets missing from the coverage matrix"
        />
      </div>

      {attemptSummary && compareSummary && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label="Attempts in period"
            value={formatCount(attemptSummary.total)}
            compare={buildCountCompare(
              attemptSummary.total,
              compareSummary.total,
              attemptSummary.total,
              compareSummary.total,
              { baselineLabel: compareLabel },
            )}
          />
          <MetricCard
            label="Unassisted median"
            value={formatAlgMs(attemptSummary.unassistedMedianMs)}
            compare={buildDurationCompare(
              attemptSummary.unassistedMedianMs,
              compareSummary.unassistedMedianMs,
              attemptSummary.unassistedCount,
              compareSummary.unassistedCount,
              { baselineLabel: compareLabel, lowerIsBetter: true },
            )}
          />
          <MetricCard
            label="Hint rate"
            value={formatAlgPercent(attemptSummary.hintRate)}
            compare={buildRateCompare(
              attemptSummary.hintRate,
              compareSummary.hintRate,
              attemptSummary.total,
              compareSummary.total,
              { baselineLabel: compareLabel, lowerIsBetter: true },
            )}
          />
          <MetricCard
            label="True retention"
            value={
              attemptSummary.capturedOutcomeCount > 0
                ? formatAlgPercent(attemptSummary.trueRetention)
                : "--"
            }
            compare={buildRateCompare(
              attemptSummary.capturedOutcomeCount > 0
                ? attemptSummary.trueRetention
                : null,
              compareSummary.capturedOutcomeCount > 0
                ? compareSummary.trueRetention
                : null,
              attemptSummary.capturedOutcomeCount,
              compareSummary.capturedOutcomeCount,
              { baselineLabel: compareLabel },
            )}
          />
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard
          title="Verification breakdown"
          description="Verification state of algorithms matching the current global filters."
          sampleCount={snapshot.total}
        >
          <ul className="space-y-2" aria-label="Algorithm verification breakdown">
            {verificationRows.map((row) => (
              <li
                key={row.state}
                className="flex items-center justify-between gap-3 rounded-md border bg-background/60 px-3 py-2 text-sm"
              >
                <Badge tone={verificationTone(row.state)}>{row.label}</Badge>
                <span className="font-semibold tabular-nums">
                  {formatCount(row.count)}
                </span>
              </li>
            ))}
          </ul>
        </ChartCard>

        <ChartCard
          title="SRS maturity"
          description="Learning status and review schedule for algorithms matching the current global filters."
          sampleCount={snapshot.total}
        >
          <div className="space-y-3">
            <ul className="space-y-2" aria-label="Algorithm SRS status breakdown">
              {statusRows.map((row) => {
                const share =
                  snapshot.total > 0 ? row.count / snapshot.total : null;
                return (
                  <li key={row.status} className="space-y-1">
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span>{row.label}</span>
                      <span className="font-medium tabular-nums">
                        {formatCount(row.count)}
                      </span>
                    </div>
                    <ProgressBar value={share} />
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
              <span className="rounded-full border px-2 py-0.5 tabular-nums">
                Due now: {formatCount(snapshot.dueNow)}
              </span>
              <span className="rounded-full border px-2 py-0.5 tabular-nums">
                Due within 7 days: {formatCount(snapshot.dueSoon)}
              </span>
              <span className="rounded-full border px-2 py-0.5 tabular-nums">
                Mastered rate: {formatAlgPercent(snapshot.masteredRate)}
              </span>
            </div>
          </div>
        </ChartCard>
      </div>

      <ChartCard
        title="Coverage matrix"
        description="Expected targets by method, piece type, and buffer. Expand a group to see uncovered valid targets and open the algorithm reference."
        sampleCount={coverageGroups.length}
      >
        <div className="space-y-2">
          {coverageGroups.map((group) => {
            const expanded = Boolean(expandedGroups[group.key]);
            const panelId = `algorithm-coverage-${group.key.replace(/[^a-zA-Z0-9]+/g, "-")}`;
            const pieceLabel = ALGORITHM_PIECE_LABELS[group.pieceType];
            const methodLabel = METHOD_LABELS[group.method];
            return (
              <div
                key={group.key}
                className="rounded-lg border bg-background/60"
                data-coverage-group={group.key}
              >
                <button
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={panelId}
                  onClick={() => toggleGroup(group.key)}
                  className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left outline-none transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <ChevronDown
                      className={cn(
                        "size-4 shrink-0 text-muted-foreground transition-transform",
                        expanded && "rotate-180",
                      )}
                    />
                    <span className="font-medium">
                      {methodLabel} · {pieceLabel} · Buffer {group.buffer}
                    </span>
                    <Badge tone={group.uncoveredTargets.length === 0 ? "success" : "neutral"}>
                      {formatCount(group.coveredCount)} /{" "}
                      {formatCount(group.expectedCount)} covered
                    </Badge>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {formatAlgPercent(group.coverageRate)}
                    </span>
                  </span>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {formatCount(group.presentCount)} present ·{" "}
                    {formatCount(group.uncoveredTargets.length)} uncovered
                  </span>
                </button>

                {expanded && (
                  <div
                    id={panelId}
                    className="space-y-3 border-t px-3 py-3 text-sm"
                  >
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-md border bg-card px-2.5 py-2">
                        <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                          Expected
                        </div>
                        <div className="font-semibold tabular-nums">
                          {formatCount(group.expectedCount)}
                        </div>
                      </div>
                      <div className="rounded-md border bg-card px-2.5 py-2">
                        <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                          Learned / mastered
                        </div>
                        <div className="font-semibold tabular-nums">
                          {formatCount(group.learnedCount)} /{" "}
                          {formatCount(group.masteredCount)}
                        </div>
                      </div>
                      <div className="rounded-md border bg-card px-2.5 py-2">
                        <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                          Verified valid / invalid
                        </div>
                        <div className="font-semibold tabular-nums">
                          {formatCount(group.verifiedValidCount)} /{" "}
                          {formatCount(group.verifiedInvalidCount)}
                        </div>
                      </div>
                      <div className="rounded-md border bg-card px-2.5 py-2">
                        <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                          Unverified / unsupported
                        </div>
                        <div className="font-semibold tabular-nums">
                          {formatCount(group.verifiedUnverifiedCount)} /{" "}
                          {formatCount(group.verifiedUnsupportedCount)}
                        </div>
                      </div>
                    </div>

                    <div>
                      <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Uncovered valid targets
                      </h3>
                      {group.uncoveredTargets.length === 0 ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          All expected targets are covered.
                        </p>
                      ) : (
                        <div className="mt-2 flex max-h-52 flex-wrap gap-1.5 overflow-y-auto rounded-md border bg-card p-2">
                          {group.uncoveredTargets.map((target) => (
                            <Link
                              key={target}
                              to="/algorithms"
                              title={`Add ${target} in the algorithm reference`}
                              className="rounded-md border bg-background px-2 py-1 font-mono text-xs outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              {target}
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </ChartCard>
    </div>
  );
}
