import type { KPattern } from "cubing/kpuzzle";
import { FACE_LAYOUT } from "./face-layout";
import { occupantAt, type OrbitData } from "./letter-state";
import { patternForAlg } from "./model";
import {
  getSticker,
  type CubeFace,
  type PieceType,
  type SpeffzLetter,
} from "./speffz";

export const CUBE_NET_FACES = ["U", "L", "F", "R", "B", "D"] as const;

const CENTER_FACE_BY_PIECE: readonly CubeFace[] = [
  "U",
  "L",
  "F",
  "R",
  "B",
  "D",
];

export interface CubeNetFacelet {
  face: CubeFace;
  color: CubeFace;
  pieceType: PieceType | null;
  letter: SpeffzLetter | null;
}

export type CubeNetState = Record<CubeFace, CubeNetFacelet[]>;

function resolvedFacelet(
  face: CubeFace,
  pieceType: PieceType,
  data: OrbitData,
  letter: SpeffzLetter,
): CubeNetFacelet {
  const occupant = occupantAt(pieceType, data, letter);
  return {
    face,
    color: getSticker(pieceType, occupant).face,
    pieceType,
    letter: occupant,
  };
}

export function faceletsFromPattern(pattern: KPattern): CubeNetState {
  const cornerData = pattern.patternData.CORNERS as OrbitData;
  const edgeData = pattern.patternData.EDGES as OrbitData;
  const centerData = pattern.patternData.CENTERS as OrbitData;

  return CUBE_NET_FACES.reduce<CubeNetState>(
    (net, face) => {
      const layout = FACE_LAYOUT[face];
      const corner = (letter: SpeffzLetter) =>
        resolvedFacelet(face, "corner", cornerData, letter);
      const edge = (letter: SpeffzLetter) =>
        resolvedFacelet(face, "edge", edgeData, letter);
      const centerFace =
        CENTER_FACE_BY_PIECE[
          centerData.pieces[CUBE_NET_FACES.indexOf(face)]
        ] ?? face;

      net[face] = [
        corner(layout.corners[0]),
        edge(layout.edges[0]),
        corner(layout.corners[1]),
        edge(layout.edges[3]),
        {
          face,
          color: centerFace,
          pieceType: null,
          letter: null,
        },
        edge(layout.edges[1]),
        corner(layout.corners[2]),
        edge(layout.edges[2]),
        corner(layout.corners[3]),
      ];

      return net;
    },
    {} as CubeNetState,
  );
}

export async function cubeNetForScramble(
  scramble: string,
): Promise<CubeNetState> {
  return faceletsFromPattern(await patternForAlg(scramble));
}
