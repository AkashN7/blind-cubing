import { faceCellIndex } from "./face-layout";
import { CUBE_FACE_COLOR_NAMES } from "./face-colors";
import {
  PIECE_STICKER_LETTERS,
  SLOT_NAMES,
  occupantAt,
  type OrbitData,
} from "./letter-state";
import {
  getSticker,
  type CubeFace,
  type PieceType,
  type SpeffzLetter,
} from "./speffz";

export const CUBIE_TRAINING_MODES = ["both", "edges", "corners"] as const;

export type CubieTrainingMode = (typeof CUBIE_TRAINING_MODES)[number];

export const CUBIE_TRAINING_MODE_LABELS: Record<CubieTrainingMode, string> = {
  both: "Both",
  edges: "Edges",
  corners: "Corners",
};

export function isCubieTrainingMode(
  value: unknown,
): value is CubieTrainingMode {
  return (
    typeof value === "string" &&
    (CUBIE_TRAINING_MODES as readonly string[]).includes(value)
  );
}

export interface CubieCamera {
  yaw: number;
  pitch: number;
}

export interface CubieTrainerSticker {
  /** Sticker position on the slot, which determines the face and cell. */
  position: SpeffzLetter;
  /** Physical sticker letter, independent of where the piece is placed. */
  answer: SpeffzLetter;
  face: CubeFace;
  cell: number;
  color: CubeFace;
  marked: boolean;
}

export interface CubieTrainerRound {
  pieceType: PieceType;
  /** Canonical piece name, e.g. UFR or UF. */
  piece: string;
  slot: number;
  slotName: string;
  orientation: number;
  camera: CubieCamera;
  /** Faces of the placed piece that are visible from the initial camera. */
  visibleFaces: CubeFace[];
  stickers: CubieTrainerSticker[];
  answer: SpeffzLetter;
  markedFace: CubeFace;
  /** Slot-position letter of the marked sticker, when available. */
  markedSticker?: SpeffzLetter;
}

export type RandomSource = () => number;

type Vec3 = readonly [number, number, number];

const FACE_NORMALS: Record<CubeFace, Vec3> = {
  U: [0, -1, 0],
  D: [0, 1, 0],
  R: [1, 0, 0],
  L: [-1, 0, 0],
  F: [0, 0, 1],
  B: [0, 0, -1],
};

const DEGREES_TO_RADIANS = Math.PI / 180;
const RADIANS_TO_DEGREES = 180 / Math.PI;
const VISIBILITY_THRESHOLD = 0.05;

function normalize([x, y, z]: Vec3): Vec3 {
  const length = Math.hypot(x, y, z);
  return [x / length, y / length, z / length];
}

function weightedDirection(
  vectors: readonly { normal: Vec3; weight: number }[],
): Vec3 {
  return normalize([
    vectors.reduce((sum, { normal, weight }) => sum + normal[0] * weight, 0),
    vectors.reduce((sum, { normal, weight }) => sum + normal[1] * weight, 0),
    vectors.reduce((sum, { normal, weight }) => sum + normal[2] * weight, 0),
  ]);
}

function cameraForDirection(direction: Vec3): CubieCamera {
  const [x, y, z] = normalize(direction);
  const pitch =
    Math.asin(Math.max(-1, Math.min(1, y))) * RADIANS_TO_DEGREES;
  const yaw = Math.atan2(-x, z) * RADIANS_TO_DEGREES;

  return {
    yaw: Math.round(yaw * 100) / 100,
    pitch: Math.round(pitch * 100) / 100,
  };
}

/**
 * Signed screen-space Z of a face normal for the CSS transform
 * `rotateX(pitch) rotateY(yaw)`. Positive values face the viewer.
 */
export function faceNormalZ(face: CubeFace, camera: CubieCamera): number {
  const [x, y, z] = FACE_NORMALS[face];
  const yaw = camera.yaw * DEGREES_TO_RADIANS;
  const pitch = camera.pitch * DEGREES_TO_RADIANS;

  return (
    -Math.cos(pitch) * Math.sin(yaw) * x +
    Math.sin(pitch) * y +
    Math.cos(pitch) * Math.cos(yaw) * z
  );
}

export function isFaceVisible(face: CubeFace, camera: CubieCamera): boolean {
  return faceNormalZ(face, camera) > VISIBILITY_THRESHOLD;
}

function randomIndex(rng: RandomSource, length: number): number {
  return Math.min(length - 1, Math.floor(rng() * length));
}

