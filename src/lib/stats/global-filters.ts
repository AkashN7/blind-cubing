import type { BldMethod, MemoTrainingMode, PieceType } from "@/db/database";
import type { StatsRange } from "./time-range";

export type StatsTab =
  | "overview"
  | "solves"
  | "memo"
  | "algorithms"
  | "scramble"
  | "cubie";

export type StatsOutcome =
  | "all"
  | "valid"
  | "dnf"
  | "plus2"
  | "correct"
  | "incorrect"
  | "revealed"
  | "unassisted"
  | "hinted"
  | "fail";

export interface StatsFilterState {
  tab: StatsTab;
  subTab?: string;
  range: StatsRange;
  customStart?: number;
  customEnd?: number;
  compareEnabled: boolean;
  compareMode: "previous" | "custom";
  compareStart?: number;
  compareEnd?: number;
  compareSessionId?: string;
  sessionId?: string;
  method?: BldMethod;
  pieceType?: PieceType;
  memoMode?: MemoTrainingMode;
  subsetId?: string;
  outcome?: StatsOutcome;
  dayKey?: string;
  weekday?: number;
  hour?: number;
  pairId?: string;
  verifiedOnly: boolean;
  includePreReset: boolean;
}

export const DEFAULT_STATS_FILTER_STATE: StatsFilterState = {
  tab: "overview",
  range: "all",
  compareEnabled: false,
  compareMode: "previous",
  verifiedOnly: false,
  includePreReset: false,
};

export const STATS_TABS: readonly StatsTab[] = [
  "overview",
  "solves",
  "memo",
  "algorithms",
  "scramble",
  "cubie",
];

const STATS_RANGES: readonly StatsRange[] = [
  "all",
  "7d",
  "30d",
  "90d",
  "365d",
  "week",
  "ytd",
  "custom",
];

const METHODS: readonly BldMethod[] = ["op", "m2", "3style"];
const PIECE_TYPES: readonly PieceType[] = ["corner", "edge"];
const MEMO_MODES: readonly MemoTrainingMode[] = [
  "pair-to-word",
  "word-to-pair",
];
const OUTCOMES: readonly StatsOutcome[] = [
  "all",
  "valid",
  "dnf",
  "plus2",
  "correct",
  "incorrect",
  "revealed",
  "unassisted",
  "hinted",
  "fail",
];

function isOneOf<T extends string>(
  value: string | null,
  options: readonly T[],
): value is T {
  return value !== null && (options as readonly string[]).includes(value);
}

