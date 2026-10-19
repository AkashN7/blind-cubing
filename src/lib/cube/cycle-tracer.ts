import { letterPermutation, type OrbitData } from "./letter-state";
import { SPEFFZ_LETTERS, type PieceType, type SpeffzLetter } from "./speffz";

export interface LetterCycleTrace {
  pieceType: PieceType;
  buffer: SpeffzLetter;
  cycles: SpeffzLetter[][];
  targets: SpeffzLetter[];
  summary: string[];
}

export function traceLetterCycles(
  pieceType: PieceType,
  data: OrbitData,
  buffer: SpeffzLetter,
): LetterCycleTrace {
  const permutation = letterPermutation(pieceType, data);
  const visited = new Set<SpeffzLetter>();
  const cycles: SpeffzLetter[][] = [];
  const targets: SpeffzLetter[] = [];

  const collectCycle = (start: SpeffzLetter, includeStart: boolean) => {
    if (visited.has(start) || permutation[start] === start) {
      visited.add(start);
      return;
    }

    const cycle: SpeffzLetter[] = [];
    let current = start;
    while (!visited.has(current)) {
      visited.add(current);
      cycle.push(current);
      current = permutation[current];
    }

    cycles.push(cycle);
    targets.push(...(includeStart ? cycle : cycle.slice(1)));
  };

  collectCycle(buffer, false);
  for (const letter of SPEFFZ_LETTERS) {
    if (letter !== buffer) {
      collectCycle(letter, true);
    }
  }

  return {
    pieceType,
    buffer,
    cycles,
    targets,
    summary: cycles.map((cycle) =>
      cycle
        .map((letter, index) => `${letter}→${cycle[(index + 1) % cycle.length]}`)
        .join(" | "),
    ),
  };
}
