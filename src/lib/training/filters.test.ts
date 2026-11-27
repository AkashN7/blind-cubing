import { describe, expect, it } from "vitest";
import type {
  Algorithm,
  MemoPair,
  MemoTrainingProgress,
} from "@/db/database";
import { filterAlgorithms, filterMemoPairs } from "./filters";

function progress(
  overrides: Partial<MemoTrainingProgress> = {},
): MemoTrainingProgress {
  return {
    status: "new",
    interval: 0,
    easeFactor: 2.5,
    repetitions: 0,
    correctCount: 0,
    incorrectCount: 0,
    ...overrides,
  };
}

function memoPair(
  id: string,
  word: string,
  notes: string,
  overrides: Partial<MemoPair> = {},
): MemoPair {
  return {
    id,
    word,
    notes,
    progress: {
      "pair-to-word": progress(),
      "word-to-pair": progress(),
    },
    ...overrides,
  };
}

const memoPairs: MemoPair[] = [
  memoPair("AB", "Apple", "fruit"),
  memoPair("AC", "Acorn", "tree"),
  memoPair("BA", "Banana", "fruit"),
];

const algorithms: Algorithm[] = [
  {
    id: "op-a-ab", method: "op", pieceType: "corner", buffer: "A", target: "AB",
    algorithm: "R U R' U'", status: "new",
  },
  {
    id: "op-b-ba", method: "op", pieceType: "corner", buffer: "B", target: "BA",
    algorithm: "F R U", status: "new",
  },
  {
    id: "3style-valid", method: "3style", pieceType: "corner", buffer: "C", target: "CD",
    algorithm: "R U R' U'", status: "new", verificationStatus: "valid",
    verifiedAlgorithm: "R U R' U'",
  },
  {
    id: "3style-invalid", method: "3style", pieceType: "corner", buffer: "C", target: "CD",
    algorithm: "F R U", status: "new", verificationStatus: "invalid",
    verifiedAlgorithm: "F R U",
  },
  {
    id: "3style-unverified", method: "3style", pieceType: "corner", buffer: "C", target: "CD",
    algorithm: "R U R' U'", status: "new",
  },
  {
    id: "3style-stale", method: "3style", pieceType: "corner", buffer: "C", target: "CD",
    algorithm: "R U R' U'", status: "new", verificationStatus: "valid",
    verifiedAlgorithm: "F R U",
  },
];

describe("training filters", () => {
  it("filters memo pairs independently by leading letter, second letter, word, and notes", () => {
    expect(filterMemoPairs(memoPairs, { firstLetter: "a" }).map((pair) => pair.id)).toEqual(["AB", "AC"]);
    expect(filterMemoPairs(memoPairs, { secondLetter: "a" }).map((pair) => pair.id)).toEqual(["BA"]);
    expect(filterMemoPairs(memoPairs, { word: "app" }).map((pair) => pair.id)).toEqual(["AB"]);
    expect(filterMemoPairs(memoPairs, { notes: "fruit" }).map((pair) => pair.id)).toEqual(["AB", "BA"]);
  });

  it("matches any comma-separated memo filter value", () => {
    expect(filterMemoPairs(memoPairs, { firstLetter: "a, b" }).map((pair) => pair.id)).toEqual(["AB", "AC", "BA"]);
    expect(filterMemoPairs(memoPairs, { secondLetter: "b, c" }).map((pair) => pair.id)).toEqual(["AB", "AC"]);
    expect(filterMemoPairs(memoPairs, { pair: "ab, ba" }).map((pair) => pair.id)).toEqual(["AB", "BA"]);
    expect(filterMemoPairs(memoPairs, { word: "apple, banana" }).map((pair) => pair.id)).toEqual(["AB", "BA"]);
    expect(filterMemoPairs(memoPairs, { notes: "fruit, tree" }).map((pair) => pair.id)).toEqual(["AB", "AC", "BA"]);
  });

  it("ignores empty memo filter terms and rejects multi-character letter terms", () => {
    expect(filterMemoPairs(memoPairs, { firstLetter: " a , , b " }).map((pair) => pair.id)).toEqual(["AB", "AC", "BA"]);
    expect(filterMemoPairs(memoPairs, { firstLetter: " , " })).toEqual(memoPairs);
    expect(filterMemoPairs(memoPairs, { firstLetter: "ab" })).toEqual([]);
    expect(filterMemoPairs(memoPairs, { firstLetter: "a, ab" }).map((pair) => pair.id)).toEqual(["AB", "AC"]);
  });

  it("filters memo status by the selected training direction", () => {
    const pairs = [
      memoPair("AB", "Apple", "", {
        progress: {
          "pair-to-word": progress({ status: "mastered" }),
          "word-to-pair": progress({ status: "learning" }),
        },
      }),
    ];

    expect(
      filterMemoPairs(pairs, { status: "mastered" }, "pair-to-word").map(
        (pair) => pair.id,
      ),
    ).toEqual(["AB"]);
    expect(
      filterMemoPairs(pairs, { status: "mastered" }, "word-to-pair"),
    ).toEqual([]);
    expect(
      filterMemoPairs(pairs, { status: "learning" }, "word-to-pair").map(
        (pair) => pair.id,
      ),
    ).toEqual(["AB"]);
  });

  it("filters algorithms by exact target-position letters and subset membership", () => {
    expect(filterAlgorithms(algorithms, { targetFirstLetter: "A" }).map((item) => item.id)).toEqual(["op-a-ab"]);
    expect(filterAlgorithms(algorithms, { targetSecondLetter: "A" }).map((item) => item.id)).toEqual(["op-b-ba"]);
    expect(filterAlgorithms(algorithms, {}, new Set(["op-b-ba"])).map((item) => item.id)).toEqual(["op-b-ba"]);
  });

  it("matches any comma-separated algorithm filter value", () => {
    expect(filterAlgorithms(algorithms, { targetFirstLetter: "a, b" }).map((item) => item.id)).toEqual(["op-a-ab", "op-b-ba"]);
    expect(filterAlgorithms(algorithms, { targetSecondLetter: "b, a" }).map((item) => item.id)).toEqual(["op-a-ab", "op-b-ba"]);
    expect(filterAlgorithms(algorithms, { target: "ab, ba" }).map((item) => item.id)).toEqual(["op-a-ab", "op-b-ba"]);
    expect(filterAlgorithms(algorithms, { buffer: "a, b" }).map((item) => item.id)).toEqual(["op-a-ab", "op-b-ba"]);
  });

  it("ignores empty algorithm filter terms and rejects multi-character letter terms", () => {
    expect(filterAlgorithms(algorithms, { targetFirstLetter: " a , , b " }).map((item) => item.id)).toEqual(["op-a-ab", "op-b-ba"]);
    expect(filterAlgorithms(algorithms, { targetFirstLetter: " , " })).toEqual(algorithms);
    expect(filterAlgorithms(algorithms, { targetFirstLetter: "ab" })).toEqual([]);
  });

  it("filters algorithms by derived verification state", () => {
    expect(filterAlgorithms(algorithms, { verification: "valid" }).map((item) => item.id)).toEqual(["3style-valid"]);
    expect(filterAlgorithms(algorithms, { verification: "invalid" }).map((item) => item.id)).toEqual(["3style-invalid"]);
    expect(filterAlgorithms(algorithms, { verification: "unverified" }).map((item) => item.id)).toEqual([
      "3style-unverified",
      "3style-stale",
    ]);
    expect(filterAlgorithms(algorithms, { verification: "unsupported" }).map((item) => item.id)).toEqual([
      "op-a-ab",
      "op-b-ba",
    ]);
  });
});