function nonEmpty(value: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function parseTimestamp(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseInteger(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : undefined;
}

function parseFlag(value: string | null): boolean {
  return value === "1" || value === "true";
}

function isValidDayKey(value: string | null): value is string {
  if (value === null) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

function inRange(value: number | undefined, min: number, max: number): boolean {
  return value !== undefined && value >= min && value <= max;
}

export function parseStatsSearchParams(
  searchParams: URLSearchParams,
): StatsFilterState {
  const tab = searchParams.get("tab");
  const range = searchParams.get("range");
  const compareMode = searchParams.get("compareMode");
  const method = searchParams.get("method");
  const pieceType = searchParams.get("pieceType");
  const memoMode = searchParams.get("memoMode");
  const outcome = searchParams.get("outcome");
  const dayKey = searchParams.get("dayKey");
  const weekday = parseInteger(searchParams.get("weekday"));
  const hour = parseInteger(searchParams.get("hour"));

  return {
    tab: isOneOf(tab, STATS_TABS) ? tab : DEFAULT_STATS_FILTER_STATE.tab,
    subTab: nonEmpty(searchParams.get("subTab")),
    range: isOneOf(range, STATS_RANGES)
      ? range
      : DEFAULT_STATS_FILTER_STATE.range,
    customStart: parseTimestamp(searchParams.get("customStart")),
    customEnd: parseTimestamp(searchParams.get("customEnd")),
    compareEnabled: parseFlag(searchParams.get("compareEnabled")),
    compareMode: compareMode === "custom" ? "custom" : "previous",
    compareStart: parseTimestamp(searchParams.get("compareStart")),
    compareEnd: parseTimestamp(searchParams.get("compareEnd")),
    compareSessionId: nonEmpty(searchParams.get("compareSessionId")),
    sessionId: nonEmpty(searchParams.get("sessionId")),
    method: isOneOf(method, METHODS) ? method : undefined,
    pieceType: isOneOf(pieceType, PIECE_TYPES) ? pieceType : undefined,
    memoMode: isOneOf(memoMode, MEMO_MODES) ? memoMode : undefined,
    subsetId: nonEmpty(searchParams.get("subsetId")),
    outcome:
      isOneOf(outcome, OUTCOMES) && outcome !== "all" ? outcome : undefined,
    dayKey: isValidDayKey(dayKey) ? dayKey : undefined,
    weekday: inRange(weekday, 0, 6) ? weekday : undefined,
    hour: inRange(hour, 0, 23) ? hour : undefined,
    pairId: nonEmpty(searchParams.get("pairId")),
    verifiedOnly: parseFlag(searchParams.get("verifiedOnly")),
    includePreReset: parseFlag(searchParams.get("includePreReset")),
  };
}

export function serializeStatsSearchParams(
  state: StatsFilterState,
): URLSearchParams {
  const params = new URLSearchParams();
  const defaults = DEFAULT_STATS_FILTER_STATE;

  if (state.tab !== defaults.tab) params.set("tab", state.tab);
  if (state.subTab) params.set("subTab", state.subTab);
  if (state.range !== defaults.range) params.set("range", state.range);
  if (state.customStart !== undefined && Number.isFinite(state.customStart)) {
    params.set("customStart", String(state.customStart));
  }
  if (state.customEnd !== undefined && Number.isFinite(state.customEnd)) {
    params.set("customEnd", String(state.customEnd));
  }
  if (state.compareEnabled) params.set("compareEnabled", "1");
  if (state.compareMode !== defaults.compareMode) {
    params.set("compareMode", state.compareMode);
  }
  if (state.compareStart !== undefined && Number.isFinite(state.compareStart)) {
    params.set("compareStart", String(state.compareStart));
  }
  if (state.compareEnd !== undefined && Number.isFinite(state.compareEnd)) {
    params.set("compareEnd", String(state.compareEnd));
  }
  if (state.compareSessionId) {
    params.set("compareSessionId", state.compareSessionId);
  }
  if (state.sessionId) params.set("sessionId", state.sessionId);
  if (state.method) params.set("method", state.method);
  if (state.pieceType) params.set("pieceType", state.pieceType);
  if (state.memoMode) params.set("memoMode", state.memoMode);
  if (state.subsetId) params.set("subsetId", state.subsetId);
  if (state.outcome && state.outcome !== "all") {
    params.set("outcome", state.outcome);
  }
  if (state.dayKey) params.set("dayKey", state.dayKey);
  if (state.weekday !== undefined) {
    params.set("weekday", String(state.weekday));
  }
  if (state.hour !== undefined) params.set("hour", String(state.hour));
  if (state.pairId) params.set("pairId", state.pairId);
  if (state.verifiedOnly) params.set("verifiedOnly", "1");
  if (state.includePreReset) params.set("includePreReset", "1");

  return params;
}

export const SAVED_VIEWS_STORAGE_KEY = "blind-cubing-stats-views";

export interface SavedStatsView {
  id: string;
  name: string;
  state: StatsFilterState;
  createdAt: number;
}

export const STARTER_SAVED_VIEWS: readonly SavedStatsView[] = [
  {
    id: "starter-last-30-days",
    name: "Last 30 days",
    state: { ...DEFAULT_STATS_FILTER_STATE, range: "30d" },
    createdAt: 0,
  },
  {
    id: "starter-memo-weak-spots",
    name: "Memo weak spots",
    state: {
      ...DEFAULT_STATS_FILTER_STATE,
      tab: "memo",
      range: "30d",
      outcome: "incorrect",
    },
    createdAt: 0,
  },
  {
    id: "starter-stalled-algorithms",
    name: "Stalled algorithms",
    state: {
      ...DEFAULT_STATS_FILTER_STATE,
      tab: "algorithms",
      range: "90d",
      verifiedOnly: true,
    },
    createdAt: 0,
  },
  {
    id: "starter-this-week",
    name: "This week",
    state: { ...DEFAULT_STATS_FILTER_STATE, range: "week" },
    createdAt: 0,
  },
];

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function cloneStarterViews(): SavedStatsView[] {
  return STARTER_SAVED_VIEWS.map((view) => ({
    ...view,
    state: { ...view.state },
  }));
}

function normalizeState(value: unknown): StatsFilterState {
  const partial =
    value && typeof value === "object"
      ? (value as Partial<StatsFilterState>)
      : {};
  const merged: StatsFilterState = {
    ...DEFAULT_STATS_FILTER_STATE,
    ...partial,
    compareEnabled: partial.compareEnabled === true,
    verifiedOnly: partial.verifiedOnly === true,
    includePreReset: partial.includePreReset === true,
  };
  return parseStatsSearchParams(serializeStatsSearchParams(merged));
}

function normalizeView(value: unknown): SavedStatsView | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || record.id.trim() === "") return null;
  if (typeof record.name !== "string" || record.name.trim() === "") {
    return null;
  }

  return {
    id: record.id,
    name: record.name,
    state: normalizeState(record.state),
    createdAt:
      typeof record.createdAt === "number" &&
      Number.isFinite(record.createdAt)
        ? record.createdAt
        : 0,
  };
}

function writeViews(views: readonly SavedStatsView[]): void {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(SAVED_VIEWS_STORAGE_KEY, JSON.stringify(views));
  } catch {
    // Ignore storage quota or privacy-mode failures; views remain in memory.
  }
}

