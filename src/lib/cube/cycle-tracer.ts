import {
  LETTER_POSITION,
  PIECE_STICKER_LETTERS,
  occupantAt,
  type OrbitData,
} from "./letter-state";
import type { PieceType, SpeffzLetter } from "./speffz";

export interface MemoCycle {
  start: SpeffzLetter;
  targets: SpeffzLetter[];
  isBufferCycle: boolean;
}

export interface LetterCycleTrace {
  pieceType: PieceType;
  buffer: SpeffzLetter;
  cycles: MemoCycle[];
  targets: SpeffzLetter[];
  summary: string[];
}

export interface TraceLetterCyclesOptions {
  paritySwap?: Partial<Record<SpeffzLetter, SpeffzLetter>>;
}

export function letterSlot(
  pieceType: PieceType,
  letter: SpeffzLetter,
): number {
  return LETTER_POSITION[pieceType][letter].slot;
}

export function isBufferPieceLetter(
  pieceType: PieceType,
  letter: SpeffzLetter,
  buffer: SpeffzLetter,
): boolean {
  return letterSlot(pieceType, letter) === letterSlot(pieceType, buffer);
}

export function buildParitySwapMap(
  edgeBuffer: SpeffzLetter,
  parityEdgeSwap: SpeffzLetter,
): Partial<Record<SpeffzLetter, SpeffzLetter>> {
  const bufferSlot = letterSlot("edge", edgeBuffer);
  const swapSlot = letterSlot("edge", parityEdgeSwap);
  if (bufferSlot === swapSlot) return {};

  const map: Partial<Record<SpeffzLetter, SpeffzLetter>> = {};
  const bufferLetters = PIECE_STICKER_LETTERS.edge[bufferSlot];
  const swapLetters = PIECE_STICKER_LETTERS.edge[swapSlot];

  bufferLetters.forEach((letter, index) => {
    map[letter] = swapLetters[index];
    map[swapLetters[index]] = letter;
  });

  return map;
}

function summarizeCycle(cycle: MemoCycle): string {
  if (cycle.targets.length === 0) return "";

  const sequence = cycle.isBufferCycle
    ? [cycle.start, ...cycle.targets, cycle.start]
    : cycle.targets;

  return sequence
    .slice(0, -1)
    .map((letter, index) => `${letter}→${sequence[index + 1]}`)
    .join(" | ");
}

export function traceLetterCycles(
  pieceType: PieceType,
  data: OrbitData,
  buffer: SpeffzLetter,
  options: TraceLetterCyclesOptions = {},
): LetterCycleTrace {
  const pieceCount = PIECE_STICKER_LETTERS[pieceType].length;
  const bufferSlot = letterSlot(pieceType, buffer);
  const visitedSlots = new Set<number>();
  const cycles: MemoCycle[] = [];

  const targetAt = (letter: SpeffzLetter): SpeffzLetter => {
    const occupant = occupantAt(pieceType, data, letter);
    return options.paritySwap?.[occupant] ?? occupant;
  };

  const followCycle = (
    start: SpeffzLetter,
    isBufferCycle: boolean,
  ): MemoCycle => {
    const startSlot = letterSlot(pieceType, start);
    const targets = isBufferCycle ? [] : [start];
    let current = start;
    visitedSlots.add(startSlot);

    for (let step = 0; step < pieceCount * 3; step += 1) {
      const target = targetAt(current);

      if (isBufferCycle) {
        if (letterSlot(pieceType, target) === bufferSlot) {
          return { start, targets, isBufferCycle };
        }
      } else {
        if (letterSlot(pieceType, target) === startSlot) {
          targets.push(target);
          return { start, targets, isBufferCycle };
        }
        if (letterSlot(pieceType, target) === bufferSlot) {
          return { start, targets, isBufferCycle };
        }
      }

      const targetSlot = letterSlot(pieceType, target);
      if (visitedSlots.has(targetSlot)) {
        return { start, targets, isBufferCycle };
      }

      targets.push(target);
      visitedSlots.add(targetSlot);
      current = target;
    }

    return { start, targets, isBufferCycle };
  };

  if (data.pieces[bufferSlot] !== bufferSlot) {
    cycles.push(followCycle(buffer, true));
  }

  for (let slot = 0; slot < pieceCount; slot += 1) {
    if (data.pieces[slot] !== slot && !visitedSlots.has(slot)) {
      cycles.push(followCycle(PIECE_STICKER_LETTERS[pieceType][slot][0], false));
    }
  }

  return {
    pieceType,
    buffer,
    cycles,
    targets: cycles.flatMap((cycle) => cycle.targets),
    summary: cycles.map(summarizeCycle).filter(Boolean),
  };
}
