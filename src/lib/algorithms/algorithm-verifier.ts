import { Alg } from "cubing/alg";
import type { KPattern } from "cubing/kpuzzle";
import { patternForAlg } from "@/lib/cube/model";
import {
  DEFAULT_BUFFERS,
  SPEFFZ_LETTERS,
  formatStickerLabel,
  type BldMethod,
  type PieceType,
  type SpeffzLetter,
} from "@/lib/cube/speffz";
import { checkThreeCycle, type ThreeCycleCheck } from "@/lib/cube/three-cycle";

export type AlgorithmVerificationIssue = {
  type:
    | "empty-sequence"
    | "invalid-token"
    | "invalid-target"
    | "reversed-target"
    | "target-mismatch"
    | "target-side-effects";
  message: string;
};

export interface AlgorithmVerificationResult {
  valid: boolean;
  issues: AlgorithmVerificationIssue[];
  moveCount: number;
  normalizedSequence?: string;
  deepCheck?: ThreeCycleCheck;
}

const SPEFFZ_SET: ReadonlySet<string> = new Set(SPEFFZ_LETTERS);

export function normalizeAlgorithmInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("[")) return trimmed;

  let depth = 0;
  let hasTopLevelSeparator = false;
  for (const char of trimmed) {
    if (char === "[") depth += 1;
    else if (char === "]") depth -= 1;
    if (depth < 0) return trimmed;
    if (depth === 0 && (char === ":" || char === ",")) {
      hasTopLevelSeparator = true;
    }
  }

  if (depth !== 0 || !hasTopLevelSeparator) return trimmed;
  return `[${trimmed}]`;
}

function sequenceParsingHint(raw: string, error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const openBrackets = (raw.match(/\[/g) ?? []).length;
  const closeBrackets = (raw.match(/\]/g) ?? []).length;

  if (openBrackets !== closeBrackets) {
    return `Brackets are unbalanced (${openBrackets} "[" and ${closeBrackets} "]"); every bracket needs a match.`;
  }
  if (message.includes("Invalid move")) {
    const move = message.split(":").slice(1).join(":").trim();
    return `"${move || "Unknown move"}" is not a valid move. Use face turns (R, U, F…), modifiers (' 2), wide/slice moves (r, M, E, S), or rotations (x, y, z).`;
  }
  if (message.includes("Unexpected character")) {
    const character = message.split("Unexpected character:")[1]?.trim().split(/\s/)[0];
    return `Unexpected character${character ? ` "${character}"` : ""}. Use turns like R U R', wide/slice moves like r, M, E, S, rotations like x, y, z, and brackets for commutators: [R D R', U'] or [R' B' R : [R D R' , U']].`;
  }
  return `Could not parse the algorithm. Examples: R U R' U', [R D R', U'], or R D R' , U' (outer brackets optional).`;
}

function parseTargetLetters(target: string): {
  letters: string[];
  invalid: string[];
} {
  const letters = Array.from(target.toUpperCase()).filter((char) =>
    /[A-Z]/.test(char),
  );
  return {
    letters,
    invalid: letters.filter((letter) => !SPEFFZ_SET.has(letter)),
  };
}

function targetIssues(
  target: string,
  method: BldMethod,
): AlgorithmVerificationIssue[] {
  const { letters, invalid } = parseTargetLetters(target);

  if (letters.length === 0) {
    return [
      {
        type: "invalid-target",
        message: "Enter a target such as the letter pair AB.",
      },
    ];
  }
  if (invalid.length > 0) {
    return [
      {
        type: "invalid-target",
        message: `Target letters must be A–X: found ${invalid.join(", ")}.`,
      },
    ];
  }
  if (method === "3style" && letters.length !== 2) {
    return [
      {
        type: "invalid-target",
        message: "3-Style targets are letter pairs such as AB.",
      },
    ];
  }
  if (method !== "3style" && letters.length > 2) {
    return [
      { type: "invalid-target", message: "Targets are one or two letters." },
    ];
  }
  if (letters.length === 2 && letters[0] === letters[1]) {
    return [
      {
        type: "invalid-target",
        message: "The two target letters must be different.",
      },
    ];
  }
  return [];
}

