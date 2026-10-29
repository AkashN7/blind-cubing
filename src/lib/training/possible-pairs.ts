import {
  CORNER_PIECES,
  EDGE_PIECES,
  SPEFFZ_LETTERS,
  letterToPiece,
  parseSpeffzLetter,
  type PieceType,
  type SpeffzLetter,
} from "@/lib/cube/speffz";

function getUnavailableLetters(pieceType: PieceType, buffer: SpeffzLetter): Set<SpeffzLetter> {
  const piece = letterToPiece(pieceType, buffer);
  const bufferLetters =
    pieceType === "corner" ? CORNER_PIECES[piece] : EDGE_PIECES[piece];
  return new Set(bufferLetters);
}

export function getBufferPieceLetters(
  pieceType: PieceType,
  buffer: SpeffzLetter,
): SpeffzLetter[] {
  return [...getUnavailableLetters(pieceType, buffer)];
}

export function getPossiblePairLetters(
  pieceType: PieceType,
  buffer: SpeffzLetter,
): SpeffzLetter[] {
  const unavailable = getUnavailableLetters(pieceType, buffer);
  return SPEFFZ_LETTERS.filter((letter) => !unavailable.has(letter));
}

export function isPairPossible(
  pair: string,
  pieceType: PieceType,
  buffer: SpeffzLetter,
): boolean {
  const normalized = pair.trim().toUpperCase();
  if (normalized.length !== 2 || normalized[0] === normalized[1]) return false;

  const first = parseSpeffzLetter(normalized[0]);
  const second = parseSpeffzLetter(normalized[1]);
  if (!first || !second) return false;

  const unavailable = getUnavailableLetters(pieceType, buffer);
  if (unavailable.has(first) || unavailable.has(second)) return false;

  // Also check that the two letters are not on the same physical piece
  const firstPiece = letterToPiece(pieceType, first);
  const secondPiece = letterToPiece(pieceType, second);
  if (firstPiece === secondPiece) return false;

  return true;
}

export function isPairPossibleForEither(
  pair: string,
  cornerBuffer: SpeffzLetter,
  edgeBuffer: SpeffzLetter,
): boolean {
  return (
    isPairPossible(pair, "edge", edgeBuffer) ||
    isPairPossible(pair, "corner", cornerBuffer)
  );
}

export function isTargetPossible(
  target: string,
  pieceType: PieceType,
  buffer: SpeffzLetter,
): boolean {
  const normalized = target.trim().toUpperCase();
  if (normalized.length === 0 || normalized.length > 2) return false;

  const possible = new Set(getPossiblePairLetters(pieceType, buffer));
  const seen = new Set<SpeffzLetter>();

  for (const character of normalized) {
    const letter = parseSpeffzLetter(character);
    if (!letter || seen.has(letter) || !possible.has(letter)) return false;
    seen.add(letter);
  }

  return true;
}
