import {
  PIECE_STICKER_LETTERS,
  ORBIT_NAME,
  type OrbitData,
} from "./letter-state";
import {
  buildParitySwapMap,
  letterSlot,
  traceLetterCycles,
  type LetterCycleTrace,
} from "./cycle-tracer";
import { normalize3x3x3Orientation, patternForAlg } from "./model";
import {
  DEFAULT_BUFFERS,
  type BldMethod,
  type SpeffzLetter,
} from "./speffz";

export type CornerTwistDirection = "cw" | "ccw";

export interface CornerTwist {
  letter: SpeffzLetter;
  direction: CornerTwistDirection;
}

export interface ScrambleMemoTarget {
  edges: SpeffzLetter[];
  corners: SpeffzLetter[];
  edgeFlips: SpeffzLetter[];
  cornerTwists: CornerTwist[];
  parity: boolean;
  buffers: {
    corner: SpeffzLetter;
    edge: SpeffzLetter;
  };
  parityEdgeSwap: SpeffzLetter;
  cornerTrace: LetterCycleTrace;
  edgeTrace: LetterCycleTrace;
  cornerData: OrbitData;
  edgeData: OrbitData;
}

export interface ScrambleBufferSelection {
  corner?: SpeffzLetter;
  edge?: SpeffzLetter;
  parityEdgeSwap?: SpeffzLetter;
}

export const DEFAULT_PARITY_EDGE_SWAP: SpeffzLetter = "B";

export function formatMemoSequence(letters: readonly SpeffzLetter[]): string {
  const groups: string[] = [];
  for (let index = 0; index < letters.length; index += 2) {
    groups.push(letters.slice(index, index + 2).join(""));
  }
  return groups.join(" ");
}

export function formatCornerTwists(
  twists: readonly CornerTwist[],
): string {
  return twists
    .map(({ letter, direction }) => `${letter} ${direction}`)
    .join(", ");
}

export function detectEdgeFlips(
  data: OrbitData,
  edgeBuffer: SpeffzLetter,
): SpeffzLetter[] {
  const bufferSlot = letterSlot("edge", edgeBuffer);

  return data.pieces.flatMap((piece, slot) => {
    if (piece !== slot || data.orientation[slot] === 0 || slot === bufferSlot) {
      return [];
    }

    return [PIECE_STICKER_LETTERS.edge[slot][0]];
  });
}

export function detectCornerTwists(
  data: OrbitData,
  cornerBuffer: SpeffzLetter,
): CornerTwist[] {
  const bufferSlot = letterSlot("corner", cornerBuffer);

  return data.pieces.flatMap((piece, slot) => {
    if (piece !== slot || data.orientation[slot] === 0 || slot === bufferSlot) {
      return [];
    }

    return [
      {
        letter: PIECE_STICKER_LETTERS.corner[slot][0],
        direction:
          data.orientation[slot] === 2 ? ("cw" as const) : ("ccw" as const),
      },
    ];
  });
}

export async function buildExpectedLettersFromScramble(
  scramble: string,
  method: BldMethod,
  buffers: ScrambleBufferSelection = {},
): Promise<ScrambleMemoTarget> {
  const pattern = await normalize3x3x3Orientation(await patternForAlg(scramble));
  const defaults = DEFAULT_BUFFERS[method];
  const cornerBuffer = buffers.corner ?? defaults.corner;
  const edgeBuffer = buffers.edge ?? defaults.edge;
  const parityEdgeSwap =
    buffers.parityEdgeSwap ?? DEFAULT_PARITY_EDGE_SWAP;

  const cornerData = pattern.patternData[ORBIT_NAME.corner] as OrbitData;
  const edgeData = pattern.patternData[ORBIT_NAME.edge] as OrbitData;

  const cornerTrace = traceLetterCycles("corner", cornerData, cornerBuffer);
  const parity = cornerTrace.targets.length % 2 === 1;
  const paritySwap =
    method === "3style" && parity
      ? buildParitySwapMap(edgeBuffer, parityEdgeSwap)
      : undefined;
  const edgeTrace = traceLetterCycles("edge", edgeData, edgeBuffer, {
    paritySwap,
  });

  return {
    edges: edgeTrace.targets,
    corners: cornerTrace.targets,
    edgeFlips: detectEdgeFlips(edgeData, edgeBuffer),
    cornerTwists: detectCornerTwists(cornerData, cornerBuffer),
    parity,
    buffers: {
      corner: cornerBuffer,
      edge: edgeBuffer,
    },
    parityEdgeSwap,
    cornerTrace,
    edgeTrace,
    cornerData,
    edgeData,
  };
}
