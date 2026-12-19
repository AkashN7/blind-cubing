import { BarChart3 } from "lucide-react";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Session, TrainingSubset } from "@/db/database";
import {
  STATS_TABS,
  type StatsFilterState,
  type StatsTab,
} from "@/lib/stats/global-filters";
import { SavedViewsMenu } from "./SavedViewsMenu";
import { StatsFiltersBar } from "./StatsFiltersBar";

const TAB_LABELS: Record<StatsTab, string> = {
  overview: "Overview",
  solves: "Solves",
  memo: "Memo",
  algorithms: "Algorithms",
  scramble: "Scramble",
  cubie: "Cubie",
};

export function StatsHeader({
  filters,
  onUpdateFilters,
  sessions = [],
  subsets = [],
}: {
  filters: StatsFilterState;
  onUpdateFilters: (next: StatsFilterState) => void;
  sessions?: readonly Session[];
  subsets?: readonly TrainingSubset[];
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <BarChart3 className="size-5 text-muted-foreground" />
            Statistics
          </h1>
          <p className="text-sm text-muted-foreground">
            Local practice analytics for timer, memo, and algorithm training.
          </p>
        </div>
        <div className="flex w-full flex-wrap items-start gap-2 sm:flex-nowrap lg:w-auto lg:justify-end">
          <StatsFiltersBar
            filters={filters}
            onUpdateFilters={onUpdateFilters}
            sessions={sessions}
            subsets={subsets}
          />
          <SavedViewsMenu filters={filters} />
        </div>
      </div>

      <TabsList className="w-full justify-start overflow-x-auto sm:w-fit">
        {STATS_TABS.map((tab) => (
          <TabsTrigger key={tab} value={tab}>
            {TAB_LABELS[tab]}
          </TabsTrigger>
        ))}
      </TabsList>
    </div>
  );
}
