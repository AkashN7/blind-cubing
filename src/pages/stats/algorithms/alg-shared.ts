import type {
  Algorithm,
  BldMethod,
  PieceType,
  Session,
  Solve,
} from "@/db/database";
import type { SpeffzLetter } from "@/lib/cube/speffz";
import { formatPercent } from "@/lib/stats/format";
import type { StatsFilterState } from "@/lib/stats/global-filters";
import type { StatsRange } from "@/lib/stats/time-range";
import { formatDuration } from "@/lib/timer/solve-stats";
import type { StatsData } from "../stats-data";

export const ALGORITHM_SUBTABS = [
  "coverage",
  "performance",
  "weak-spots",
  "log",
] as const;

export type AlgorithmSubTab = (typeof ALGORITHM_SUBTABS)[number];

export const ALGORITHM_SUBTAB_LABELS: Record<AlgorithmSubTab, string> = {
  coverage: "Coverage",
  performance: "Performance",
  "weak-spots": "Weak spots",
  log: "Log",
};

const ALGORITHM_SUBTAB_ALIASES: Record<string, AlgorithmSubTab> = {
  coverage: "coverage",
  matrix: "coverage",
  "coverage matrix": "coverage",
  "coverage-matrix": "coverage",
  performance: "performance",
  perf: "performance",
  "weak-spots": "weak-spots",
  "weak spots": "weak-spots",
  weakspots: "weak-spots",
  weaknesses: "weak-spots",
  log: "log",
  attempts: "log",
  "attempt log": "log",
  "attempt-log": "log",
};

export function normalizeAlgorithmSubTab(
  value: string | undefined,
): AlgorithmSubTab | null {
  if (!value) return null;
  return ALGORITHM_SUBTAB_ALIASES[value.trim().toLowerCase()] ?? null;
}

export const DEFAULT_ALGORITHM_SUBTAB: AlgorithmSubTab = "coverage";

export const ALGORITHM_PIECE_LABELS: Record<PieceType, string> = {
  corner: "Corners",
  edge: "Edges",
};

export const ALGORITHM_STATUS_LABELS = {
  new: "New",
  learning: "Learning",
  reviewing: "Reviewing",
  mastered: "Mastered",
} as const;

export function formatAlgPercent(
  value: number | null | undefined,
  digits = 1,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "--";
  }
  return formatPercent(value, digits);
}

export function formatAlgMs(
  value: number | null | undefined,
  fallback = "--",
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return fallback;
  }
  return formatDuration(value);
}

export function formatAlgSlope(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "--";
  }
  const rounded = Math.round(value);
  if (rounded === 0) return "0.00s";
  const sign = rounded > 0 ? "+" : "-";
  return `${sign}${formatDuration(Math.abs(rounded))}`;
}

export function formatAlgDate(timestamp: number | null | undefined): string {
  if (timestamp === null || timestamp === undefined || !Number.isFinite(timestamp)) {
    return "--";
  }
  return new Date(timestamp).toLocaleDateString();
}

export function verificationTone(
  state:
    | "valid"
    | "invalid"
    | "unverified"
    | "unsupported"
    | null
    | undefined,
): "neutral" | "success" | "warning" | "danger" {
  if (state === "valid") return "success";
  if (state === "invalid") return "danger";
  if (state === "unverified") return "warning";
  return "neutral";
}

export function methodLabel(method: BldMethod): string {
  switch (method) {
    case "op":
      return "Old Pochmann";
    case "m2":
      return "M2";
    case "3style":
      return "3-Style";
  }
}

export interface AlgSubtabProps {
  data: StatsData;
  range: StatsRange;
  now: number;
  primaryMethod: BldMethod;
  cornerBuffer: SpeffzLetter;
  edgeBuffer: SpeffzLetter;
  activeFilters: StatsFilterState;
  onUpdateFilters: (next: StatsFilterState) => void;
  verifiedOnly: boolean;
  /** Globally filtered algorithms for the active tab. */
  algorithms: Algorithm[];
  /** Globally filtered algorithm attempts within the active date range. */
  attempts: Solve[];
  /** Raw algorithm attempts in range, before global filters. */
  rawAttempts: Solve[];
  /** Globally filtered comparison attempts for compare mode. */
  compareAttempts?: Solve[];
  compareLabel?: string;
  /** Sessions used to label log rows. */
  sessions: Session[];
}
