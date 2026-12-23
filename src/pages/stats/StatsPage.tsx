import { Activity, Layers3, LoaderCircle } from "lucide-react";
import { useMemo } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { Card, CardContent } from "@/components/ui/card";
import {
  Tabs,
  TabsContent,
} from "@/components/ui/tabs";
import { analyzeDataHealth } from "@/lib/stats/data-health";
import {
  parseStatsSearchParams,
  serializeStatsSearchParams,
  type StatsFilterState,
  type StatsTab,
} from "@/lib/stats/global-filters";
import { useStatsData } from "@/lib/stats/queries";
import {
  filterByWindow,
  resolveCompareWindow,
  resolveTimeWindow,
} from "@/lib/stats/time-range";
import { AlgorithmsTab } from "./AlgorithmsTab";
import { MemoTab } from "./MemoTab";
import { OverviewTab } from "./OverviewTab";
import { StatsHeader } from "./StatsHeader";
import { DataHealthBanner } from "./StatsUi";
import { TimerTab } from "./TimerTab";
import type { StatsCompareData, StatsData } from "./stats-data";

function StatsPlaceholderTab({
  title,
  description,
  icon: Icon,
}: {
  title: string;
  description: string;
  icon: typeof Activity;
}) {
  return (
    <Card>
      <CardContent className="flex min-h-40 flex-col items-center justify-center gap-2 p-6 text-center text-sm text-muted-foreground">
        <Icon className="size-5" />
        <p className="font-medium text-foreground">{title}</p>
        <p className="font-medium text-foreground">Collecting data</p>
        <p className="max-w-md text-xs">{description}</p>
      </CardContent>
    </Card>
  );
}

