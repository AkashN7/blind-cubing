import {
  ChevronDown,
  GitCompareArrows,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type {
  BldMethod,
  PieceType,
  Session,
  TrainingSubset,
} from "@/db/database";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import { MEMO_TRAINING_MODE_LABELS } from "@/lib/memo/memo-progress";
import {
  DEFAULT_STATS_FILTER_STATE,
  parseStatsSearchParams,
  serializeStatsSearchParams,
  type StatsFilterState,
  type StatsOutcome,
} from "@/lib/stats/global-filters";
import {
  STATS_RANGE_OPTIONS,
  getRangeLabel,
  type StatsRange,
} from "@/lib/stats/time-range";

const METHOD_VALUES: readonly BldMethod[] = ["op", "m2", "3style"];
const PIECE_TYPE_OPTIONS: ReadonlyArray<{ value: PieceType; label: string }> = [
  { value: "corner", label: "Corners" },
  { value: "edge", label: "Edges" },
];
const OUTCOME_OPTIONS: ReadonlyArray<{
  value: Exclude<StatsOutcome, "all">;
  label: string;
}> = [
  { value: "valid", label: "Valid" },
  { value: "dnf", label: "DNF" },
  { value: "plus2", label: "+2" },
  { value: "correct", label: "Correct" },
  { value: "incorrect", label: "Incorrect" },
  { value: "revealed", label: "Revealed" },
  { value: "unassisted", label: "Unassisted" },
  { value: "hinted", label: "Hinted" },
  { value: "fail", label: "Fail" },
];
const WEEKDAY_LABELS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

function toDateInputValue(timestamp: number | undefined): string {
  if (timestamp === undefined || !Number.isFinite(timestamp)) return "";
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function parseDateInputValue(value: string): number | undefined {
  if (!value) return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return undefined;
  const timestamp = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  ).getTime();
  return Number.isFinite(timestamp) ? timestamp : undefined;
}

function formatDateValue(timestamp: number | undefined): string {
  return timestamp === undefined ? "…" : toDateInputValue(timestamp);
}

function formatCustomRangeLabel(
  start: number | undefined,
  end: number | undefined,
): string {
  if (start === undefined && end === undefined) return "Custom";
  return `${formatDateValue(start)} – ${formatDateValue(end)}`;
}

function normalizeState(state: StatsFilterState): StatsFilterState {
  return parseStatsSearchParams(serializeStatsSearchParams(state));
}

interface ChipOption {
  label: string;
  onSelect: () => void;
}

interface ActiveChip {
  id: string;
  keyLabel: string;
  valueLabel: string;
  options?: ChipOption[];
  onRemove: () => void;
}

function FilterChip({
  chip,
  open,
  onToggle,
}: {
  chip: ActiveChip;
  open: boolean;
  onToggle: () => void;
}) {
  const label = (
    <>
      <span className="font-medium">{chip.keyLabel}:</span>{" "}
      <span>{chip.valueLabel}</span>
    </>
  );

  return (
    <div className="inline-flex items-center rounded-full border bg-background text-xs shadow-xs">
      {chip.options ? (
        <div className="relative">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={open}
            className="inline-flex items-center gap-1 rounded-l-full py-1 pl-2.5 pr-1.5 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
            onClick={onToggle}
          >
            {label}
            <ChevronDown className="size-3 text-muted-foreground" />
          </button>
          {open && (
            <div
              role="menu"
              aria-label={`${chip.keyLabel} options`}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  onToggle();
                }
              }}
              className="absolute left-0 z-40 mt-1 max-h-64 w-56 overflow-y-auto rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md"
            >
              {chip.options.map((option) => (
                <button
                  key={option.label}
                  type="button"
                  role="menuitem"
                  className="block w-full truncate rounded-sm px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:bg-accent"
                  onClick={option.onSelect}
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <span className="py-1 pl-2.5 pr-1.5">{label}</span>
      )}
      <button
        type="button"
        aria-label={`Remove ${chip.keyLabel} filter`}
        className="rounded-r-full py-1 pl-1 pr-2 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        onClick={chip.onRemove}
      >
        <X className="size-3" />
      </button>
    </div>
  );
}

function FilterField({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1">
      <Label
        htmlFor={id}
        className="text-[11px] uppercase tracking-wide text-muted-foreground"
      >
        {label}
      </Label>
      {children}
    </div>
  );
}

export function StatsFiltersBar({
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
  const [panelOpen, setPanelOpen] = useState(false);
  const [openChipId, setOpenChipId] = useState<string | null>(null);

  const update = (patch: Partial<StatsFilterState>) => {
    setOpenChipId(null);
    onUpdateFilters({ ...filters, ...patch });
  };

  const compareTarget = !filters.compareEnabled
    ? "off"
    : filters.compareSessionId
      ? "collection"
      : filters.compareMode === "custom"
        ? "custom"
        : "previous";

  const handleCompareToggle = () => {
    if (filters.compareEnabled) {
      update({
        compareEnabled: false,
        compareMode: "previous",
        compareStart: undefined,
        compareEnd: undefined,
        compareSessionId: undefined,
      });
    } else {
      update({ compareEnabled: true });
    }
  };

  const handleCompareTarget = (value: string) => {
    if (value === "collection") {
      const fallbackSessionId =
        sessions.find((session) => session.id !== filters.sessionId)?.id ??
        sessions[0]?.id;
      update({
        compareEnabled: true,
        compareMode: "previous",
        compareStart: undefined,
        compareEnd: undefined,
        compareSessionId: filters.compareSessionId ?? fallbackSessionId,
      });
      return;
    }
    if (value === "custom") {
      update({
        compareEnabled: true,
        compareMode: "custom",
        compareSessionId: undefined,
      });
      return;
    }
    update({
      compareEnabled: true,
      compareMode: "previous",
      compareStart: undefined,
      compareEnd: undefined,
      compareSessionId: undefined,
    });
  };

  const handleRange = (value: StatsRange) => {
    update({
      range: value,
      ...(value === "custom"
        ? {}
        : { customStart: undefined, customEnd: undefined }),
    });
  };

  const sessionName = (id: string) =>
    sessions.find((session) => session.id === id)?.name ?? id;
  const subsetName = (id: string) =>
    subsets.find((subset) => subset.id === id)?.name ?? id;

  const chips: ActiveChip[] = [];

  if (filters.range !== "all") {
    chips.push({
      id: "range",
      keyLabel: "Range",
      valueLabel:
        filters.range === "custom"
          ? formatCustomRangeLabel(filters.customStart, filters.customEnd)
          : getRangeLabel(filters.range),
      options: STATS_RANGE_OPTIONS.filter(
        (option) => option.value !== filters.range,
      ).map((option) => ({
        label: option.label,
        onSelect: () => handleRange(option.value),
      })),
      onRemove: () =>
        update({
          range: "all",
          customStart: undefined,
          customEnd: undefined,
        }),
    });
  }

  if (filters.compareEnabled) {
    const compareLabel = filters.compareSessionId
      ? `Collection: ${sessionName(filters.compareSessionId)}`
      : filters.compareMode === "custom"
        ? `Custom (${formatCustomRangeLabel(filters.compareStart, filters.compareEnd)})`
        : "Previous period";
    chips.push({
      id: "compare",
      keyLabel: "Compare",
      valueLabel: compareLabel,
      options: [
        {
          label: "Previous period",
          onSelect: () => handleCompareTarget("previous"),
        },
        {
          label: "Custom range",
          onSelect: () => handleCompareTarget("custom"),
        },
        ...sessions.map((session) => ({
          label: `Collection: ${session.name}`,
          onSelect: () =>
            update({
              compareEnabled: true,
              compareMode: "previous",
              compareStart: undefined,
              compareEnd: undefined,
              compareSessionId: session.id,
            }),
        })),
      ],
      onRemove: () =>
        update({
          compareEnabled: false,
          compareMode: "previous",
          compareStart: undefined,
          compareEnd: undefined,
          compareSessionId: undefined,
        }),
    });
  }

  if (filters.sessionId) {
    chips.push({
      id: "session",
      keyLabel: "Collection",
      valueLabel: sessionName(filters.sessionId),
      options: sessions.map((session) => ({
        label: session.name,
        onSelect: () => update({ sessionId: session.id }),
      })),
      onRemove: () => update({ sessionId: undefined }),
    });
  }

  if (filters.method) {
    chips.push({
      id: "method",
      keyLabel: "Method",
      valueLabel: METHOD_LABELS[filters.method],
      options: METHOD_VALUES.filter((method) => method !== filters.method).map(
        (method) => ({
          label: METHOD_LABELS[method],
          onSelect: () => update({ method }),
        }),
      ),
      onRemove: () => update({ method: undefined }),
    });
  }

  if (filters.pieceType) {
    const current = PIECE_TYPE_OPTIONS.find(
      (option) => option.value === filters.pieceType,
    );
    chips.push({
      id: "pieceType",
      keyLabel: "Piece",
      valueLabel: current?.label ?? filters.pieceType,
      options: PIECE_TYPE_OPTIONS.filter(
        (option) => option.value !== filters.pieceType,
      ).map((option) => ({
        label: option.label,
        onSelect: () => update({ pieceType: option.value }),
      })),
      onRemove: () => update({ pieceType: undefined }),
    });
  }

  if (filters.memoMode) {
    chips.push({
      id: "memoMode",
      keyLabel: "Direction",
      valueLabel: MEMO_TRAINING_MODE_LABELS[filters.memoMode],
      options: (["pair-to-word", "word-to-pair"] as const)
        .filter((mode) => mode !== filters.memoMode)
        .map((mode) => ({
          label: MEMO_TRAINING_MODE_LABELS[mode],
          onSelect: () => update({ memoMode: mode }),
        })),
      onRemove: () => update({ memoMode: undefined }),
    });
  }

  if (filters.subsetId) {
    chips.push({
      id: "subsetId",
      keyLabel: "Subset",
      valueLabel: subsetName(filters.subsetId),
      options: subsets
        .filter((subset) => subset.id !== filters.subsetId)
        .map((subset) => ({
          label: subset.name,
          onSelect: () => update({ subsetId: subset.id }),
        })),
      onRemove: () => update({ subsetId: undefined }),
    });
  }

  if (filters.outcome) {
    const current = OUTCOME_OPTIONS.find(
      (option) => option.value === filters.outcome,
    );
    chips.push({
      id: "outcome",
      keyLabel: "Outcome",
      valueLabel: current?.label ?? filters.outcome,
      options: OUTCOME_OPTIONS.filter(
        (option) => option.value !== filters.outcome,
      ).map((option) => ({
        label: option.label,
        onSelect: () => update({ outcome: option.value }),
      })),
      onRemove: () => update({ outcome: undefined }),
    });
  }

  if (filters.dayKey) {
    chips.push({
      id: "dayKey",
      keyLabel: "Day",
      valueLabel: filters.dayKey,
      onRemove: () => update({ dayKey: undefined }),
    });
  }

  if (filters.weekday !== undefined) {
    chips.push({
      id: "weekday",
      keyLabel: "Weekday",
      valueLabel: WEEKDAY_LABELS[filters.weekday] ?? String(filters.weekday),
      options: WEEKDAY_LABELS.map((label, weekday) => ({ label, weekday }))
        .filter(({ weekday }) => weekday !== filters.weekday)
        .map(({ label, weekday }) => ({
          label,
          onSelect: () => update({ weekday }),
        })),
      onRemove: () => update({ weekday: undefined }),
    });
  }

  if (filters.hour !== undefined) {
    chips.push({
      id: "hour",
      keyLabel: "Hour",
      valueLabel: `${String(filters.hour).padStart(2, "0")}:00`,
      options: Array.from({ length: 24 }, (_, hour) => hour)
        .filter((hour) => hour !== filters.hour)
        .map((hour) => ({
          label: `${String(hour).padStart(2, "0")}:00`,
          onSelect: () => update({ hour }),
        })),
      onRemove: () => update({ hour: undefined }),
    });
  }

  if (filters.pairId) {
    chips.push({
      id: "pairId",
      keyLabel: "Pair",
      valueLabel: filters.pairId,
      onRemove: () => update({ pairId: undefined }),
    });
  }

  if (filters.verifiedOnly) {
    chips.push({
      id: "verifiedOnly",
      keyLabel: "Verified only",
      valueLabel: "On",
      onRemove: () => update({ verifiedOnly: false }),
    });
  }

  if (filters.includePreReset) {
    chips.push({
      id: "includePreReset",
      keyLabel: "Pre-reset history",
      valueLabel: "Included",
      onRemove: () => update({ includePreReset: false }),
    });
  }

  const clearAll = () => {
    setOpenChipId(null);
    const cleared: StatsFilterState = {
      ...DEFAULT_STATS_FILTER_STATE,
      tab: filters.tab,
      ...(filters.subTab ? { subTab: filters.subTab } : {}),
    };
    onUpdateFilters(normalizeState(cleared));
  };

  const filterButtonLabel =
    chips.length > 0 ? `Filters (${chips.length})` : "Filters";

  return (
    <div className="flex w-full flex-col gap-2 lg:w-auto lg:items-end">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <Label
            htmlFor="stats-range"
            className="text-[11px] uppercase tracking-wide text-muted-foreground"
          >
            Range
          </Label>
          <Select value={filters.range} onValueChange={(value) => handleRange(value as StatsRange)}>
            <SelectTrigger id="stats-range" aria-label="Range" className="w-36">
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

        {filters.range === "custom" && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <Label htmlFor="stats-custom-start" className="text-[11px] uppercase tracking-wide text-muted-foreground">
                From
              </Label>
              <Input
                id="stats-custom-start"
                type="date"
                aria-label="Custom range start"
                className="h-9 w-36"
                value={toDateInputValue(filters.customStart)}
                onChange={(event) => {
                  const customStart = parseDateInputValue(event.target.value);
                  update({ range: "custom", customStart });
                }}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <Label htmlFor="stats-custom-end" className="text-[11px] uppercase tracking-wide text-muted-foreground">
                To
              </Label>
              <Input
                id="stats-custom-end"
                type="date"
                aria-label="Custom range end"
                className="h-9 w-36"
                value={toDateInputValue(filters.customEnd)}
                onChange={(event) => {
                  const customEnd = parseDateInputValue(event.target.value);
                  update({ range: "custom", customEnd });
                }}
              />
            </div>
          </div>
        )}

        <Button
          type="button"
          variant={filters.compareEnabled ? "default" : "outline"}
          aria-pressed={filters.compareEnabled}
          onClick={handleCompareToggle}
        >
          <GitCompareArrows className="size-4" />
          Compare
        </Button>

        {filters.compareEnabled && (
          <Select value={compareTarget} onValueChange={handleCompareTarget}>
            <SelectTrigger aria-label="Compare against" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="previous">Previous period</SelectItem>
              <SelectItem value="custom">Custom range</SelectItem>
              <SelectItem value="collection" disabled={sessions.length === 0}>
                Collection
              </SelectItem>
            </SelectContent>
          </Select>
        )}

        {filters.compareEnabled && compareTarget === "collection" && (
          <Select
            value={filters.compareSessionId ?? ""}
            onValueChange={(value) =>
              update({ compareEnabled: true, compareSessionId: value })
            }
          >
            <SelectTrigger aria-label="Compare collection" className="w-44">
              <SelectValue placeholder="Choose collection" />
            </SelectTrigger>
            <SelectContent>
              {sessions.map((session) => (
                <SelectItem key={session.id} value={session.id}>
                  {session.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {filters.compareEnabled && compareTarget === "custom" && (
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="date"
              aria-label="Compare range start"
              className="h-9 w-36"
              value={toDateInputValue(filters.compareStart)}
              onChange={(event) =>
                update({
                  compareEnabled: true,
                  compareMode: "custom",
                  compareStart: parseDateInputValue(event.target.value),
                })
              }
            />
            <Input
              type="date"
              aria-label="Compare range end"
              className="h-9 w-36"
              value={toDateInputValue(filters.compareEnd)}
              onChange={(event) =>
                update({
                  compareEnabled: true,
                  compareMode: "custom",
                  compareEnd: parseDateInputValue(event.target.value),
                })
              }
            />
          </div>
        )}

        <Button
          type="button"
          variant="outline"
          aria-expanded={panelOpen}
          aria-controls="stats-filter-panel"
          onClick={() => setPanelOpen((open) => !open)}
        >
          <SlidersHorizontal className="size-4" />
          {filterButtonLabel}
        </Button>
      </div>

      {panelOpen && (
        <div
          id="stats-filter-panel"
          className="grid w-full gap-3 rounded-lg border bg-card p-3 shadow-xs sm:grid-cols-2 lg:w-[44rem] lg:grid-cols-3"
        >
          <FilterField id="stats-filter-session" label="Collection">
            <Select
              value={filters.sessionId ?? "all"}
              onValueChange={(value) =>
                update({ sessionId: value === "all" ? undefined : value })
              }
            >
              <SelectTrigger id="stats-filter-session" aria-label="Collection">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All collections</SelectItem>
                {sessions.map((session) => (
                  <SelectItem key={session.id} value={session.id}>
                    {session.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField id="stats-filter-method" label="Method">
            <Select
              value={filters.method ?? "all"}
              onValueChange={(value) =>
                update({
                  method: value === "all" ? undefined : (value as BldMethod),
                })
              }
            >
              <SelectTrigger id="stats-filter-method" aria-label="Method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All methods</SelectItem>
                {METHOD_VALUES.map((method) => (
                  <SelectItem key={method} value={method}>
                    {METHOD_LABELS[method]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField id="stats-filter-piece" label="Piece type">
            <Select
              value={filters.pieceType ?? "all"}
              onValueChange={(value) =>
                update({
                  pieceType: value === "all" ? undefined : (value as PieceType),
                })
              }
            >
              <SelectTrigger id="stats-filter-piece" aria-label="Piece type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All pieces</SelectItem>
                {PIECE_TYPE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField id="stats-filter-direction" label="Memo direction">
            <Select
              value={filters.memoMode ?? "all"}
              onValueChange={(value) =>
                update({
                  memoMode:
                    value === "all"
                      ? undefined
                      : (value as "pair-to-word" | "word-to-pair"),
                })
              }
            >
              <SelectTrigger id="stats-filter-direction" aria-label="Memo direction">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Both directions</SelectItem>
                <SelectItem value="pair-to-word">
                  {MEMO_TRAINING_MODE_LABELS["pair-to-word"]}
                </SelectItem>
                <SelectItem value="word-to-pair">
                  {MEMO_TRAINING_MODE_LABELS["word-to-pair"]}
                </SelectItem>
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField id="stats-filter-subset" label="Subset">
            <Select
              value={filters.subsetId ?? "all"}
              onValueChange={(value) =>
                update({ subsetId: value === "all" ? undefined : value })
              }
            >
              <SelectTrigger id="stats-filter-subset" aria-label="Subset">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All subsets</SelectItem>
                {filters.subsetId &&
                  !subsets.some((subset) => subset.id === filters.subsetId) && (
                    <SelectItem value={filters.subsetId}>
                      {filters.subsetId}
                    </SelectItem>
                  )}
                {subsets.map((subset) => (
                  <SelectItem key={subset.id} value={subset.id}>
                    {subset.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField id="stats-filter-outcome" label="Outcome">
            <Select
              value={filters.outcome ?? "all"}
              onValueChange={(value) =>
                update({
                  outcome:
                    value === "all" ? undefined : (value as StatsOutcome),
                })
              }
            >
              <SelectTrigger id="stats-filter-outcome" aria-label="Outcome">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All outcomes</SelectItem>
                {OUTCOME_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>

          <div className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
            <div className="space-y-0.5">
              <Label htmlFor="stats-verified-only" className="text-sm">
                Verified only
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Limit 3-Style algorithms to verified rows.
              </p>
            </div>
            <Switch
              id="stats-verified-only"
              aria-label="Verified only"
              checked={filters.verifiedOnly}
              onCheckedChange={(checked) => update({ verifiedOnly: checked })}
            />
          </div>

          <div className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
            <div className="space-y-0.5">
              <Label htmlFor="stats-include-pre-reset" className="text-sm">
                Include pre-reset memo
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Show reviews recorded before a pair reset.
              </p>
            </div>
            <Switch
              id="stats-include-pre-reset"
              aria-label="Include pre-reset memo"
              checked={filters.includePreReset}
              onCheckedChange={(checked) =>
                update({ includePreReset: checked })
              }
            />
          </div>
        </div>
      )}

      {chips.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-2"
          aria-label="Active filters"
        >
          {chips.map((chip) => (
            <FilterChip
              key={chip.id}
              chip={chip}
              open={openChipId === chip.id}
              onToggle={() =>
                setOpenChipId((current) =>
                  current === chip.id ? null : chip.id,
                )
              }
            />
          ))}
          <Button type="button" variant="ghost" size="sm" onClick={clearAll}>
            Clear all
          </Button>
        </div>
      )}
    </div>
  );
}
