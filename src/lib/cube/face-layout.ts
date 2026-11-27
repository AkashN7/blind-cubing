import { getSticker, type CubeFace, type PieceType, type SpeffzLetter } from "./speffz";

export interface FaceLayout {
  corners: readonly [
    SpeffzLetter,
    SpeffzLetter,
    SpeffzLetter,
    SpeffzLetter,
  ];
  edges: readonly [
    SpeffzLetter,
    SpeffzLetter,
    SpeffzLetter,
    SpeffzLetter,
  ];
}

/**
 * Sticker positions on a face, read in cube-net order. Corners are
 * top-left, top-right, bottom-left, bottom-right; edges are top, right,
 * bottom, left.
 */
export const FACE_LAYOUT: Record<CubeFace, FaceLayout> = {
  U: {
    corners: ["A", "B", "D", "C"],
    edges: ["A", "B", "C", "D"],
  },
  L: {
    corners: ["E", "F", "H", "G"],
    edges: ["E", "F", "G", "H"],
  },
  F: {
    corners: ["I", "J", "L", "K"],
    edges: ["I", "J", "K", "L"],
  },
  R: {
    corners: ["M", "N", "P", "O"],
    edges: ["M", "N", "O", "P"],
  },
  B: {
    corners: ["Q", "R", "T", "S"],
    edges: ["Q", "R", "S", "T"],
  },
  D: {
    corners: ["U", "V", "X", "W"],
    edges: ["U", "V", "W", "X"],
  },
};

const CORNER_CELL_INDEX = [0, 2, 6, 8] as const;
const EDGE_CELL_INDEX = [1, 5, 7, 3] as const;

/**
 * Returns the 0-8 face-grid cell for a sticker's canonical position. The
 * letter must be the sticker at that face position, not an occupant letter.
 */
export function faceCellIndex(
  pieceType: PieceType,
  positionLetter: SpeffzLetter,
): number {
  const { face } = getSticker(pieceType, positionLetter);
  const positions =
    pieceType === "corner" ? FACE_LAYOUT[face].corners : FACE_LAYOUT[face].edges;
  const orderIndex = positions.indexOf(positionLetter);

  if (orderIndex < 0) {
    throw new Error(`Unknown ${pieceType} face position ${positionLetter}`);
  }

  return pieceType === "corner"
    ? CORNER_CELL_INDEX[orderIndex]
    : EDGE_CELL_INDEX[orderIndex];
}
