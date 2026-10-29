import {
  PIECE_STICKER_LETTERS,
  occupantAt,
  type OrbitData,
} from "@/lib/cube/letter-state";
import { buildParitySwapMap, letterSlot } from "@/lib/cube/cycle-tracer";
import type {
  CornerTwistDirection,
  ScrambleMemoTarget,
} from "@/lib/cube/scramble-trainer";
import {
  SPEFFZ_LETTERS,
  formatStickerLabel,
  type BldMethod,
  type PieceType,
  type SpeffzLetter,
} from "@/lib/cube/speffz";

export interface MemoSubmission {
  edges: string;
  corners: string;
  edgeFlips: string;
  cornerTwists: string;
}

export interface MemoSectionResult {
  valid: boolean;
  message: string;
  expected: string[];
  actual: string[];
  missing: string[];
  extras: string[];
}

export type MemoSectionKey =
  | "edges"
  | "corners"
  | "edgeFlips"
  | "cornerTwists";

export interface VerificationResult {
  valid: boolean;
  supported: boolean;
  sections: Record<MemoSectionKey, MemoSectionResult>;
  cycleSummary: {
    corners: string[];
    edges: string[];
  };
  diagnostics: string[];
  summary: string;
}

interface ParsedLetters {
  letters: SpeffzLetter[];
  invalid: string[];
}

interface ParsedTwist {
  letter: SpeffzLetter;
  direction: CornerTwistDirection;
}

interface ParsedTwists {
  twists: ParsedTwist[];
  invalid: string[];
}

interface PathValidation {
  valid: boolean;
  message: string;
}

const SECTION_LABELS: Record<MemoSectionKey, string> = {
  edges: "Edges",
  corners: "Corners",
  edgeFlips: "Edge flips",
  cornerTwists: "Corner twists",
};

const SPEFFZ_SET = new Set<string>(SPEFFZ_LETTERS);
const SEPARATOR_PATTERN = /[\s,;|]/;
const SEPARATORS_PATTERN = /[\s,;|]+/g;

function parseLetters(raw: string): ParsedLetters {
  const letters: SpeffzLetter[] = [];
  const invalid: string[] = [];

  for (const character of raw.toUpperCase()) {
    if (/[A-Z]/.test(character)) {
      if (SPEFFZ_SET.has(character)) {
        letters.push(character as SpeffzLetter);
      } else {
        invalid.push(character);
      }
    } else if (!SEPARATOR_PATTERN.test(character)) {
      invalid.push(character);
    }
  }

  return {
    letters,
    invalid: Array.from(new Set(invalid)),
  };
}

function parseTwists(raw: string): ParsedTwists {
  const normalized = raw.toUpperCase();
  const twistPattern = /([A-Z])\s*(CW|CCW)/g;
  const twists: ParsedTwist[] = [];
  const invalid: string[] = [];

  for (const match of normalized.matchAll(twistPattern)) {
    const letter = match[1];
    if (SPEFFZ_SET.has(letter)) {
      twists.push({
        letter: letter as SpeffzLetter,
        direction: match[2] === "CW" ? "cw" : "ccw",
      });
    } else {
      invalid.push(letter);
    }
  }

  const leftover = normalized
    .replace(twistPattern, " ")
    .replace(SEPARATORS_PATTERN, "");

  if (leftover) {
    invalid.push(leftover);
  }

  return {
    twists,
    invalid: Array.from(new Set(invalid)),
  };
}

function diffMultiset(expected: string[], actual: string[]) {
  const expectedCounts = new Map<string, number>();
  const actualCounts = new Map<string, number>();

  for (const item of expected) {
    expectedCounts.set(item, (expectedCounts.get(item) ?? 0) + 1);
  }
  for (const item of actual) {
    actualCounts.set(item, (actualCounts.get(item) ?? 0) + 1);
  }

  const missing: string[] = [];
  const extras: string[] = [];

  for (const [item, count] of expectedCounts) {
    const difference = count - (actualCounts.get(item) ?? 0);
    for (let index = 0; index < difference; index += 1) {
      missing.push(item);
    }
  }

  for (const [item, count] of actualCounts) {
    const difference = count - (expectedCounts.get(item) ?? 0);
    for (let index = 0; index < difference; index += 1) {
      extras.push(item);
    }
  }

  return { missing, extras };
}

