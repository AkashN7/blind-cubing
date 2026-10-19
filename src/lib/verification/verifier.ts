import type { ScrambleMemoTarget } from "@/lib/cube/scramble-trainer";
import type { BldMethod, SpeffzLetter } from "@/lib/cube/speffz";
import { analyzeMemoMismatch } from "./diagnostics";
import { memoToCycleTargets, parseMemoForMethod } from "./method-adapter";

export type VerificationResult = {
  valid: boolean;
  expected: string[];
  actual: string[];
  missing: string[];
  extras: string[];
  cycleSummary: {
    corners: string[];
    edges: string[];
  };
  diagnostics: string[];
  summary: string;
};

function buildExpectedTargets(
  method: BldMethod,
  letters: SpeffzLetter[],
): string[] {
  if (method !== "3style") return letters;

  return letters.reduce<string[]>((accumulator, current, index, all) => {
    if (index % 2 === 0 && index + 1 < all.length) {
      accumulator.push(`${current}${all[index + 1]}`);
    }
    return accumulator;
  }, []);
}

export function verifyMemoTarget(
  memo: string,
  method: BldMethod,
  target: ScrambleMemoTarget,
): VerificationResult {
  const expected = buildExpectedTargets(method, target.letters);
  const actual = memoToCycleTargets(method, memo);
  const diagnostics = analyzeMemoMismatch(expected, actual);
  const cycleSummary = {
    corners: target.corners.summary,
    edges: target.edges.summary,
  };

  const output: VerificationResult = {
    valid: diagnostics.missing.length === 0 && diagnostics.extras.length === 0,
    expected,
    actual,
    missing: diagnostics.missing,
    extras: diagnostics.extras,
    cycleSummary,
    diagnostics: [
      diagnostics.summary,
      ...(diagnostics.parityWarning ? ["Parity warning: your memo may be tracing the wrong target sequence."] : []),
      ...(diagnostics.cycleWarning ? ["Cycle warning: the memo length does not match the scramble cycle pattern."] : []),
      ...(diagnostics.orientationWarning ? ["Orientation warning: some target groups match, but the cycle orientation is off."] : []),
      `Cube cycles: ${cycleSummary.corners.length + cycleSummary.edges.length} tracked piece groups.`,
      `Parsed memo: ${parseMemoForMethod(method, memo).normalized || "no valid targets"}`,
    ],
    summary: diagnostics.summary,
  };

  return output;
}
