import {
  getSticker,
  parseSpeffzLetter,
  type PieceType,
  type SpeffzLetter,
} from "@/lib/cube/speffz";

export const COLPI_BASE_URL = "https://bestsiteever.net/colpi/";
export const BLDDB_BASE_URL = "https://v2.blddb.net";

function parseLetterPair(value: string): [SpeffzLetter, SpeffzLetter] | null {
  const pair = value.trim().toUpperCase();
  if (pair.length !== 2) return null;

  const first = parseSpeffzLetter(pair[0]);
  const second = parseSpeffzLetter(pair[1]);
  return first && second ? [first, second] : null;
}

export function buildColpiUrl(pair: string): string | null {
  const letters = parseLetterPair(pair);
  if (!letters) return null;

  return `${COLPI_BASE_URL}?lp=${letters[0]}${letters[1]}`;
}

export function buildBlddbUrl(
  pieceType: PieceType,
  buffer: string,
  target: string,
): string | null {
  const bufferLetter = parseSpeffzLetter(buffer);
  const targetLetters = parseLetterPair(target);
  if (!bufferLetter || !targetLetters) return null;

  const position = [bufferLetter, ...targetLetters]
    .map((letter) => getSticker(pieceType, letter).sticker)
    .join("-");
  const stickers = position.split("-");
  if (new Set(stickers).size !== stickers.length) return null;

  return `${BLDDB_BASE_URL}/${pieceType}?position=${position}&mode=manmade`;
}
