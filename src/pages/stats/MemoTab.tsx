import { useMemo, useState } from "react";
import { Switch } from "@/components/ui/switch";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import type { MemoTrainingMode } from "@/db/database";
import { applyGlobalMemoReviewFilters } from "@/lib/stats/stats-filters";
import {
  DEFAULT_STATS_FILTER_STATE,
  type StatsFilterState,
} from "@/lib/stats/global-filters";
import { filterByRange, type StatsRange } from "@/lib/stats/time-range";
import { filterMemoEventsByResetEpoch } from "@/lib/stats/memo-analytics";
import {
  MEMO_TRAINING_MODE_LABELS,
  isMemoTrainingMode,
} from "@/lib/memo/memo-progress";
import { cn } from "@/lib/utils";
import { useSettingsStore } from "@/stores/settings-store";
import type { StatsData } from "./stats-data";
import {
  DEFAULT_MEMO_SUBTAB,
  MEMO_SUBTABS,
  MEMO_SUBTAB_LABELS,
  normalizeMemoSubTab,
  type MemoSubtabProps,
  type MemoSubTab,
} from "./memo/memo-shared";
import { MemoLoadSubtab } from "./memo/MemoLoadSubtab";
import { MemoRetentionSubtab } from "./memo/MemoRetentionSubtab";
import { MemoPairMapSubtab } from "./memo/MemoPairMapSubtab";
import { MemoDirectionsSubtab } from "./memo/MemoDirectionsSubtab";
import { MemoLogSubtab } from "./memo/MemoLogSubtab";

