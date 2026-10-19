import { describe, expect, it } from "vitest";
import type { KPattern } from "cubing/kpuzzle";
import {
  LETTER_POSITION,
  ORBIT_NAME,
  PIECE_STICKER_LETTERS,
  SLOT_NAMES,
  letterPermutation,
  occupantAt,
  type OrbitData,
} from "./letter-state";
import { patternForAlg, solvedPattern } from "./model";
import {
  SPEFFZ_LETTERS,
  getSticker,
  type PieceType,
  type SpeffzLetter,
} from "./speffz";

const PIECE_TYPES: PieceType[] = ["corner", "edge"];

function dataFor(pattern: KPattern, pieceType: PieceType): OrbitData {
  return pattern.patternData[ORBIT_NAME[pieceType]];
}

function expectedMap(
  entries: Partial<Record<SpeffzLetter, SpeffzLetter>>,
): Record<SpeffzLetter, SpeffzLetter> {
  const map = {} as Record<SpeffzLetter, SpeffzLetter>;
  for (const letter of SPEFFZ_LETTERS) {
    map[letter] = entries[letter] ?? letter;
  }
  return map;
}

const MOVE_FIXTURES: {
  alg: string;
  pieceType: PieceType;
  expected: Record<SpeffzLetter, SpeffzLetter>;
}[] = [
  {
    alg: "U",
    pieceType: "corner",
    expected: expectedMap({
      A: "D", B: "A", C: "B", D: "C", E: "I", F: "J", I: "M", J: "N", M: "Q", N: "R", Q: "E", R: "F",
    }),
  },
  {
    alg: "R",
    pieceType: "corner",
    expected: expectedMap({
      B: "J", C: "K", J: "V", K: "W", M: "P", N: "M", O: "N", P: "O", Q: "C", T: "B", V: "T", W: "Q",
    }),
  },
  {
    alg: "F",
    pieceType: "corner",
    expected: expectedMap({
      C: "F", D: "G", F: "U", G: "V", I: "L", J: "I", K: "J", L: "K", M: "D", P: "C", U: "P", V: "M",
    }),
  },
  {
    alg: "L",
    pieceType: "corner",
    expected: expectedMap({
      A: "S", D: "R", E: "H", F: "E", G: "F", H: "G", I: "A", L: "D", R: "X", S: "U", U: "I", X: "L",
    }),
  },
  {
    alg: "B",
    pieceType: "corner",
    expected: expectedMap({
      A: "N", B: "O", E: "B", H: "A", N: "W", O: "X", Q: "T", R: "Q", S: "R", T: "S", W: "H", X: "E",
    }),
  },
  {
    alg: "U",
    pieceType: "edge",
    expected: expectedMap({
      A: "D", B: "A", C: "B", D: "C", E: "I", I: "M", M: "Q", Q: "E",
    }),
  },
  {
    alg: "R",
    pieceType: "edge",
    expected: expectedMap({
      B: "J", J: "V", M: "P", N: "M", O: "N", P: "O", T: "B", V: "T",
    }),
  },
  {
    alg: "F",
    pieceType: "edge",
    expected: expectedMap({
      C: "F", F: "U", I: "L", J: "I", K: "J", L: "K", P: "C", U: "P",
    }),
  },
  {
    alg: "L",
    pieceType: "edge",
    expected: expectedMap({
      D: "R", E: "H", F: "E", G: "F", H: "G", L: "D", R: "X", X: "L",
    }),
  },
  {
    alg: "B",
    pieceType: "edge",
    expected: expectedMap({
      A: "N", H: "A", N: "W", Q: "T", R: "Q", S: "R", T: "S", W: "H",
    }),
  },
];

describe("letter state model", () => {
  it("keeps sticker letters consistent with the canonical speffz data", () => {
    for (const pieceType of PIECE_TYPES) {
      SLOT_NAMES[pieceType].forEach((name, slot) => {
        const letters = PIECE_STICKER_LETTERS[pieceType][slot];
        expect(letters, `${pieceType} ${name}`).toHaveLength(name.length);
        letters.forEach((letter, faceIndex) => {
          const sticker = getSticker(pieceType, letter);
          expect(sticker.face, `${letter} face`).toBe(name[faceIndex]);
          expect([...sticker.piece].sort().join(""), `${letter} piece`).toBe(
            [...name].sort().join(""),
          );
        });
      });
    }
  });

  it("maps every letter to its unique position", () => {
    for (const pieceType of PIECE_TYPES) {
      const seen = new Set<SpeffzLetter>();
      for (const letter of SPEFFZ_LETTERS) {
        const position = LETTER_POSITION[pieceType][letter];
        expect(
          PIECE_STICKER_LETTERS[pieceType][position.slot][position.faceIndex],
        ).toBe(letter);
        seen.add(letter);
      }
      expect(seen.size).toBe(24);
    }
  });

  it("returns the identity permutation for the solved pattern", async () => {
    const solved = await solvedPattern();
    for (const pieceType of PIECE_TYPES) {
      const permutation = letterPermutation(pieceType, dataFor(solved, pieceType));
      for (const letter of SPEFFZ_LETTERS) {
        expect(permutation[letter], `${pieceType} ${letter}`).toBe(letter);
      }
    }
  });

  it("transfers hand-verified anchor stickers", async () => {
    const afterU = await patternForAlg("U");
    const afterR = await patternForAlg("R");
    const afterF = await patternForAlg("F");

    expect(occupantAt("corner", dataFor(afterU, "corner"), "B")).toBe("A");
    expect(occupantAt("corner", dataFor(afterR, "corner"), "T")).toBe("B");
    expect(occupantAt("corner", dataFor(afterF, "corner"), "M")).toBe("D");
  });

  it("matches hand-verified single-move permutations", async () => {
    for (const { alg, pieceType, expected } of MOVE_FIXTURES) {
      const pattern = await patternForAlg(alg);
      expect(
        letterPermutation(pieceType, dataFor(pattern, pieceType)),
        `${alg} ${pieceType}`,
      ).toEqual(expected);
    }
  });

  it("returns every letter after six repetitions of the sexy move", async () => {
    const pattern = await patternForAlg("(R U R' U')6");
    for (const pieceType of PIECE_TYPES) {
      const permutation = letterPermutation(pieceType, dataFor(pattern, pieceType));
      for (const letter of SPEFFZ_LETTERS) {
        expect(permutation[letter], `${pieceType} ${letter}`).toBe(letter);
      }
    }
  });

  it("composes pull-back permutations across sequential moves", async () => {
    const afterR = await patternForAlg("R");
    const afterU = await patternForAlg("U");
    const afterRU = await patternForAlg("R U");

    for (const pieceType of PIECE_TYPES) {
      const permutationR = letterPermutation(pieceType, dataFor(afterR, pieceType));
      const permutationU = letterPermutation(pieceType, dataFor(afterU, pieceType));
      const permutationRU = letterPermutation(pieceType, dataFor(afterRU, pieceType));
      for (const letter of SPEFFZ_LETTERS) {
        expect(permutationRU[letter], `${pieceType} ${letter}`).toBe(
          permutationR[permutationU[letter]],
        );
      }
    }
  });
});
