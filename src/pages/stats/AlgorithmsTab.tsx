import { BookOpenCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { Switch } from "@/components/ui/switch";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import {
  DEFAULT_STATS_FILTER_STATE,
  type StatsFilterState,
} from "@/lib/stats/global-filters";
import {
  applyGlobalAlgorithmFilters,
  applyGlobalSolveFilters,
} from "@/lib/stats/stats-filters";
import { filterByRange, type StatsRange } from "@/lib/stats/time-range";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/settings-store";
import { AlgCoverageSubtab } from "./algorithms/AlgCoverageSubtab";
import { AlgLogSubtab } from "./algorithms/AlgLogSubtab";
import { AlgPerformanceSubtab } from "./algorithms/AlgPerformanceSubtab";
import { AlgWeakSpotsSubtab } from "./algorithms/AlgWeakSpotsSubtab";
import {
  ALGORITHM_PIECE_LABELS,
  ALGORITHM_SUBTABS,
  ALGORITHM_SUBTAB_LABELS,
  DEFAULT_ALGORITHM_SUBTAB,
  normalizeAlgorithmSubTab,
  type AlgSubtabProps,
  type AlgorithmSubTab,
} from "./algorithms/alg-shared";
import type { StatsData } from "./stats-data";
import { ChartCard, EmptyStateWithTrainerLink } from "./StatsUi";

export function AlgorithmsTab({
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
  const primaryMethod = useSettingsStore(
    (state) => state.primaryMethod ?? "3style",
  );
  const cornerBuffer = useSettingsStore((state) => state.cornerBuffer ?? "C");
  const edgeBuffer = useSettingsStore((state) => state.edgeBuffer ?? "C");

  const isControlled = Boolean(filters && onUpdateFilters);
  const [localFilters, setLocalFilters] = useState<StatsFilterState>(() => ({
    ...(filters ?? DEFAULT_STATS_FILTER_STATE),
    tab: "algorithms",
    range: filters?.range ?? range,
  }));
  const activeFilters = isControlled && filters ? filters : localFilters;

  const handleUpdateFilters = (next: StatsFilterState) => {
    if (isControlled && onUpdateFilters) {
      onUpdateFilters(next);
      return;
    }
    setLocalFilters(next);
  };

  const activeSubTab: AlgorithmSubTab =
    normalizeAlgorithmSubTab(activeFilters.subTab) ??
    DEFAULT_ALGORITHM_SUBTAB;

  const handleSubTabChange = (value: string) => {
    const nextSubTab = normalizeAlgorithmSubTab(value);
    if (!nextSubTab) return;
    handleUpdateFilters({ ...activeFilters, subTab: nextSubTab });
  };

  const effectiveRange = data.primaryWindow ?? range;

  const filteredAlgorithms = useMemo(
    () =>
      applyGlobalAlgorithmFilters(data.algorithms, {
        ...activeFilters,
        subsetId: undefined,
      }),
    [activeFilters, data.algorithms],
  );

  const filteredAttempts = useMemo(
    () =>
      filterByRange(
        applyGlobalSolveFilters(
          data.algorithmAttempts,
          {
            ...activeFilters,
            subsetId: undefined,
          },
          { algorithms: data.algorithms },
        ),
        effectiveRange,
        now,
      ),
    [
      activeFilters,
      data.algorithmAttempts,
      data.algorithms,
      effectiveRange,
      now,
    ],
  );

  const rawAttempts = useMemo(
    () => filterByRange(data.algorithmAttempts, effectiveRange, now),
    [data.algorithmAttempts, effectiveRange, now],
  );

  const compareAttempts = useMemo(() => {
    const source = data.compareData
      ? data.compareData.algorithmAttempts
      : data.compareWindow
        ? filterByRange(data.algorithmAttempts, data.compareWindow, now)
        : null;
    if (!source) return undefined;
    return applyGlobalSolveFilters(
      source,
      {
        ...activeFilters,
        subsetId: undefined,
      },
      { algorithms: data.algorithms },
    );
  }, [
    activeFilters,
    data.algorithmAttempts,
    data.algorithms,
    data.compareData,
    data.compareWindow,
    now,
  ]);

  if (data.algorithms.length === 0 && data.algorithmAttempts.length === 0) {
    return (
      <ChartCard
        title="No algorithm data yet"
        description="Create algorithms and train them to unlock analytics."
      >
        <EmptyStateWithTrainerLink
          message="Algorithm statistics will appear after your first attempt."
          icon={BookOpenCheck}
          to="/algorithms/train"
          actionLabel="Open algorithm trainer"
        />
      </ChartCard>
    );
  }

  const subtabProps: AlgSubtabProps = {
    data,
    range,
    now,
    primaryMethod,
    cornerBuffer,
    edgeBuffer,
    activeFilters,
    onUpdateFilters: handleUpdateFilters,
    verifiedOnly: activeFilters.verifiedOnly,
    algorithms: filteredAlgorithms,
    attempts: filteredAttempts,
    rawAttempts,
    compareAttempts,
    compareLabel: data.compareData?.label ?? "Baseline",
    sessions: data.sessions,
  };

  const methodSummary = activeFilters.method
    ? METHOD_LABELS[activeFilters.method]
    : "All methods";
  const pieceSummary = activeFilters.pieceType
    ? ALGORITHM_PIECE_LABELS[activeFilters.pieceType]
    : "All pieces";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Global filters</span>
          <span className="rounded-full border bg-background px-2 py-0.5">
            Method:{" "}
            <span className="font-medium text-foreground">{methodSummary}</span>
          </span>
          <span className="rounded-full border bg-background px-2 py-0.5">
            Piece:{" "}
            <span className="font-medium text-foreground">{pieceSummary}</span>
          </span>
          <span className="text-[11px]">
            Method, piece, and verification filters apply to every algorithm
            view.
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={cn(
              "text-xs font-medium transition-colors",
              activeFilters.verifiedOnly
                ? "text-foreground"
                : "text-muted-foreground",
            )}
          >
            Verified only
          </span>
          <Switch
            id="algorithm-verified-only"
            aria-label="Verified only"
            checked={activeFilters.verifiedOnly}
            onCheckedChange={(checked) =>
              handleUpdateFilters({
                ...activeFilters,
                verifiedOnly: checked,
              })
            }
          />
        </div>
      </div>

      <Tabs
        value={activeSubTab}
        onValueChange={handleSubTabChange}
        className="space-y-4"
      >
        <TabsList
          aria-label="Algorithm views"
          className="w-full justify-start overflow-x-auto sm:w-fit"
        >
          {ALGORITHM_SUBTABS.map((subTab) => (
            <TabsTrigger key={subTab} value={subTab}>
              {ALGORITHM_SUBTAB_LABELS[subTab]}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="coverage" className="mt-0 focus-visible:outline-none">
          <AlgCoverageSubtab {...subtabProps} />
        </TabsContent>
        <TabsContent
          value="performance"
          className="mt-0 focus-visible:outline-none"
        >
          <AlgPerformanceSubtab {...subtabProps} />
        </TabsContent>
        <TabsContent
          value="weak-spots"
          className="mt-0 focus-visible:outline-none"
        >
          <AlgWeakSpotsSubtab {...subtabProps} />
        </TabsContent>
        <TabsContent value="log" className="mt-0 focus-visible:outline-none">
          <AlgLogSubtab {...subtabProps} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