export function MemoTab({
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
  const cornerBuffer = useSettingsStore((state) => state.cornerBuffer);
  const edgeBuffer = useSettingsStore((state) => state.edgeBuffer);

  const isControlled = Boolean(filters && onUpdateFilters);
  const [localFilters, setLocalFilters] = useState<StatsFilterState>(() => ({
    ...(filters ?? DEFAULT_STATS_FILTER_STATE),
    tab: "memo",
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

  const [direction, setDirection] = useState<MemoTrainingMode>(() =>
    filters?.memoMode ?? "pair-to-word",
  );

  const activeSubTab: MemoSubTab =
    normalizeMemoSubTab(activeFilters.subTab) ?? DEFAULT_MEMO_SUBTAB;

  const handleSubTabChange = (value: string) => {
    const nextSubTab = normalizeMemoSubTab(value);
    if (!nextSubTab) return;
    handleUpdateFilters({ ...activeFilters, subTab: nextSubTab });
  };

  const includePreReset = activeFilters.includePreReset;

  const handleIncludePreResetChange = (checked: boolean) => {
    handleUpdateFilters({ ...activeFilters, includePreReset: checked });
  };

  const handleSelectPair = (pairId: string) => {
    handleUpdateFilters({
      ...activeFilters,
      pairId,
      subTab: "log",
    });
  };

  const handleClearPair = () => {
    const nextFilters: StatsFilterState = {
      ...activeFilters,
      subTab: "log",
    };
    delete nextFilters.pairId;
    handleUpdateFilters(nextFilters);
  };

  // Apply global filters once, leaving direction isolation and reset-epoch
  // filtering to the direction-aware pass. `memoMode` in the URL is ignored
  // so the local direction selector stays authoritative; the pre-reset flag is
  // passed explicitly to each engine selector below.
  const globalBaseEvents = useMemo(
    () =>
      applyGlobalMemoReviewFilters(
        data.memoReviews,
        {
          ...activeFilters,
          memoMode: undefined,
          includePreReset: true,
        },
        { pairs: data.memoPairs },
      ),
    [activeFilters, data.memoPairs, data.memoReviews],
  );

  const allDirectionEvents = useMemo(
    () =>
      filterMemoEventsByResetEpoch(
        globalBaseEvents,
        data.memoPairs,
        direction,
        includePreReset,
      ),
    [data.memoPairs, direction, globalBaseEvents, includePreReset],
  );

  const rangeDirectionEvents = useMemo(
    () => filterByRange(allDirectionEvents, data.primaryWindow ?? range, now),
    [allDirectionEvents, data.primaryWindow, now, range],
  );

  const rangeGlobalEvents = useMemo(
    () => filterByRange(globalBaseEvents, data.primaryWindow ?? range, now),
    [data.primaryWindow, globalBaseEvents, now, range],
  );

  const allGlobalEvents = globalBaseEvents;

  const compareGlobalEvents = useMemo(() => {
    if (data.compareData) {
      return applyGlobalMemoReviewFilters(
        data.compareData.memoReviews,
        {
          ...activeFilters,
          memoMode: undefined,
          includePreReset: true,
        },
        { pairs: data.memoPairs },
      );
    }
    if (data.compareWindow) {
      return filterByRange(globalBaseEvents, data.compareWindow, now);
    }
    return undefined;
  }, [
    activeFilters,
    data.compareData,
    data.compareWindow,
    data.memoPairs,
    globalBaseEvents,
    now,
  ]);

  const compareDirectionEvents = useMemo(() => {
    if (!compareGlobalEvents) return undefined;
    return filterMemoEventsByResetEpoch(
      compareGlobalEvents,
      data.memoPairs,
      direction,
      includePreReset,
    );
  }, [compareGlobalEvents, data.memoPairs, direction, includePreReset]);

  const subtabProps: MemoSubtabProps = {
    data,
    direction,
    range,
    now,
    cornerBuffer,
    edgeBuffer,
    includePreReset,
    activeFilters,
    onUpdateFilters: handleUpdateFilters,
    onSelectPair: handleSelectPair,
    onClearPair: handleClearPair,
    allDirectionEvents,
    rangeDirectionEvents,
    rangeGlobalEvents,
    allGlobalEvents,
    compareDirectionEvents,
    compareGlobalEvents,
    compareWindow: data.compareData?.window ?? data.compareWindow ?? null,
    compareLabel: data.compareData?.label ?? "Baseline",
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={direction}
          onValueChange={(value) => {
            if (isMemoTrainingMode(value)) setDirection(value);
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

        <div className="flex items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2">
          <span
            className={cn(
              "text-xs font-medium transition-colors",
              !includePreReset
                ? "text-foreground"
                : "text-muted-foreground",
            )}
          >
            Since reset
          </span>
          <Switch
            id="memo-history-mode"
            aria-label="Include pre-reset history (All history)"
            checked={includePreReset}
            onCheckedChange={handleIncludePreResetChange}
          />
          <span
            className={cn(
              "text-xs font-medium transition-colors",
              includePreReset
                ? "text-foreground"
                : "text-muted-foreground",
            )}
          >
            All history
          </span>
        </div>
      </div>

      <Tabs
        value={activeSubTab}
        onValueChange={handleSubTabChange}
        className="space-y-4"
      >
        <TabsList
          aria-label="Memo views"
          className="w-full justify-start overflow-x-auto sm:w-fit"
        >
          {MEMO_SUBTABS.map((subTab) => (
            <TabsTrigger key={subTab} value={subTab}>
              {MEMO_SUBTAB_LABELS[subTab]}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="load" className="mt-0 focus-visible:outline-none">
          <MemoLoadSubtab {...subtabProps} />
        </TabsContent>
        <TabsContent
          value="retention"
          className="mt-0 focus-visible:outline-none"
        >
          <MemoRetentionSubtab {...subtabProps} />
        </TabsContent>
        <TabsContent
          value="pair-map"
          className="mt-0 focus-visible:outline-none"
        >
          <MemoPairMapSubtab {...subtabProps} />
        </TabsContent>
        <TabsContent
          value="directions"
          className="mt-0 focus-visible:outline-none"
        >
          <MemoDirectionsSubtab {...subtabProps} />
        </TabsContent>
        <TabsContent value="log" className="mt-0 focus-visible:outline-none">
          <MemoLogSubtab {...subtabProps} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