export function StatsPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const filters = parseStatsSearchParams(searchParams);
  const queryData = useStatsData(filters);
  const now = useMemo(
    () => Date.now(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      queryData,
      filters.range,
      filters.customStart,
      filters.customEnd,
      filters.compareEnabled,
      filters.compareMode,
      filters.compareStart,
      filters.compareEnd,
      filters.compareSessionId,
    ],
  );

  const primaryWindow = useMemo(
    () =>
      resolveTimeWindow(filters.range, now, {
        start: filters.customStart,
        end: filters.customEnd,
      }),
    [filters.customEnd, filters.customStart, filters.range, now],
  );
  const compareWindow = useMemo(
    () =>
      filters.compareEnabled && !filters.compareSessionId
        ? resolveCompareWindow(
            primaryWindow,
            filters.compareMode,
            {
              start: filters.compareStart,
              end: filters.compareEnd,
            },
            now,
          )
        : null,
    [
      filters.compareEnabled,
      filters.compareEnd,
      filters.compareMode,
      filters.compareSessionId,
      filters.compareStart,
      now,
      primaryWindow,
    ],
  );

  const compareData = useMemo<StatsCompareData | null>(() => {
    if (!queryData || !filters.compareEnabled) return null;

    if (filters.compareSessionId) {
      const session = queryData.sessions.find(
        (candidate) => candidate.id === filters.compareSessionId,
      );
      const timerSource =
        queryData.compareSessionTimerSolves ??
        queryData.timerSolves.filter(
          (solve) => solve.sessionId === filters.compareSessionId,
        );
      const algSource =
        queryData.compareSessionAlgorithmAttempts ??
        queryData.algorithmAttempts.filter(
          (attempt) => attempt.sessionId === filters.compareSessionId,
        );
      const memoSource =
        queryData.compareSessionMemoReviews ??
        queryData.memoReviews.filter(
          (review) => review.sessionId === filters.compareSessionId,
        );

      return {
        label: session ? `Collection: ${session.name}` : "Collection",
        window: primaryWindow,
        sessionId: filters.compareSessionId,
        timerSolves: primaryWindow
          ? filterByWindow(timerSource, primaryWindow)
          : timerSource.filter((solve) => solve.timestamp <= now),
        algorithmAttempts: primaryWindow
          ? filterByWindow(algSource, primaryWindow)
          : algSource.filter((attempt) => attempt.timestamp <= now),
        memoReviews: primaryWindow
          ? filterByWindow(memoSource, primaryWindow)
          : memoSource.filter((review) => review.timestamp <= now),
        scrambleAttempts: [],
        cubieAttempts: [],
      };
    }

    if (compareWindow === null) return null;

    return {
      label:
        filters.compareMode === "custom" ? "Custom range" : "Previous period",
      window: compareWindow,
      timerSolves: filterByWindow(queryData.timerSolves, compareWindow),
      algorithmAttempts: filterByWindow(
        queryData.algorithmAttempts,
        compareWindow,
      ),
      memoReviews: filterByWindow(queryData.memoReviews, compareWindow),
      scrambleAttempts: filterByWindow(
        queryData.scrambleAttempts,
        compareWindow,
      ),
      cubieAttempts: filterByWindow(queryData.cubieAttempts, compareWindow),
    };
  }, [
    compareWindow,
    filters.compareEnabled,
    filters.compareMode,
    filters.compareSessionId,
    now,
    primaryWindow,
    queryData,
  ]);

  const data = useMemo<StatsData | undefined>(
    () =>
      queryData
        ? {
            ...queryData,
            primaryWindow,
            compareWindow,
            compareData,
            dataHealth: analyzeDataHealth(queryData, now),
          }
        : undefined,
    [compareData, compareWindow, now, primaryWindow, queryData],
  );

  const updateFilters = (next: StatsFilterState) => {
    const params = serializeStatsSearchParams(next);
    const search = params.toString();
    const nextSearch = search ? `?${search}` : "";
    if (nextSearch === location.search) return;
    navigate(
      { pathname: location.pathname, search: nextSearch },
      { replace: false },
    );
  };

  const handleTabChange = (value: string) => {
    const tab = value as StatsTab;
    updateFilters({ ...filters, tab });
    const main = document.querySelector("main");
    if (main) {
      main.scrollTo({ top: 0, behavior: "instant" });
    }
  };

  return (
    <div className="w-full space-y-6">
      <Tabs
        value={filters.tab}
        onValueChange={handleTabChange}
        className="w-full space-y-6"
      >
        <StatsHeader
          filters={filters}
          onUpdateFilters={updateFilters}
          sessions={data?.sessions}
          subsets={data?.subsets}
        />

        {data !== undefined && filters.tab !== "overview" && (
          <DataHealthBanner issues={data.dataHealth} />
        )}

        {data !== undefined &&
          filters.compareEnabled &&
          data.compareData === null && (
            <div
              role="status"
              className="rounded-lg border border-dashed bg-muted/30 px-3 py-2 text-xs text-muted-foreground"
            >
              Compare is enabled, but “All time” has no previous period. Choose a
              bounded range (such as Last 30 days), a Custom compare range, or a
              Collection to compare against.
            </div>
          )}

        {data === undefined ? (
          <Card>
            <CardContent className="flex min-h-80 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
              <LoaderCircle className="size-6 animate-spin" />
              Loading statistics...
            </CardContent>
          </Card>
        ) : (
          <>
            <TabsContent value="overview" className="mt-0 focus-visible:outline-none">
              <OverviewTab
                data={data}
                range={filters.range}
                now={now}
                filters={filters}
                onUpdateFilters={updateFilters}
              />
            </TabsContent>
            <TabsContent value="solves" className="mt-0 focus-visible:outline-none">
              <TimerTab
                data={data}
                range={filters.range}
                now={now}
                filters={filters}
                onUpdateFilters={updateFilters}
              />
            </TabsContent>
            <TabsContent value="memo" className="mt-0 focus-visible:outline-none">
              <MemoTab
                data={data}
                range={filters.range}
                now={now}
                filters={filters}
                onUpdateFilters={updateFilters}
              />
            </TabsContent>
            <TabsContent value="algorithms" className="mt-0 focus-visible:outline-none">
              <AlgorithmsTab
                data={data}
                range={filters.range}
                now={now}
                filters={filters}
                onUpdateFilters={updateFilters}
              />
            </TabsContent>
            <TabsContent value="scramble" className="mt-0 focus-visible:outline-none">
              <StatsPlaceholderTab
                title="Scramble"
                description="Scramble verification accuracy, error types, and per-buffer breakdowns will appear here as attempts are recorded."
                icon={Activity}
              />
            </TabsContent>
            <TabsContent value="cubie" className="mt-0 focus-visible:outline-none">
              <StatsPlaceholderTab
                title="Cubie"
                description="Per-letter accuracy, latency, and confusion patterns will appear here as cubie attempts are recorded."
                icon={Layers3}
              />
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  );
}

export default StatsPage;
