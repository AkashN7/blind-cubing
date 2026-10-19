import { traceLetterCycles, type LetterCycleTrace } from "./cycle-tracer";
import { ORBIT_NAME } from "./letter-state";
import { patternForAlg } from "./model";
import { DEFAULT_BUFFERS, type BldMethod, type SpeffzLetter } from "./speffz";

export interface ScrambleMemoTarget {
  letters: SpeffzLetter[];
  summary: string;
  corners: LetterCycleTrace;
  edges: LetterCycleTrace;
}

export async function buildExpectedLettersFromScramble(
  scramble: string,
  method: BldMethod,
): Promise<ScrambleMemoTarget> {
  const pattern = await patternForAlg(scramble);
  const buffers = DEFAULT_BUFFERS[method];

  const corners = traceLetterCycles(
    "corner",
    pattern.patternData[ORBIT_NAME.corner],
    buffers.corner,
  );
  const edges = traceLetterCycles(
    "edge",
    pattern.patternData[ORBIT_NAME.edge],
    buffers.edge,
  );
  const letters = [...corners.targets, ...edges.targets];

  return {
    letters,
    summary: letters.join(" "),
    corners,
    edges,
  };
}
