import { SPEFFZ_LETTERS, type PieceType, type SpeffzLetter } from "./speffz";

export const CORNER_SLOT_NAMES = [
  "UFR",
  "URB",
  "UBL",
  "ULF",
  "DRF",
  "DFL",
  "DLB",
  "DBR",
] as const;

export const EDGE_SLOT_NAMES = [
  "UF",
  "UR",
  "UB",
  "UL",
  "DF",
  "DR",
  "DB",
  "DL",
  "FR",
  "FL",
  "BR",
  "BL",
] as const;

export const SLOT_NAMES: Record<PieceType, readonly string[]> = {
  corner: CORNER_SLOT_NAMES,
  edge: EDGE_SLOT_NAMES,
};

export const ORBIT_NAME: Record<PieceType, "CORNERS" | "EDGES"> = {
  corner: "CORNERS",
  edge: "EDGES",
};

const STICKER_TO_FACE: Record<PieceType, readonly (readonly number[])[]> = {
  corner: [
    [0, 1, 2],
    [2, 0, 1],
    [1, 2, 0],
  ],
  edge: [
    [0, 1],
    [1, 0],
  ],
};

export const PIECE_STICKER_LETTERS: Record<
  PieceType,
  readonly (readonly SpeffzLetter[])[]
> = {
  corner: [
    ["C", "J", "M"],
    ["B", "N", "Q"],
    ["A", "R", "E"],
    ["D", "F", "I"],
    ["V", "P", "K"],
    ["U", "L", "G"],
    ["X", "H", "S"],
    ["W", "T", "O"],
  ],
  edge: [
    ["C", "I"],
    ["B", "M"],
    ["A", "Q"],
    ["D", "E"],
    ["U", "K"],
    ["V", "O"],
    ["W", "S"],
    ["X", "G"],
    ["J", "P"],
    ["L", "F"],
    ["T", "N"],
    ["R", "H"],
  ],
};

export interface LetterPosition {
  slot: number;
  faceIndex: number;
}

export interface OrbitData {
  pieces: readonly number[];
  orientation: readonly number[];
}

function buildLetterPositions(
  stickers: readonly (readonly SpeffzLetter[])[],
): Record<SpeffzLetter, LetterPosition> {
  const positions = {} as Record<SpeffzLetter, LetterPosition>;
  stickers.forEach((letters, slot) => {
    letters.forEach((letter, faceIndex) => {
      positions[letter] = { slot, faceIndex };
    });
  });
  return positions;
}

export const LETTER_POSITION: Record<
  PieceType,
  Record<SpeffzLetter, LetterPosition>
> = {
  corner: buildLetterPositions(PIECE_STICKER_LETTERS.corner),
  edge: buildLetterPositions(PIECE_STICKER_LETTERS.edge),
};

export function occupantAt(
  pieceType: PieceType,
  data: OrbitData,
  letter: SpeffzLetter,
): SpeffzLetter {
  const { slot, faceIndex } = LETTER_POSITION[pieceType][letter];
  const orientation = data.orientation[slot];
  const stickerIndex = STICKER_TO_FACE[pieceType][orientation].indexOf(faceIndex);
  return PIECE_STICKER_LETTERS[pieceType][data.pieces[slot]][stickerIndex];
}

export function letterPermutation(
  pieceType: PieceType,
  data: OrbitData,
): Record<SpeffzLetter, SpeffzLetter> {
  const permutation = {} as Record<SpeffzLetter, SpeffzLetter>;
  for (const letter of SPEFFZ_LETTERS) {
    permutation[letter] = occupantAt(pieceType, data, letter);
  }
  return permutation;
}
