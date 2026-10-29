import { useLiveQuery } from "dexie-react-hooks";
import { BarChart3, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { db } from "@/db/database";
import { STATS_RANGE_OPTIONS, type StatsRange } from "@/lib/stats/time-range";
import { AlgorithmsTab } from "./AlgorithmsTab";
import { MemoTab } from "./MemoTab";
import { OverviewTab } from "./OverviewTab";
import { TimerTab } from "./TimerTab";
import type { StatsData } from "./stats-data";

export function StatsPage() {
  const [range, setRange] = useState<StatsRange>("all");
  const [activeTab, setActiveTab] = useState<string>("overview");
  const now = Date.now();

  const handleTabChange = (val: string) => {
    setActiveTab(val);
    const main = document.querySelector("main");
    if (main) {
      main.scrollTo({ top: 0, behavior: "instant" });
    }
  };

  const data = useLiveQuery(async (): Promise<StatsData> => {
    const [
      timerSolves,
      algorithmAttempts,
      sessions,
      memoPairs,
      algorithms,
      memoReviews,
    ] = await Promise.all([
      db.solves.where("trainerType").equals("timer").toArray(),
      db.solves.where("trainerType").equals("algorithm").toArray(),
      db.sessions.toArray(),
      db.memoPairs.toArray(),
      db.algorithms.toArray(),
      db.memoReviews.toArray(),
    ]);

    return {
      timerSolves,
      algorithmAttempts,
      sessions,
      memoPairs,
      algorithms,
      memoReviews,
    };
  }, []);

  return (
    <div className="w-full space-y-6">
      {/* Static page header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <BarChart3 className="size-5 text-muted-foreground" />
            Statistics
          </h1>
          <p className="text-sm text-muted-foreground">
            Local practice analytics for timer, memo, and algorithm training.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label
            htmlFor="stats-range"
            className="text-xs font-medium uppercase tracking-wide text-muted-foreground"
          >
            Range
          </label>
          <Select
            value={range}
            onValueChange={(value) => setRange(value as StatsRange)}
          >
            <SelectTrigger id="stats-range" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATS_RANGE_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full space-y-6">
        <TabsList className="w-full justify-start overflow-x-auto sm:w-fit">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="timer">Timer</TabsTrigger>
          <TabsTrigger value="memo">Memo</TabsTrigger>
          <TabsTrigger value="algorithms">Algorithms</TabsTrigger>
        </TabsList>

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
              <OverviewTab data={data} range={range} now={now} />
            </TabsContent>
            <TabsContent value="timer" className="mt-0 focus-visible:outline-none">
              <TimerTab data={data} range={range} now={now} />
            </TabsContent>
            <TabsContent value="memo" className="mt-0 focus-visible:outline-none">
              <MemoTab data={data} range={range} now={now} />
            </TabsContent>
            <TabsContent value="algorithms" className="mt-0 focus-visible:outline-none">
              <AlgorithmsTab data={data} range={range} now={now} />
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  );
}

export default StatsPage;
