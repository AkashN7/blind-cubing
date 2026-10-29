import type { Alg } from "cubing/alg";
import type { KPattern, KPuzzle, KTransformation } from "cubing/kpuzzle";

const ORIENTATION_ALGS = [
  "",
  "x",
  "x'",
  "x2",
  "y",
  "y'",
  "y2",
  "x y",
  "x y'",
  "x y2",
  "x' y",
  "x' y'",
  "x' y2",
  "x2 y",
  "x2 y'",
  "x2 y2",
  "y x",
  "y x'",
  "y' x",
  "y' x'",
  "x y x",
  "x y x'",
  "x y' x",
  "x y' x'",
] as const;

let puzzlePromise: Promise<KPuzzle> | undefined;
let orientationCandidatesPromise:
  | Promise<{ transformation: KTransformation; centers: string }[]>
  | undefined;
const normalizationCache = new Map<string, KTransformation>();

export function get3x3x3Puzzle(): Promise<KPuzzle> {
  return (puzzlePromise ??= import("cubing/puzzles").then((puzzles) =>
    puzzles.cube3x3x3.kpuzzle(),
  ));
}

export async function solvedPattern(): Promise<KPattern> {
  return (await get3x3x3Puzzle()).defaultPattern();
}

export async function patternForAlg(alg: string | Alg): Promise<KPattern> {
  return (await solvedPattern()).applyAlg(alg);
}

function centersSignature(pattern: KPattern): string {
  return JSON.stringify(pattern.patternData.CENTERS.pieces);
}

async function orientationCandidates() {
  orientationCandidatesPromise ??= (async () => {
    const puzzle = await get3x3x3Puzzle();
    const solved = puzzle.defaultPattern();

    return ORIENTATION_ALGS.map((alg) => {
      const transformation = puzzle.algToTransformation(alg);
      return {
        transformation,
        centers: centersSignature(solved.applyTransformation(transformation)),
      };
    });
  })();

  return orientationCandidatesPromise;
}

/**
 * Rotate the pattern so its centers are back in the white-top/green-front
 * orientation. This is needed after wide moves that change the cube's frame.
 */
export async function normalize3x3x3Orientation(
  pattern: KPattern,
): Promise<KPattern> {
  const currentCenters = centersSignature(pattern);
  const cached = normalizationCache.get(currentCenters);
  if (cached) {
    return pattern.applyTransformation(cached);
  }

  const solved = await solvedPattern();
  const targetCenters = centersSignature(solved);
  const candidates = await orientationCandidates();

  for (const candidate of candidates) {
    const normalized = pattern.applyTransformation(candidate.transformation);
    if (centersSignature(normalized) === targetCenters) {
      normalizationCache.set(currentCenters, candidate.transformation);
      return normalized;
    }
  }

  throw new Error("Could not normalize the cube orientation.");
}
