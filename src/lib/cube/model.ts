import type { Alg } from "cubing/alg";
import type { KPattern, KPuzzle } from "cubing/kpuzzle";

let puzzlePromise: Promise<KPuzzle> | undefined;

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
