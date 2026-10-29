import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDuration, type TimerStatsSummary } from "@/lib/timer/solve-stats";
import { cn } from "@/lib/utils";

function formatStat(value: number | null): string {
  return value === null ? "--" : formatDuration(value);
}

function StatTile({
  label,
  value,
  className,
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-md border bg-muted/20 px-2 py-1.5",
        className,
      )}
    >
      <div className="truncate text-[10px] uppercase tracking-wide text-muted-foreground">
        {label}
      </div>
      <div className="mt-0.5 truncate font-mono text-sm font-semibold tabular-nums">
        {value}
      </div>
    </div>
  );
}

export function TimerCompactStats({ stats }: { stats: TimerStatsSummary }) {
  return (
    <div className="grid shrink-0 grid-cols-4 gap-2 lg:hidden [@media(max-height:620px)]:hidden">
      <StatTile label="Best" value={formatStat(stats.bestMs)} />
      <StatTile label="Mean" value={formatStat(stats.averageMs)} />
      <StatTile label="Ao5" value={formatStat(stats.ao5Ms)} />
      <StatTile label="Ao100" value={formatStat(stats.ao100Ms)} />
    </div>
  );
}

export function TimerStats({ stats }: { stats: TimerStatsSummary }) {
  return (
    <Card className="shrink-0">
      <CardHeader className="p-4 pb-2">
        <CardTitle className="text-sm">Session stats</CardTitle>
        <p className="text-xs text-muted-foreground">
          {stats.totalCount === 0
            ? "No solves in this session yet."
            : `${stats.totalCount} solve${stats.totalCount === 1 ? "" : "s"} in this session.`}
        </p>
      </CardHeader>
      <CardContent className="grid grid-cols-3 gap-2 p-4 pt-0">
        <StatTile label="Solves" value={String(stats.totalCount)} />
        <StatTile label="Best" value={formatStat(stats.bestMs)} />
        <StatTile label="Mean" value={formatStat(stats.averageMs)} />
        <StatTile label="Ao5" value={formatStat(stats.ao5Ms)} />
        <StatTile label="Ao12" value={formatStat(stats.ao12Ms)} />
        <StatTile label="Ao100" value={formatStat(stats.ao100Ms)} />
        <div className="col-span-3 grid grid-cols-2 gap-2 rounded-md border bg-muted/20 px-2 py-1.5">
          <div className="min-w-0">
            <div className="truncate text-[10px] uppercase tracking-wide text-muted-foreground">
              Memo avg
            </div>
            <div className="mt-0.5 truncate font-mono text-sm font-semibold tabular-nums">
              {formatStat(stats.averageMemoMs)}
            </div>
          </div>
          <div className="min-w-0">
            <div className="truncate text-[10px] uppercase tracking-wide text-muted-foreground">
              Exec avg
            </div>
            <div className="mt-0.5 truncate font-mono text-sm font-semibold tabular-nums">
              {formatStat(stats.averageExecMs)}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