function validateMemoPath(
  pieceType: PieceType,
  data: OrbitData,
  buffer: SpeffzLetter,
  userLetters: SpeffzLetter[],
  paritySwap?: Partial<Record<SpeffzLetter, SpeffzLetter>>,
): PathValidation {
  const pieceCount = PIECE_STICKER_LETTERS[pieceType].length;
  const maxSteps = pieceCount * 3;
  const bufferSlot = letterSlot(pieceType, buffer);
  const bufferLetters = new Set(PIECE_STICKER_LETTERS[pieceType][bufferSlot]);
  const visitedSlots = new Set<number>();
  let index = 0;
  let failure: string | undefined;

  const nextTarget = (letter: SpeffzLetter): SpeffzLetter => {
    const occupant = occupantAt(pieceType, data, letter);
    return paritySwap?.[occupant] ?? occupant;
  };

  const fail = (message: string): false => {
    failure = message;
    return false;
  };

  const consume = (expected: SpeffzLetter): boolean => {
    if (index >= userLetters.length) {
      return fail(`Missing ${expected} at position ${index + 1}.`);
    }
    if (userLetters[index] !== expected) {
      return fail(
        `At position ${index + 1}, expected ${expected} but got ${userLetters[index]}.`,
      );
    }
    index += 1;
    return true;
  };

  const bufferMoved = data.pieces[bufferSlot] !== bufferSlot;
  if (bufferMoved) {
    visitedSlots.add(bufferSlot);
    let current = buffer;
    let closed = false;

    for (let step = 0; step < maxSteps; step += 1) {
      const target = nextTarget(current);

      if (bufferLetters.has(target)) {
        closed = true;
        break;
      }
      if (!consume(target)) {
        return { valid: false, message: failure ?? "Memo path is incomplete." };
      }

      const targetSlot = letterSlot(pieceType, target);
      if (visitedSlots.has(targetSlot)) {
        return {
          valid: false,
          message: `${target} repeats a piece already covered by the buffer cycle.`,
        };
      }

      visitedSlots.add(targetSlot);
      current = target;
    }

    if (!closed) {
      return {
        valid: false,
        message: "Could not close the buffer cycle.",
      };
    }
  }

  while (true) {
    let nextUnsolvedSlot = -1;
    for (let slot = 0; slot < pieceCount; slot += 1) {
      if (data.pieces[slot] !== slot && !visitedSlots.has(slot)) {
        nextUnsolvedSlot = slot;
        break;
      }
    }

    if (nextUnsolvedSlot === -1) break;

    if (index >= userLetters.length) {
      return {
        valid: false,
        message: `Missing targets for ${PIECE_STICKER_LETTERS[pieceType][nextUnsolvedSlot][0]} and the remaining unsolved pieces.`,
      };
    }

    const start = userLetters[index];
    const startSlot = letterSlot(pieceType, start);

    if (data.pieces[startSlot] === startSlot) {
      return {
        valid: false,
        message:
          data.orientation[startSlot] === 0
            ? `${start} belongs to a solved piece and is not part of the memo.`
            : `${start} belongs to an orientation-only piece; use the flips or twists section instead.`,
      };
    }

    if (visitedSlots.has(startSlot)) {
      return {
        valid: false,
        message: `${start} belongs to a piece that was already covered.`,
      };
    }

    if (!consume(start)) {
      return { valid: false, message: failure ?? "Memo path is incomplete." };
    }
    visitedSlots.add(startSlot);

    let current = start;
    let closed = false;

    for (let step = 0; step < maxSteps; step += 1) {
      const target = nextTarget(current);
      const targetSlot = letterSlot(pieceType, target);

      if (targetSlot === startSlot) {
        if (!consume(target)) {
          return { valid: false, message: failure ?? "Memo path is incomplete." };
        }
        closed = true;
        break;
      }

      if (bufferLetters.has(target)) {
        closed = true;
        break;
      }

      if (!consume(target)) {
        return { valid: false, message: failure ?? "Memo path is incomplete." };
      }

      if (visitedSlots.has(targetSlot)) {
        return {
          valid: false,
          message: `${target} repeats a piece already covered by this memo path.`,
        };
      }

      visitedSlots.add(targetSlot);
      current = target;
    }

    if (!closed) {
      return {
        valid: false,
        message: `Could not close the cycle starting at ${start}.`,
      };
    }
  }

  if (index < userLetters.length) {
    return {
      valid: false,
      message: `Extra targets: ${userLetters.slice(index).join(" ")}.`,
    };
  }

  return { valid: true, message: "Memo path matches." };
}

