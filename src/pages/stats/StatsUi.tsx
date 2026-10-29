import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function MetricCard({
  label,
  value,
  hint,
  delta,
  deltaLabel,
  lowerIsBetter = false,
  icon: Icon,
}: {
  label: string;
  value: string;
  hint?: string;
  delta?: number | null;
  deltaLabel?: string;
  lowerIsBetter?: boolean;
  icon?: LucideIcon;
}) {
  const hasDelta = delta !== null && delta !== undefined && Number.isFinite(delta);
  const improving = hasDelta
    ? lowerIsBetter
      ? delta < 0
      : delta > 0
    : null;
  const DeltaIcon =
    !hasDelta || Math.abs(delta) < 0.5
      ? ArrowRight
      : delta > 0
        ? ArrowUpRight
        : ArrowDownRight;

  return (
    <Card className="min-w-0 h-full">
      <CardContent className="flex h-full flex-col justify-between p-4">
        <div>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {label}
            </div>
            {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" />}
          </div>
          <div className="mt-2 truncate text-2xl font-semibold tabular-nums">{value}</div>
        </div>
        <div className="mt-2 flex min-h-4 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {hasDelta && (
            <span
              className={cn(
                "inline-flex items-center gap-0.5 font-medium",
                improving === true && "text-emerald-600 dark:text-emerald-400",
                improving === false && "text-rose-600 dark:text-rose-400",
              )}
            >
              <DeltaIcon className="size-3" />
              {Math.abs(delta).toFixed(1)}%
            </span>
          )}
          {(deltaLabel || hint) && (
            <span className="truncate" title={deltaLabel ?? hint}>
              {deltaLabel ?? hint}
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function ChartCard({
  title,
  description,
  action,
  children,
  className,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 p-4 pb-2">
        <div className="min-w-0 space-y-1">
          <CardTitle className="text-sm">{title}</CardTitle>
          {description && (
            <CardDescription className="text-xs">{description}</CardDescription>
          )}
        </div>
        {action}
      </CardHeader>
      <CardContent className="p-4 pt-2">{children}</CardContent>
    </Card>
  );
}

export function EmptyChart({
  message,
  icon: Icon,
}: {
  message: string;
  icon?: LucideIcon;
}) {
  return (
    <div className="flex h-60 flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center text-sm text-muted-foreground">
      {Icon && <Icon className="size-5" />}
      <p className="max-w-xs px-4">{message}</p>
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: "neutral" | "success" | "warning" | "danger" | "info";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
        tone === "neutral" && "border-border bg-muted/50 text-muted-foreground",
        tone === "success" &&
          "border-emerald-600/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
        tone === "warning" &&
          "border-amber-600/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
        tone === "danger" &&
          "border-rose-600/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
        tone === "info" &&
          "border-sky-600/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function ProgressBar({
  value,
  className,
}: {
  value: number | null;
  className?: string;
}) {
  const percent = value === null ? 0 : Math.min(100, Math.max(0, value * 100));
  return (
    <div className={cn("h-2 overflow-hidden rounded-full bg-muted", className)}>
      <div
        className="h-full rounded-full bg-primary transition-[width]"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

export function SectionHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {description && (
          <p className="text-sm text-muted-foreground">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}
