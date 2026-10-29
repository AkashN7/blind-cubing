import type { Algorithm, BldMethod, MemoPair, TrainingSubset } from "@/db/database";
import type { PieceType, SpeffzLetter } from "@/lib/cube/speffz";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import {
  isPairPossible,
  isPairPossibleForEither,
  isTargetPossible,
} from "./possible-pairs";

export interface DefaultSubsetSettings {
  primaryMethod: BldMethod;
  cornerBuffer: SpeffzLetter;
  edgeBuffer: SpeffzLetter;
}

export interface ResolvedTrainingSubset extends TrainingSubset {
  builtIn: boolean;
}

export const DEFAULT_SUBSET_IDS = {
  memo: {
    all: "default:memo:all",
    edges: "default:memo:edges",
    corners: "default:memo:corners",
  },
  algorithm: {
    all: "default:algorithm:all",
    edges: "default:algorithm:edges",
    corners: "default:algorithm:corners",
  },
} as const;

const BUILT_IN_SUBSET_IDS = new Set<string>(
  Object.values(DEFAULT_SUBSET_IDS).flatMap((ids) => Object.values(ids)),
);

export function isBuiltInSubsetId(id: string | null | undefined): boolean {
  return typeof id === "string" && BUILT_IN_SUBSET_IDS.has(id);
}

function makeSubset(
  id: string,
  name: string,
  type: TrainingSubset["type"],
  items: string[],
): ResolvedTrainingSubset {
  return {
    id,
    name,
    type,
    items,
    createdAt: 0,
    builtIn: true,
  };
}

function allPossibleName(settings: DefaultSubsetSettings): string {
  return `${METHOD_LABELS[settings.primaryMethod]} · all possible`;
}

function scopeName(
  settings: DefaultSubsetSettings,
  scope: "edges" | "corners",
  buffer: SpeffzLetter,
): string {
  return `${METHOD_LABELS[settings.primaryMethod]} · ${scope} (buffer ${buffer})`;
}

export function buildDefaultMemoSubsets(
  settings: DefaultSubsetSettings,
  pairs: readonly Pick<MemoPair, "id">[],
): ResolvedTrainingSubset[] {
  const ids = pairs.map((pair) => pair.id);

  return [
    makeSubset(
      DEFAULT_SUBSET_IDS.memo.all,
      allPossibleName(settings),
      "memo",
      ids.filter((id) =>
        isPairPossibleForEither(id, settings.cornerBuffer, settings.edgeBuffer),
      ),
    ),
    makeSubset(
      DEFAULT_SUBSET_IDS.memo.edges,
      scopeName(settings, "edges", settings.edgeBuffer),
      "memo",
      ids.filter((id) => isPairPossible(id, "edge", settings.edgeBuffer)),
    ),
    makeSubset(
      DEFAULT_SUBSET_IDS.memo.corners,
      scopeName(settings, "corners", settings.cornerBuffer),
      "memo",
      ids.filter((id) => isPairPossible(id, "corner", settings.cornerBuffer)),
    ),
  ];
}

function algorithmMatchesSubset(
  algorithm: Algorithm,
  settings: DefaultSubsetSettings,
  pieceType: PieceType,
): boolean {
  if (algorithm.method !== settings.primaryMethod) return false;
  if (algorithm.pieceType !== pieceType) return false;

  const buffer =
    pieceType === "corner" ? settings.cornerBuffer : settings.edgeBuffer;
  if (algorithm.buffer !== buffer) return false;

  const target = algorithm.target.trim().toUpperCase();
  if (algorithm.method === "3style") {
    if (target.length !== 2 || target[0] === target[1]) return false;
  }

  return isTargetPossible(target, pieceType, buffer);
}

export function buildDefaultAlgorithmSubsets(
  settings: DefaultSubsetSettings,
  algorithms: readonly Algorithm[],
): ResolvedTrainingSubset[] {
  const edges = algorithms.filter((algorithm) =>
    algorithmMatchesSubset(algorithm, settings, "edge"),
  );
  const corners = algorithms.filter((algorithm) =>
    algorithmMatchesSubset(algorithm, settings, "corner"),
  );

  return [
    makeSubset(
      DEFAULT_SUBSET_IDS.algorithm.all,
      allPossibleName(settings),
      "algorithm",
      [...edges, ...corners].map((algorithm) => algorithm.id),
    ),
    makeSubset(
      DEFAULT_SUBSET_IDS.algorithm.edges,
      scopeName(settings, "edges", settings.edgeBuffer),
      "algorithm",
      edges.map((algorithm) => algorithm.id),
    ),
    makeSubset(
      DEFAULT_SUBSET_IDS.algorithm.corners,
      scopeName(settings, "corners", settings.cornerBuffer),
      "algorithm",
      corners.map((algorithm) => algorithm.id),
    ),
  ];
}
