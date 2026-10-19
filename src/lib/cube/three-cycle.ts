import type { KPattern } from "cubing/kpuzzle";
import {
  LETTER_POSITION,
  ORBIT_NAME,
  letterPermutation,
  type OrbitData,
} from "./letter-state";
import { SPEFFZ_LETTERS, type PieceType, type SpeffzLetter } from "./speffz";

export type ThreeCycleKind =
  | "no-op"
  | "same-piece"
  | "standard"
  | "reversed"
  | "mismatched-cycle"
  | "wrong-cycle"
  | "side-effects";

export interface ThreeCycleCheck {
  kind: ThreeCycleKind;
  movementChain: SpeffzLetter[];
  movedPieceCount: number;
  movedLetters: string;
}

export function checkThreeCycle(
  pattern: KPattern,
  pieceType: PieceType,
  buffer: SpeffzLetter,
  first: SpeffzLetter,
  second: SpeffzLetter,
): ThreeCycleCheck {
  const orbit = pattern.patternData[ORBIT_NAME[pieceType]] as OrbitData;
  const slotOf = (letter: SpeffzLetter) => LETTER_POSITION[pieceType][letter].slot;
  const expectedSlots = new Set([slotOf(buffer), slotOf(first), slotOf(second)]);

  const movedSlots = orbit.pieces.filter((piece, slot) => piece !== slot);
  const movedLetters = movedSlots
    .map((slot) =>
      SPEFFZ_LETTERS.filter(
        (letter) => LETTER_POSITION[pieceType][letter].slot === slot,
      ).join(""),
    )
    .join("");

  const occupant = letterPermutation(pieceType, orbit);
  const movement = {} as Record<SpeffzLetter, SpeffzLetter>;
  for (const letter of SPEFFZ_LETTERS) {
    movement[occupant[letter]] = letter;
  }

  const movementChain: SpeffzLetter[] = [];
  let current = buffer;
  for (let step = 0; step < 3; step += 1) {
    current = movement[current];
    movementChain.push(current);
  }

  const base = {
    movementChain,
    movedPieceCount: movedSlots.length,
    movedLetters,
  };

  if (movedSlots.length === 0) {
    return { kind: "no-op", ...base };
  }
  if (slotOf(first) === slotOf(second)) {
    return { kind: "same-piece", ...base };
  }
  if (
    movedSlots.length === 3 &&
    movedSlots.every((slot) => expectedSlots.has(slot))
  ) {
    if (
      movementChain[0] === first &&
      movementChain[1] === second &&
      movementChain[2] === buffer
    ) {
      return { kind: "standard", ...base };
    }
    if (
      movementChain[0] === second &&
      movementChain[1] === first &&
      movementChain[2] === buffer
    ) {
      return { kind: "reversed", ...base };
    }
    return { kind: "mismatched-cycle", ...base };
  }
  if (movedSlots.length === 3) {
    return { kind: "wrong-cycle", ...base };
  }
  return { kind: "side-effects", ...base };
}
