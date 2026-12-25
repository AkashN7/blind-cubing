import { useMemo, useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Timer } from "lucide-react";
import type { StatsFilterState } from "@/lib/stats/global-filters";
import { filterByRange, type StatsRange } from "@/lib/stats/time-range";
import { classifyTimerMode } from "@/lib/stats/timer-analytics";
import type { StatsData } from "./stats-data";
import {
  ChartCard,
  EmptyStateWithTrainerLink,
} from "./StatsUi";
import { SolvesCollectionsSubtab } from "./solves/SolvesCollectionsSubtab";
import { SolvesCompetitionPanel } from "./solves/SolvesCompetitionPanel";
import { SolvesComplexityPanel } from "./solves/SolvesComplexityPanel";
import { SolvesLogSubtab } from "./solves/SolvesLogSubtab";
import { SolvesProgressionSubtab } from "./solves/SolvesProgressionSubtab";
import { SolvesRiskSubtab } from "./solves/SolvesRiskSubtab";
import { SolvesSittingsSubtab } from "./solves/SolvesSittingsSubtab";
import { SolvesSplitsSubtab } from "./solves/SolvesSplitsSubtab";
import type { SolvesMode } from "./solves/solves-shared";

const SOLVES_SUBTABS = [
  "log",
  "progression",
  "risk",
  "memo-execution",
  "sittings",
  "collections",
] as const;

type SolvesSubTab = (typeof SOLVES_SUBTABS)[number];

const SOLVES_SUBTAB_LABELS: Record<SolvesSubTab, string> = {
  log: "Log",
  progression: "Progression",
  risk: "Risk & consistency",
  "memo-execution": "Memo vs execution",
  sittings: "Sittings",
  collections: "Collections",
};

const SUBTAB_ALIASES: Record<string, SolvesSubTab> = {
  log: "log",
  progression: "progression",
  risk: "risk",
  "risk-consistency": "risk",
  "risk & consistency": "risk",
  "risk-and-consistency": "risk",
  "memo-execution": "memo-execution",
  "memo-vs-execution": "memo-execution",
  "memo vs execution": "memo-execution",
  sits: "sittings",
  sittings: "sittings",
  collections: "collections",
};

const DEFAULT_SUBTAB: SolvesSubTab = "log";
const DEFAULT_MODE: SolvesMode = "all";

function normalizeSubTab(value: string | undefined): SolvesSubTab | null {
  if (!value) return null;
  return SUBTAB_ALIASES[value.trim().toLowerCase()] ?? null;
}

export function TimerTab({
  data,
  range,
  now,
  filters,
  onUpdateFilters,
}: {
  data: StatsData;
  range: StatsRange;
  now: number;
  filters?: StatsFilterState;
  onUpdateFilters?: (next: StatsFilterState) => void;
}) {
  const [localSubTab, setLocalSubTab] = useState<SolvesSubTab>(() => {
    return normalizeSubTab(filters?.subTab) ?? DEFAULT_SUBTAB;
  });
  const [mode, setMode] = useState<SolvesMode>(DEFAULT_MODE);

  const controlledSubTab = Boolean(filters && onUpdateFilters);
  const activeSubTab = controlledSubTab
    ? (normalizeSubTab(filters?.subTab) ?? DEFAULT_SUBTAB)
    : localSubTab;

  const handleSubTabChange = (value: string) => {
    const nextSubTab = normalizeSubTab(value);
    if (!nextSubTab) return;
    if (filters && onUpdateFilters) {
      onUpdateFilters({ ...filters, subTab: nextSubTab });
      return;
    }
    setLocalSubTab(nextSubTab);
  };

  const rangeSolves = useMemo(
    () =>
      filterByRange(
        data.timerSolves,
        data.primaryWindow ?? range,
        now,
      ),
    [data.primaryWindow, data.timerSolves, now, range],
  );

  const modeSolves = useMemo(
    () =>
      mode === "all"
        ? rangeSolves
        : rangeSolves.filter(
            (solve) => classifyTimerMode(solve) === mode,
          ),
    [mode, rangeSolves],
  );

  const compareRangeSolves = useMemo(() => {
    if (data.compareData) return data.compareData.timerSolves;
    if (data.compareWindow) {
      return filterByRange(data.timerSolves, data.compareWindow, now);
    }
    return undefined;
  }, [data.compareData, data.compareWindow, data.timerSolves, now]);

  const rangeScrambleAttempts = useMemo(
    () =>
      filterByRange(
        data.scrambleAttempts,
        data.primaryWindow ?? range,
        now,
      ),
    [data.primaryWindow, data.scrambleAttempts, now, range],
  );

  const compareSolves = useMemo(() => {
    if (!compareRangeSolves) return undefined;
    return mode === "all"
      ? compareRangeSolves
      : compareRangeSolves.filter(
          (solve) => classifyTimerMode(solve) === mode,
        );
  }, [compareRangeSolves, mode]);

  if (
    data.timerSolves.length === 0 &&
    (!compareRangeSolves || compareRangeSolves.length === 0)
  ) {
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

  const subtabProps = {
    data,
    solves: modeSolves,
    compareSolves,
    compareLabel: data.compareData?.label ?? "Baseline",
    mode,
    range,
    now,
    filters,
    onUpdateFilters,
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={mode}
          onValueChange={(value) => setMode(value as SolvesMode)}
        >
          <TabsList aria-label="Solve timing mode">
            <TabsTrigger value="multi">Multi-phase</TabsTrigger>
            <TabsTrigger value="single">Single-phase</TabsTrigger>
            <TabsTrigger value="all">All (times only)</TabsTrigger>
          </TabsList>
        </Tabs>
        <p className="text-xs text-muted-foreground">
          Single-phase and multi-phase solves stay isolated in split charts.
        </p>
      </div>

      <Tabs
        value={activeSubTab}
        onValueChange={handleSubTabChange}
        className="space-y-4"
      >
        <TabsList
          aria-label="Solves views"
          className="w-full justify-start overflow-x-auto sm:w-fit"
        >
          {SOLVES_SUBTABS.map((subTab) => (
            <TabsTrigger key={subTab} value={subTab}>
              {SOLVES_SUBTAB_LABELS[subTab]}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="log" className="mt-0 focus-visible:outline-none">
          <SolvesLogSubtab {...subtabProps} />
        </TabsContent>
        <TabsContent
          value="progression"
          className="mt-0 focus-visible:outline-none"
        >
          <SolvesProgressionSubtab {...subtabProps} />
        </TabsContent>
        <TabsContent value="risk" className="mt-0 focus-visible:outline-none">
          <div className="space-y-4">
            <SolvesRiskSubtab {...subtabProps} />
            <SolvesComplexityPanel
              solves={modeSolves}
              scrambleAttempts={rangeScrambleAttempts}
            />
            <SolvesCompetitionPanel solves={modeSolves} />
          </div>
        </TabsContent>
        <TabsContent
          value="memo-execution"
          className="mt-0 focus-visible:outline-none"
        >
          <SolvesSplitsSubtab {...subtabProps} />
        </TabsContent>
        <TabsContent
          value="sittings"
          className="mt-0 focus-visible:outline-none"
        >
          <SolvesSittingsSubtab {...subtabProps} />
        </TabsContent>
        <TabsContent
          value="collections"
          className="mt-0 focus-visible:outline-none"
        >
          <SolvesCollectionsSubtab {...subtabProps} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