function pickCamera(
  pieceType: PieceType,
  targetFaces: CubeFace[],
  rng: RandomSource,
): CubieCamera {
  if (pieceType === "edge") {
    const split = 0.5 + (rng() - 0.5) * 0.2;
    return cameraForDirection(
      weightedDirection([
        { normal: FACE_NORMALS[targetFaces[0]], weight: split },
        { normal: FACE_NORMALS[targetFaces[1]], weight: 1 - split },
      ]),
    );
  }

  if (rng() < 0.5) {
    const direction = weightedDirection(
      targetFaces.map((face) => ({
        normal: FACE_NORMALS[face],
        weight: 0.75 + rng() * 0.5,
      })),
    );
    return cameraForDirection(direction);
  }

  const hiddenIndex = randomIndex(rng, targetFaces.length);
  const visible = targetFaces.filter((_, index) => index !== hiddenIndex);
  const split = 0.5 + (rng() - 0.5) * 0.2;

  return cameraForDirection(
    weightedDirection([
      { normal: FACE_NORMALS[visible[0]], weight: split },
      { normal: FACE_NORMALS[visible[1]], weight: 1 - split },
      // Push the third face behind the cube so a two-sticker view cannot
      // accidentally show a sliver of the hidden sticker.
      { normal: FACE_NORMALS[targetFaces[hiddenIndex]], weight: -0.2 },
    ]),
  );
}

/**
 * Places a single physical piece in a slot with a valid orientation. The
 * rest of the cube is irrelevant because only this piece is rendered.
 */
export function createPlacedCubieRound(
  pieceType: PieceType,
  slot: number,
  pieceIndex: number,
  orientation: number,
  rng: RandomSource = Math.random,
): CubieTrainerRound {
  const slots = PIECE_STICKER_LETTERS[pieceType];
  if (!Number.isInteger(slot) || slot < 0 || slot >= slots.length) {
    throw new Error(`Invalid ${pieceType} slot: ${slot}`);
  }
  if (
    !Number.isInteger(pieceIndex) ||
    pieceIndex < 0 ||
    pieceIndex >= slots.length
  ) {
    throw new Error(`Invalid ${pieceType} piece: ${pieceIndex}`);
  }

  const orientationCount = pieceType === "corner" ? 3 : 2;
  if (
    !Number.isInteger(orientation) ||
    orientation < 0 ||
    orientation >= orientationCount
  ) {
    throw new Error(`Invalid ${pieceType} orientation: ${orientation}`);
  }

  const pieces = slots.map((_, index) => index);
  const orientations = slots.map(() => 0);
  pieces[slot] = pieceIndex;
  orientations[slot] = orientation;
  const orbit: OrbitData = { pieces, orientation: orientations };

  const stickers: CubieTrainerSticker[] = slots[slot].map((position) => {
    const answer = occupantAt(pieceType, orbit, position);
    return {
      position,
      answer,
      face: getSticker(pieceType, position).face,
      cell: faceCellIndex(pieceType, position),
      color: getSticker(pieceType, answer).face,
      marked: false,
    };
  });

  const targetFaces = stickers.map((sticker) => sticker.face);
  const camera = pickCamera(pieceType, targetFaces, rng);
  const visibleFaces = targetFaces.filter((face) =>
    isFaceVisible(face, camera),
  );
  const visibleStickers = stickers.filter((sticker) =>
    visibleFaces.includes(sticker.face),
  );
  const marked = visibleStickers[randomIndex(rng, visibleStickers.length)];
  for (const sticker of stickers) {
    sticker.marked = sticker === marked;
  }

  return {
    pieceType,
    piece: getSticker(pieceType, stickers[0].answer).piece,
    slot,
    slotName: SLOT_NAMES[pieceType][slot],
    orientation,
    camera,
    visibleFaces,
    stickers,
    answer: marked.answer,
    markedFace: marked.face,
    markedSticker: marked.position,
  };
}

export interface CreateCubieRoundOptions {
  mode: CubieTrainingMode;
  rng?: RandomSource;
}

export function createCubieRound({
  mode,
  rng = Math.random,
}: CreateCubieRoundOptions): CubieTrainerRound {
  const pieceType: PieceType =
    mode === "edges"
      ? "edge"
      : mode === "corners"
        ? "corner"
        : rng() < 0.5
          ? "edge"
          : "corner";

  const slots = PIECE_STICKER_LETTERS[pieceType];
  const slot = randomIndex(rng, slots.length);
  const pieceIndex = randomIndex(rng, slots.length);
  const orientation = randomIndex(rng, pieceType === "corner" ? 3 : 2);

  return createPlacedCubieRound(
    pieceType,
    slot,
    pieceIndex,
    orientation,
    rng,
  );
}

function listColors(faces: CubeFace[]): string {
  const names = faces.map((face) => CUBE_FACE_COLOR_NAMES[face]);
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}`;
}

export function describeCubieRound(round: CubieTrainerRound): string {
  const colors = round.stickers
    .filter((sticker) => round.visibleFaces.includes(sticker.face))
    .map((sticker) => sticker.color);
  const marked = round.stickers.find((sticker) => sticker.marked);
  const label = round.pieceType === "corner" ? "Corner" : "Edge";

  return `${label} showing ${listColors(colors)} stickers. Marked sticker: ${
    marked ? CUBE_FACE_COLOR_NAMES[marked.color] : "unknown"
  }.`;
}