function validateMemoSection(
  pieceType: PieceType,
  raw: string,
  target: ScrambleMemoTarget,
  data: OrbitData,
  buffer: SpeffzLetter,
  paritySwap?: Partial<Record<SpeffzLetter, SpeffzLetter>>,
): MemoSectionResult {
  const parsed = parseLetters(raw);
  const expected = pieceType === "edge" ? target.edges : target.corners;
  const path = validateMemoPath(
    pieceType,
    data,
    buffer,
    parsed.letters,
    paritySwap,
  );
  const diff = diffMultiset(expected, parsed.letters);

  if (parsed.invalid.length > 0) {
    return {
      valid: false,
      message: `Invalid letters: ${parsed.invalid.join(" ")}.`,
      expected,
      actual: parsed.letters,
      missing: diff.missing,
      extras: [...diff.extras, ...parsed.invalid],
    };
  }

  return {
    valid: path.valid,
    message: path.message,
    expected,
    actual: parsed.letters,
    missing: path.valid ? [] : diff.missing,
    extras: path.valid ? [] : diff.extras,
  };
}

function validateEdgeFlips(
  raw: string,
  target: ScrambleMemoTarget,
): MemoSectionResult {
  const parsed = parseLetters(raw);
  const bufferSlot = letterSlot("edge", target.buffers.edge);
  const expectedByPiece = new Map<number, SpeffzLetter>();
  const actualByPiece = new Map<number, SpeffzLetter>();
  const errors: string[] = [];

  for (const letter of target.edgeFlips) {
    expectedByPiece.set(letterSlot("edge", letter), letter);
  }

  for (const letter of parsed.letters) {
    const slot = letterSlot("edge", letter);
    if (slot === bufferSlot) {
      errors.push(
        `${formatStickerLabel("edge", letter)} is on the buffer piece and must be omitted.`,
      );
      continue;
    }
    if (actualByPiece.has(slot)) {
      errors.push(`${letter} duplicates another sticker on the same edge.`);
      continue;
    }
    actualByPiece.set(slot, letter);
  }

  const missing = [...expectedByPiece.entries()]
    .filter(([slot]) => !actualByPiece.has(slot))
    .map(([, letter]) => letter);
  const extras = [...actualByPiece.entries()]
    .filter(([slot]) => !expectedByPiece.has(slot))
    .map(([, letter]) => letter);

  const valid =
    parsed.invalid.length === 0 &&
    errors.length === 0 &&
    missing.length === 0 &&
    extras.length === 0;
  const message = valid
    ? expectedByPiece.size === 0
      ? "No edge flips."
      : "Edge flips correct."
    : parsed.invalid.length > 0
      ? `Invalid letters: ${parsed.invalid.join(" ")}.`
      : errors[0] ??
        `Missing flips: ${missing.join(" ") || "none"}. Extras: ${extras.join(" ") || "none"}.`;

  return {
    valid,
    message,
    expected: target.edgeFlips,
    actual: parsed.letters,
    missing,
    extras: [...extras, ...parsed.invalid],
  };
}

