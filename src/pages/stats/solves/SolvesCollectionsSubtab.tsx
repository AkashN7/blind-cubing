import type { ColumnDef } from "@tanstack/react-table";
import { History } from "lucide-react";
import { useMemo, useState } from "react";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Solve } from "@/db/database";
import { formatPercent } from "@/lib/stats/format";
import { MIN_PERCENTILES_N } from "@/lib/stats/sample-size";
import {
  summarizeTimerMode,
  summarizeTimerRisk,
} from "@/lib/stats/timer-analytics";
import { ChartCard, EmptyStateWithTrainerLink } from "../StatsUi";
import { StatsDataTable } from "../StatsDataTable";
import {
  formatMs,
  formatSignedMs,
  formatSignedPercentPoints,
  type SolvesSubtabProps,
} from "./solves-shared";

interface CollectionSummaryRow {
  id: string;
  name: string;
  count: number;
  validCount: number;
  medianMs: number | null;
  p90Ms: number | null;
  ao5Ms: number | null;
  ao12Ms: number | null;
  dnfRate: number;
  memoShare: number | null;
  lastAt: number;
}

interface ComparisonRow {
  metric: string;
  a: string;
  b: string;
  delta: string;
}

function formatCollectionAverage(value: number | null): string {
  if (value === Number.POSITIVE_INFINITY) return "DNF";
  return formatMs(value);
}

function signedCountDelta(a: number, b: number): string {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return "--";
  const rounded = Math.round(a - b);
  return `${rounded > 0 ? "+" : ""}${rounded}`;
}

function signedTimeDelta(a: number | null, b: number | null): string {
  if (
    a === null ||
    b === null ||
    !Number.isFinite(a) ||
    !Number.isFinite(b)
  ) {
    return "--";
  }
  return formatSignedMs(a - b);
}

function signedRateDelta(a: number | null, b: number | null): string {
  if (
    a === null ||
    b === null ||
    !Number.isFinite(a) ||
    !Number.isFinite(b)
  ) {
    return "--";
  }
  return formatSignedPercentPoints(a - b);
}

