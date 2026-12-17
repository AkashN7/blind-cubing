import { db, type ScrambleAttempt, type ScrambleErrorType } from "@/db/database";
import type { MemoSectionResult, VerificationResult } from "@/lib/verification/verifier";
import { traceLetterCycles } from "./cycle-tracer";
import type { ScrambleMemoTarget } from "./scramble-trainer";

const ERROR_TYPE_ORDER: readonly ScrambleErrorType[] = [
  "wrong_target",
  "missed_flip",
  "extra_flip",
  "twist_direction",
  "missed_twist",
  "extra_twist",
  "parity",
  "invalid_cycle",
  "invalid_input",
];

function sameSequence(left: readonly string[], right: readonly string[]): boolean {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

function classifyMemoSection(
  pieceType: "edge" | "corner",
  section: MemoSectionResult,
  target: ScrambleMemoTarget,
): ScrambleErrorType[] {
  if (section.valid) return [];

  const message = section.message;
  if (/^Invalid letters:/i.test(message)) return ["invalid_input"];
  if (/repeats a piece|Could not close|already covered/i.test(message)) {
    return ["invalid_cycle"];
  }

  if (pieceType === "edge" && target.parity) {
    const unswapped = traceLetterCycles(
      "edge",
      target.edgeData,
      target.buffers.edge,
    ).targets;
    if (
      !sameSequence(unswapped, target.edges) &&
      sameSequence(section.actual, unswapped)
    ) {
      return ["parity"];
    }
  }

  return ["wrong_target"];
}

function classifyEdgeFlips(section: MemoSectionResult): ScrambleErrorType[] {
  if (section.valid) return [];

  const types: ScrambleErrorType[] = [];
  const message = section.message;
  if (
    /^Invalid letters:/i.test(message) ||
    /must be omitted|duplicates another sticker/i.test(message)
  ) {
    types.push("invalid_input");
  }
  if (section.missing.length > 0) {
    types.push("missed_flip");
  }
  if (section.extras.some((item) => /^[A-X]$/.test(item))) {
    types.push("extra_flip");
  }
  return types;
}

function classifyCornerTwists(
  section: MemoSectionResult,
): ScrambleErrorType[] {
  if (section.valid) return [];

  const types: ScrambleErrorType[] = [];
  const message = section.message;
  if (
    /^Invalid twists:/i.test(message) ||
    /must be omitted|duplicates another sticker/i.test(message)
  ) {
    types.push("invalid_input");
  }
  if (/should be (?:cw|ccw), got (?:cw|ccw)/i.test(message)) {
    types.push("twist_direction");
  }
  if (section.missing.length > 0) {
    types.push("missed_twist");
  }
  if (section.extras.some((item) => /^[A-X] (?:cw|ccw)$/i.test(item))) {
    types.push("extra_twist");
  }
  return types;
}

export function extractScrambleErrorTypes(
  verification: VerificationResult,
  target: ScrambleMemoTarget,
): ScrambleErrorType[] {
  if (!verification.supported) return [];

  const types = new Set<ScrambleErrorType>();
  for (const type of classifyMemoSection(
    "edge",
    verification.sections.edges,
    target,
  )) {
    types.add(type);
  }
  for (const type of classifyMemoSection(
    "corner",
    verification.sections.corners,
    target,
  )) {
    types.add(type);
  }
  for (const type of classifyEdgeFlips(verification.sections.edgeFlips)) {
    types.add(type);
  }
  for (const type of classifyCornerTwists(
    verification.sections.cornerTwists,
  )) {
    types.add(type);
  }

  return ERROR_TYPE_ORDER.filter((type) => types.has(type));
}

export async function recordScrambleAttempt(
  input: Omit<ScrambleAttempt, "id">,
): Promise<number | undefined> {
  return db.scrambleAttempts.add(input);
}