function validateCornerTwists(
  raw: string,
  target: ScrambleMemoTarget,
): MemoSectionResult {
  const parsed = parseTwists(raw);
  const bufferSlot = letterSlot("corner", target.buffers.corner);
  const expectedByPiece = new Map<
    number,
    { letter: SpeffzLetter; direction: CornerTwistDirection }
  >();
  const actualByPiece = new Map<
    number,
    { letter: SpeffzLetter; direction: CornerTwistDirection }
  >();
  const errors: string[] = [];

  for (const twist of target.cornerTwists) {
    expectedByPiece.set(letterSlot("corner", twist.letter), twist);
  }

  for (const twist of parsed.twists) {
    const slot = letterSlot("corner", twist.letter);
    if (slot === bufferSlot) {
      errors.push(
        `${formatStickerLabel("corner", twist.letter)} is on the buffer piece and must be omitted.`,
      );
      continue;
    }
    if (actualByPiece.has(slot)) {
      errors.push(
        `${twist.letter} duplicates another sticker on the same corner.`,
      );
      continue;
    }
    actualByPiece.set(slot, twist);
  }

  const missing: string[] = [];
  const extras: string[] = [];

  for (const [slot, expected] of expectedByPiece) {
    const actual = actualByPiece.get(slot);
    if (!actual) {
      missing.push(`${expected.letter} ${expected.direction}`);
    } else if (actual.direction !== expected.direction) {
      errors.push(
        `${expected.letter} should be ${expected.direction}, got ${actual.direction}.`,
      );
    }
  }

  for (const [slot, actual] of actualByPiece) {
    if (!expectedByPiece.has(slot)) {
      extras.push(`${actual.letter} ${actual.direction}`);
    }
  }

  const valid =
    parsed.invalid.length === 0 &&
    errors.length === 0 &&
    missing.length === 0 &&
    extras.length === 0;
  const message = valid
    ? expectedByPiece.size === 0
      ? "No corner twists."
      : "Corner twists correct."
    : parsed.invalid.length > 0
      ? `Invalid twists: ${parsed.invalid.join(" ")}.`
      : errors[0] ??
        `Missing twists: ${missing.join(", ") || "none"}. Extras: ${extras.join(", ") || "none"}.`;

  return {
    valid,
    message,
    expected: target.cornerTwists.map(
      ({ letter, direction }) => `${letter} ${direction}`,
    ),
    actual: parsed.twists.map(
      ({ letter, direction }) => `${letter} ${direction}`,
    ),
    missing,
    extras: [...extras, ...parsed.invalid],
  };
}

function emptySection(message: string): MemoSectionResult {
  return {
    valid: false,
    message,
    expected: [],
    actual: [],
    missing: [],
    extras: [],
  };
}

export function verifyMemoTarget(
  submission: MemoSubmission,
  method: BldMethod,
  target: ScrambleMemoTarget,
): VerificationResult {
  if (method !== "3style") {
    const message =
      "Scramble Trainer verification is currently available for 3-Style only.";
    return {
      valid: false,
      supported: false,
      sections: {
        edges: emptySection(message),
        corners: emptySection(message),
        edgeFlips: emptySection(message),
        cornerTwists: emptySection(message),
      },
      cycleSummary: { corners: [], edges: [] },
      diagnostics: [message],
      summary: message,
    };
  }

  const paritySwap = target.parity
    ? buildParitySwapMap(
        target.buffers.edge,
        target.parityEdgeSwap,
      )
    : undefined;

  const sections: Record<MemoSectionKey, MemoSectionResult> = {
    edges: validateMemoSection(
      "edge",
      submission.edges,
      target,
      target.edgeData,
      target.buffers.edge,
      paritySwap,
    ),
    corners: validateMemoSection(
      "corner",
      submission.corners,
      target,
      target.cornerData,
      target.buffers.corner,
    ),
    edgeFlips: validateEdgeFlips(submission.edgeFlips, target),
    cornerTwists: validateCornerTwists(submission.cornerTwists, target),
  };

  const valid = Object.values(sections).every((section) => section.valid);
  const diagnostics = Object.entries(sections)
    .filter(([, section]) => !section.valid)
    .map(
      ([key, section]) =>
        `${SECTION_LABELS[key as MemoSectionKey]}: ${section.message}`,
    );

  return {
    valid,
    supported: true,
    sections,
    cycleSummary: {
      corners: target.cornerTrace.summary,
      edges: target.edgeTrace.summary,
    },
    diagnostics:
      diagnostics.length > 0 ? diagnostics : ["All memo sections match."],
    summary: valid
      ? "Correct — every memo section matches the scramble."
      : "One or more memo sections need another look.",
  };
}