export function SolvesCollectionsSubtab({
  data,
  solves,
  compareSolves,
  filters,
}: SolvesSubtabProps) {
  const [compareAId, setCompareAId] = useState("");
  const [compareBId, setCompareBId] = useState("");

  const compareSessionId = filters?.compareSessionId;
  const rows = useMemo<CollectionSummaryRow[]>(() => {
    const nameById = new Map(
      data.sessions.map((session) => [session.id, session.name]),
    );
    const groups = new Map<string, Solve[]>();
    for (const solve of solves) {
      const group = groups.get(solve.sessionId) ?? [];
      group.push(solve);
      groups.set(solve.sessionId, group);
    }
    if (compareSessionId && compareSolves) {
      for (const solve of compareSolves) {
        if (solve.sessionId !== compareSessionId) continue;
        if (
          groups.has(solve.sessionId) &&
          solves.some((s) => s.sessionId === solve.sessionId)
        ) {
          continue;
        }
        const group = groups.get(solve.sessionId) ?? [];
        group.push(solve);
        groups.set(solve.sessionId, group);
      }
    }

    return Array.from(groups.entries())
      .map(([id, group]) => {
        const summary = summarizeTimerMode(group);
        const risk = summarizeTimerRisk(group);
        const lastAt = group.reduce(
          (latest, solve) => Math.max(latest, solve.timestamp),
          0,
        );
        return {
          id,
          name: nameById.get(id) ?? "Deleted session",
          count: summary.totalCount,
          validCount: summary.count,
          medianMs: summary.medianMs,
          p90Ms: risk.p90Ms,
          ao5Ms: summary.ao5Ms,
          ao12Ms: summary.ao12Ms,
          dnfRate: summary.dnfRate,
          memoShare: summary.memoShare,
          lastAt,
        };
      })
      .sort(
        (left, right) =>
          right.lastAt - left.lastAt || left.name.localeCompare(right.name),
      );
  }, [compareSessionId, compareSolves, data.sessions, solves]);

  const columns = useMemo<ColumnDef<CollectionSummaryRow, unknown>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Collection",
        cell: ({ row }) => (
          <span
            className="block truncate font-medium"
            title={row.original.name}
          >
            {row.original.name}
          </span>
        ),
      },
      {
        accessorKey: "count",
        header: "Solves",
        size: 80,
        cell: ({ row }) => (
          <span className="tabular-nums">{row.original.count}</span>
        ),
      },
      {
        accessorKey: "medianMs",
        header: "Median",
        size: 100,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatMs(row.original.medianMs)}
          </span>
        ),
      },
      {
        accessorKey: "p90Ms",
        header: "p90",
        size: 100,
        cell: ({ row }) => (
          <span
            className="tabular-nums"
            title={
              row.original.p90Ms === null
                ? `Needs ≥ ${MIN_PERCENTILES_N} valid solves`
                : undefined
            }
          >
            {formatMs(row.original.p90Ms)}
          </span>
        ),
      },
      {
        accessorKey: "ao5Ms",
        header: "Ao5",
        size: 100,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatCollectionAverage(row.original.ao5Ms)}
          </span>
        ),
      },
      {
        accessorKey: "ao12Ms",
        header: "Ao12",
        size: 100,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatCollectionAverage(row.original.ao12Ms)}
          </span>
        ),
      },
      {
        accessorKey: "dnfRate",
        header: "DNF rate",
        size: 90,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatPercent(row.original.dnfRate, 1)}
          </span>
        ),
      },
      {
        accessorKey: "memoShare",
        header: "Memo share",
        size: 100,
        cell: ({ row }) => (
          <span className="tabular-nums">
            {formatPercent(row.original.memoShare, 1)}
          </span>
        ),
      },
    ],
    [],
  );

  const effectiveAId = compareAId || filters?.sessionId || "";
  const effectiveBId = compareBId || filters?.compareSessionId || "";
  const selectedA =
    rows.find((row) => row.id === effectiveAId) ?? rows[0] ?? null;
  const selectedB =
    rows.find((row) => row.id === effectiveBId && row.id !== selectedA?.id) ??
    rows.find((row) => row.id !== selectedA?.id) ??
    null;

  const handleCompareAChange = (nextId: string) => {
    setCompareAId(nextId);
    if (selectedB && nextId === selectedB.id && selectedA) {
      setCompareBId(selectedA.id);
    }
  };
  const handleCompareBChange = (nextId: string) => {
    setCompareBId(nextId);
    if (selectedA && nextId === selectedA.id && selectedB) {
      setCompareAId(selectedB.id);
    }
  };

  const comparisonRows = useMemo<ComparisonRow[]>(() => {
    if (!selectedA || !selectedB) return [];
    return [
      {
        metric: "Solves",
        a: String(selectedA.count),
        b: String(selectedB.count),
        delta: signedCountDelta(selectedA.count, selectedB.count),
      },
      {
        metric: "Median",
        a: formatMs(selectedA.medianMs),
        b: formatMs(selectedB.medianMs),
        delta: signedTimeDelta(selectedA.medianMs, selectedB.medianMs),
      },
      {
        metric: "p90",
        a: formatMs(selectedA.p90Ms),
        b: formatMs(selectedB.p90Ms),
        delta: signedTimeDelta(selectedA.p90Ms, selectedB.p90Ms),
      },
      {
        metric: "Ao5",
        a: formatCollectionAverage(selectedA.ao5Ms),
        b: formatCollectionAverage(selectedB.ao5Ms),
        delta: signedTimeDelta(selectedA.ao5Ms, selectedB.ao5Ms),
      },
      {
        metric: "Ao12",
        a: formatCollectionAverage(selectedA.ao12Ms),
        b: formatCollectionAverage(selectedB.ao12Ms),
        delta: signedTimeDelta(selectedA.ao12Ms, selectedB.ao12Ms),
      },
      {
        metric: "DNF rate",
        a: formatPercent(selectedA.dnfRate, 1),
        b: formatPercent(selectedB.dnfRate, 1),
        delta: signedRateDelta(selectedA.dnfRate, selectedB.dnfRate),
      },
      {
        metric: "Memo share",
        a: formatPercent(selectedA.memoShare, 1),
        b: formatPercent(selectedB.memoShare, 1),
        delta: signedRateDelta(selectedA.memoShare, selectedB.memoShare),
      },
    ];
  }, [selectedA, selectedB]);

  return (
    <div className="space-y-5">
      <ChartCard
        title="Collection summary"
        description={`Timer collections with solves in the current range and mode. p90 requires at least ${MIN_PERCENTILES_N} valid solves and may show "--" otherwise.`}
        sampleCount={solves.length}
      >
        <StatsDataTable
          data={rows}
          columns={columns}
          initialSorting={[{ id: "count", desc: true }]}
          emptyMessage="No collections have solves in this range and mode."
          tableHeight="h-[360px]"
        />
      </ChartCard>

      <ChartCard
        title="Head-to-head comparison"
        description={
          selectedA && selectedB
            ? "Compare two collections side by side. Deltas are A − B; time deltas are signed and lower times are faster."
            : "Compare two collections side by side."
        }
        sampleCount={
          selectedA && selectedB
            ? selectedA.count + selectedB.count
            : undefined
        }
      >
        {rows.length < 2 || !selectedA || !selectedB ? (
          <EmptyStateWithTrainerLink
            message="Record timer solves in at least two collections to compare them."
            icon={History}
            to="/timer"
            actionLabel="Open timer"
          />
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label
                  htmlFor="collection-compare-a"
                  className="text-[11px] uppercase tracking-wide text-muted-foreground"
                >
                  Collection A
                </Label>
                <Select
                  value={selectedA.id}
                  onValueChange={handleCompareAChange}
                >
                  <SelectTrigger
                    id="collection-compare-a"
                    aria-label="Collection A"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {rows.map((row) => (
                      <SelectItem key={row.id} value={row.id}>
                        {row.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label
                  htmlFor="collection-compare-b"
                  className="text-[11px] uppercase tracking-wide text-muted-foreground"
                >
                  Collection B
                </Label>
                <Select
                  value={selectedB.id}
                  onValueChange={handleCompareBChange}
                >
                  <SelectTrigger
                    id="collection-compare-b"
                    aria-label="Collection B"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {rows.map((row) => (
                      <SelectItem key={row.id} value={row.id}>
                        {row.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="overflow-auto rounded-lg border">
              <table className="w-full text-left text-xs">
                <caption className="sr-only">
                  Head-to-head collection comparison
                </caption>
                <thead className="border-b bg-muted/95 text-[11px] uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Metric
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      {selectedA.name}
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      {selectedB.name}
                    </th>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Δ (A − B)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {comparisonRows.map((row) => (
                    <tr key={row.metric} className="hover:bg-muted/30">
                      <td className="px-3 py-1.5 font-medium">{row.metric}</td>
                      <td className="px-3 py-1.5 tabular-nums">{row.a}</td>
                      <td className="px-3 py-1.5 tabular-nums">{row.b}</td>
                      <td className="px-3 py-1.5 tabular-nums text-muted-foreground">
                        {row.delta}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {(selectedA.p90Ms === null || selectedB.p90Ms === null) && (
              <p className="text-[11px] text-muted-foreground">
                p90 needs ≥ {MIN_PERCENTILES_N} valid solves per collection; "--"
                means that sample guard is not met.
              </p>
            )}
          </div>
        )}
      </ChartCard>
    </div>
  );
}
