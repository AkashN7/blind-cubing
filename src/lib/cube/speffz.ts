export const SPEFFZ_LETTERS = [
  "A",
  "B",
  "C",
  "D",
  "E",
  "F",
  "G",
  "H",
  "I",
  "J",
  "K",
  "L",
  "M",
  "N",
  "O",
  "P",
  "Q",
  "R",
  "S",
  "T",
  "U",
  "V",
  "W",
  "X",
] as const;

export type SpeffzLetter = (typeof SPEFFZ_LETTERS)[number];
export type CubeFace = "U" | "D" | "F" | "B" | "L" | "R";
export type PieceType = "corner" | "edge";
export type BldMethod = "op" | "m2" | "3style";

export interface SpeffzSticker {
  letter: SpeffzLetter;
  pieceType: PieceType;
  face: CubeFace;
  /** Canonical cubie name, e.g. UBL or UF. */
  piece: string;
  /** Sticker on that cubie, e.g. UBL (U of UBL) or UF (U of UF). */
  sticker: string;
}

const CORNER_STICKERS: Record<SpeffzLetter, Omit<SpeffzSticker, "letter" | "pieceType">> =
  {
    A: { face: "U", piece: "UBL", sticker: "UBL" },
    B: { face: "U", piece: "UBR", sticker: "UBR" },
    C: { face: "U", piece: "UFR", sticker: "UFR" },
    D: { face: "U", piece: "UFL", sticker: "UFL" },
    E: { face: "L", piece: "UBL", sticker: "LUB" },
    F: { face: "L", piece: "UFL", sticker: "LUF" },
    G: { face: "L", piece: "DFL", sticker: "LDF" },
    H: { face: "L", piece: "DBL", sticker: "LDB" },
    I: { face: "F", piece: "UFL", sticker: "FUL" },
    J: { face: "F", piece: "UFR", sticker: "FUR" },
    K: { face: "F", piece: "DFR", sticker: "FDR" },
    L: { face: "F", piece: "DFL", sticker: "FDL" },
    M: { face: "R", piece: "UFR", sticker: "RUF" },
    N: { face: "R", piece: "UBR", sticker: "RUB" },
    O: { face: "R", piece: "DBR", sticker: "RDB" },
    P: { face: "R", piece: "DFR", sticker: "RDF" },
    Q: { face: "B", piece: "UBR", sticker: "BUR" },
    R: { face: "B", piece: "UBL", sticker: "BUL" },
    S: { face: "B", piece: "DBL", sticker: "BDL" },
    T: { face: "B", piece: "DBR", sticker: "BDR" },
    U: { face: "D", piece: "DFL", sticker: "DFL" },
    V: { face: "D", piece: "DFR", sticker: "DFR" },
    W: { face: "D", piece: "DBR", sticker: "DBR" },
    X: { face: "D", piece: "DBL", sticker: "DBL" },
  };

const EDGE_STICKERS: Record<SpeffzLetter, Omit<SpeffzSticker, "letter" | "pieceType">> =
  {
    A: { face: "U", piece: "UB", sticker: "UB" },
    B: { face: "U", piece: "UR", sticker: "UR" },
    C: { face: "U", piece: "UF", sticker: "UF" },
    D: { face: "U", piece: "UL", sticker: "UL" },
    E: { face: "L", piece: "UL", sticker: "LU" },
    F: { face: "L", piece: "FL", sticker: "LF" },
    G: { face: "L", piece: "DL", sticker: "LD" },
    H: { face: "L", piece: "BL", sticker: "LB" },
    I: { face: "F", piece: "UF", sticker: "FU" },
    J: { face: "F", piece: "FR", sticker: "FR" },
    K: { face: "F", piece: "DF", sticker: "FD" },
    L: { face: "F", piece: "FL", sticker: "FL" },
    M: { face: "R", piece: "UR", sticker: "RU" },
    N: { face: "R", piece: "BR", sticker: "RB" },
    O: { face: "R", piece: "DR", sticker: "RD" },
    P: { face: "R", piece: "FR", sticker: "RF" },
    Q: { face: "B", piece: "UB", sticker: "BU" },
    R: { face: "B", piece: "BL", sticker: "BL" },
    S: { face: "B", piece: "DB", sticker: "BD" },
    T: { face: "B", piece: "BR", sticker: "BR" },
    U: { face: "D", piece: "DF", sticker: "DF" },
    V: { face: "D", piece: "DR", sticker: "DR" },
    W: { face: "D", piece: "DB", sticker: "DB" },
    X: { face: "D", piece: "DL", sticker: "DL" },
  };