export function loadSavedViews(): SavedStatsView[] {
  const store = storage();
  if (!store) return cloneStarterViews();

  let raw: string | null;
  try {
    raw = store.getItem(SAVED_VIEWS_STORAGE_KEY);
  } catch {
    return cloneStarterViews();
  }
  if (raw === null) {
    const starters = cloneStarterViews();
    writeViews(starters);
    return starters;
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error("Invalid saved views");
    return parsed
      .map(normalizeView)
      .filter((view): view is SavedStatsView => view !== null);
  } catch {
    const starters = cloneStarterViews();
    writeViews(starters);
    return starters;
  }
}

let viewCounter = 0;

function createViewId(): string {
  viewCounter += 1;
  return `view-${Date.now()}-${viewCounter}`;
}

export function isStarterSavedView(id: string): boolean {
  return STARTER_SAVED_VIEWS.some((view) => view.id === id);
}

export function saveView(
  name: string,
  state: StatsFilterState,
): SavedStatsView {
  const view: SavedStatsView = {
    id: createViewId(),
    name: name.trim() || "Untitled view",
    state: normalizeState(state),
    createdAt: Date.now(),
  };

  writeViews([...loadSavedViews(), view]);
  return view;
}

export function renameSavedView(
  id: string,
  name: string,
): SavedStatsView[] {
  const trimmed = name.trim();
  if (!trimmed) return loadSavedViews();
  const views = loadSavedViews().map((view) =>
    view.id === id ? { ...view, name: trimmed } : view,
  );
  writeViews(views);
  return views;
}

export function deleteSavedView(id: string): SavedStatsView[] {
  const remaining = loadSavedViews().filter((view) => view.id !== id);
  writeViews(remaining);
  return remaining;
}
