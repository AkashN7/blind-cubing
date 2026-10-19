import { useLiveQuery } from "dexie-react-hooks";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/db/database";
import { summarizeTimerStats } from "@/lib/timer/solve-stats";
import { summarizeTimerTrends } from "@/lib/timer/trend-analytics";

export function StatsPage() {
  const solves = useLiveQuery(() => db.solves.orderBy("timestamp").reverse().toArray(), []) ?? [];
  const sessions = useLiveQuery(() => db.sessions.toArray(), []) ?? [];
  const timerSolves = solves.filter((solve) => solve.trainerType === "timer");
  const recentTimes = timerSolves
    .filter((solve) => solve.penalty !== "DNF")
    .map((solve) => solve.totalTimeMs)
    .slice(0, 12);

  const summary = summarizeTimerStats(timerSolves.map((solve) => ({
    totalTimeMs: solve.totalTimeMs,
    penalty: solve.penalty,
  })));
  const trends = summarizeTimerTrends(recentTimes, 5);
  const completed = solves.filter((solve) => solve.correct !== undefined).length;
  const accuracy = completed > 0
    ? `${((solves.filter((solve) => solve.correct).length / completed) * 100).toFixed(0)}%`
    : "0%";
  const maxRecentTrendValue = Math.max(30_000, ...trends.byDay.map((entry) => entry.value));
  const sessionHistory = sessions
    .map((session) => {
      const sessionSolves = timerSolves.filter((solve) => solve.sessionId === session.id);
      return {
        id: session.id,
        name: session.name,
        count: sessionSolves.length,
        summary: summarizeTimerStats(sessionSolves.map((solve) => ({
          totalTimeMs: solve.totalTimeMs,
          penalty: solve.penalty,
        }))),
        latestAt: sessionSolves[0]?.timestamp ?? 0,
      };
    })
    .filter((session) => session.count > 0)
    .sort((left, right) => right.latestAt - left.latestAt)
    .slice(0, 6);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Statistics</h1>
        <p className="text-sm text-muted-foreground">
          Practice analytics across recent timer attempts and training outcomes.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <Card>
          <CardHeader>
            <CardTitle>Timer solves</CardTitle>
          </CardHeader>
          <CardContent className="text-3xl font-semibold">{timerSolves.length}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Best</CardTitle>
          </CardHeader>
          <CardContent className="text-3xl font-semibold">{summary.bestMs === null ? "-" : (summary.bestMs / 1000).toFixed(2) + "s"}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Average</CardTitle>
          </CardHeader>
          <CardContent className="text-3xl font-semibold">{summary.averageMs === null ? "-" : (summary.averageMs / 1000).toFixed(2) + "s"}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Median</CardTitle>
          </CardHeader>
          <CardContent className="text-3xl font-semibold">{trends.medianMs === null ? "-" : (trends.medianMs / 1000).toFixed(2) + "s"}</CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Accuracy</CardTitle>
          </CardHeader>
          <CardContent className="text-3xl font-semibold">{accuracy}</CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Performance windows</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span>Ao5</span>
              <span>{summary.ao5Ms === null ? "-" : (summary.ao5Ms / 1000).toFixed(2) + "s"}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Ao12</span>
              <span>{summary.ao12Ms === null ? "-" : (summary.ao12Ms / 1000).toFixed(2) + "s"}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Recent average</span>
              <span>{trends.recentAverageMs === null ? "-" : (trends.recentAverageMs / 1000).toFixed(2) + "s"}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Trend</span>
              <span>{trends.trend >= 0 ? "+" : ""}{trends.trend.toFixed(1)}%</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Best of recent</span>
              <span>{trends.recentBestMs === null ? "-" : (trends.recentBestMs / 1000).toFixed(2) + "s"}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Worst of recent</span>
              <span>{trends.recentWorstMs === null ? "-" : (trends.recentWorstMs / 1000).toFixed(2) + "s"}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent solve trend</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {trends.byDay.length > 0 ? (
              trends.byDay.slice(-6).map((point, index) => (
                <div key={`${point.label}-${index}`} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span>{point.label}</span>
                    <span>{(point.value / 1000).toFixed(2)}s</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary/80"
                      style={{ width: `${Math.min(100, Math.max(12, (point.value / maxRecentTrendValue) * 100))}%` }}
                    />
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">No recent solve data yet.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {trends.rollingAverages.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Rolling averages</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {trends.rollingAverages.slice(-8).map((average, index) => (
                <div key={`${average}-${index}`} className="rounded-full border bg-muted/30 px-2 py-1 text-xs">
                  {index + 1}: {(average / 1000).toFixed(2)}s
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Recent sessions</CardTitle>
        </CardHeader>
        <CardContent>
          {sessionHistory.length > 0 ? (
            <div className="space-y-3">
              {sessionHistory.map((session) => (
                <div key={session.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b pb-3 text-sm last:border-0 last:pb-0">
                  <span className="min-w-32 flex-1 truncate font-medium">{session.name}</span>
                  <span className="text-muted-foreground">{session.count} solves</span>
                  <span>Avg {session.summary.averageMs === null ? "-" : `${(session.summary.averageMs / 1000).toFixed(2)}s`}</span>
                  <span>Best {session.summary.bestMs === null ? "-" : `${(session.summary.bestMs / 1000).toFixed(2)}s`}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Timer sessions will appear here after you record solves.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