/** Clockwise sticker cycle for each physical corner cubie. */
export const CORNER_PIECES: Record<string, readonly SpeffzLetter[]> = {
  UBL: ["A", "R", "E"],
  UBR: ["B", "N", "Q"],
  UFR: ["C", "J", "M"],
  UFL: ["D", "F", "I"],
  DFL: ["U", "L", "G"],
  DFR: ["V", "K", "P"],
  DBR: ["W", "T", "O"],
  DBL: ["X", "H", "S"],
};

/** Both stickers of each physical edge cubie. */
export const EDGE_PIECES: Record<string, readonly SpeffzLetter[]> = {
  UB: ["A", "Q"],
  UR: ["B", "M"],
  UF: ["C", "I"],
  UL: ["D", "E"],
  FL: ["F", "L"],
  DL: ["G", "X"],
  BL: ["H", "R"],
  FR: ["J", "P"],
  DF: ["K", "U"],
  BR: ["N", "T"],
  DR: ["O", "V"],
  DB: ["S", "W"],
};

export const DEFAULT_BUFFERS: Record<
  BldMethod,
  { corner: SpeffzLetter; edge: SpeffzLetter }
> = {
  op: { corner: "A", edge: "A" },
  m2: { corner: "A", edge: "U" },
  "3style": { corner: "C", edge: "C" },
};

function isSpeffzLetter(value: string): value is SpeffzLetter {
  return (SPEFFZ_LETTERS as readonly string[]).includes(value);
}

export function getCornerSticker(letter: SpeffzLetter): SpeffzSticker {
  return { letter, pieceType: "corner", ...CORNER_STICKERS[letter] };
}

export function getEdgeSticker(letter: SpeffzLetter): SpeffzSticker {
  return { letter, pieceType: "edge", ...EDGE_STICKERS[letter] };
}

export function getSticker(
  pieceType: PieceType,
  letter: SpeffzLetter,
): SpeffzSticker {
  return pieceType === "corner"
    ? getCornerSticker(letter)
    : getEdgeSticker(letter);
}

export function formatStickerLabel(
  pieceType: PieceType,
  letter: SpeffzLetter,
): string {
  const sticker = getSticker(pieceType, letter);
  return `${letter} (${sticker.sticker})`;
}

export function letterToPiece(
  pieceType: PieceType,
  letter: SpeffzLetter,
): string {
  return getSticker(pieceType, letter).piece;
}

export function otherStickersOnPiece(
  pieceType: PieceType,
  letter: SpeffzLetter,
): SpeffzLetter[] {
  const piece = letterToPiece(pieceType, letter);
  const letters =
    pieceType === "corner" ? CORNER_PIECES[piece] : EDGE_PIECES[piece];
  return letters.filter((item) => item !== letter);
}

export function parseSpeffzLetter(value: string): SpeffzLetter | undefined {
  const upper = value.trim().toUpperCase();
  return isSpeffzLetter(upper) ? upper : undefined;
}

export function allLetterPairs(): string[] {
  const pairs: string[] = [];
  for (const first of SPEFFZ_LETTERS) {
    for (const second of SPEFFZ_LETTERS) {
      pairs.push(`${first}${second}`);
    }
  }
  return pairs;
}