export function verifyAlgorithmSequence(
  sequence: string,
  target: string,
  method: BldMethod = "3style",
): AlgorithmVerificationResult {
  const issues: AlgorithmVerificationIssue[] = [];
  const normalizedSequence = normalizeAlgorithmInput(sequence);
  let moveCount = 0;

  let alg: Alg | undefined;
  try {
    alg = new Alg(normalizedSequence);
  } catch (error) {
    issues.push({
      type: "invalid-token",
      message: sequenceParsingHint(sequence, error),
    });
  }

  if (alg) {
    if (alg.toString().trim() === "") {
      issues.push({
        type: "empty-sequence",
        message: "Enter an algorithm, e.g. R U R' U' or [R D R', U'].",
      });
    } else {
      moveCount = Array.from(alg.experimentalLeafMoves()).length;
    }
  }

  issues.push(...targetIssues(target, method));

  return {
    valid: issues.length === 0,
    issues,
    moveCount,
    ...(normalizedSequence !== sequence.trim()
      ? { normalizedSequence }
      : {}),
  };
}

function deepCheckIssues(
  check: ThreeCycleCheck,
  context: { first: SpeffzLetter; second: SpeffzLetter; buffer: SpeffzLetter },
): AlgorithmVerificationIssue[] {
  const { first, second, buffer } = context;
  const chain = [buffer, ...check.movementChain].join("→");

  switch (check.kind) {
    case "standard":
      return [];
    case "reversed":
      return [
        {
          type: "reversed-target",
          message: `Sequence solves ${second}${first} instead of ${first}${second}.`,
        },
      ];
    case "mismatched-cycle":
      return [
        {
          type: "target-mismatch",
          message: `Sequence cycles the right pieces but the sticker mapping does not match ${first}${second} (buffer chain ${chain}).`,
        },
      ];
    case "wrong-cycle":
      return [
        {
          type: "target-mismatch",
          message: `Sequence is a 3-cycle over different pieces (${check.movedPieces.join(", ")}); it does not solve ${first}${second}.`,
        },
      ];
    case "side-effects":
      return [
        {
          type: "target-side-effects",
          message: `Sequence moves ${check.movedPieceCount} pieces; a 3-Style algorithm must move exactly three (use a 3-cycle such as [R D R', U']).`,
        },
      ];
    case "no-op":
      return [
        {
          type: "target-mismatch",
          message: "Sequence does not move any pieces.",
        },
      ];
    case "same-piece":
      return [
        {
          type: "invalid-target",
          message: `Target letters ${first} and ${second} belong to the same piece; a 3-cycle cannot solve this target.`,
        },
      ];
  }
}

export async function verifyAlgorithm(
  sequence: string,
  target: string,
  method: BldMethod = "3style",
  pieceType: PieceType = "corner",
  buffer: SpeffzLetter = DEFAULT_BUFFERS["3style"][pieceType],
): Promise<AlgorithmVerificationResult> {
  const base = verifyAlgorithmSequence(sequence, target, method);
  if (!base.valid) return base;

  let pattern: KPattern;
  try {
    pattern = await patternForAlg(normalizeAlgorithmInput(sequence));
  } catch (error) {
    return {
      ...base,
      valid: false,
      issues: [
        ...base.issues,
        {
          type: "invalid-token",
          message: sequenceParsingHint(sequence, error),
        },
      ],
    };
  }

  if (method !== "3style") return base;

  const [first, second] = parseTargetLetters(target).letters as [
    SpeffzLetter,
    SpeffzLetter,
  ];

  if (first === buffer || second === buffer) {
    return {
      ...base,
      valid: false,
      issues: [
        ...base.issues,
        {
          type: "invalid-target",
          message: `The target pair cannot include the buffer ${formatStickerLabel(pieceType, buffer)}.`,
        },
      ],
    };
  }

  const deepCheck = checkThreeCycle(pattern, pieceType, buffer, first, second);
  const issues = [
    ...base.issues,
    ...deepCheckIssues(deepCheck, { first, second, buffer }),
  ];

  return { ...base, valid: issues.length === 0, issues, deepCheck };
}
