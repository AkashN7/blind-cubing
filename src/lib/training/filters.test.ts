import { describe, expect, it } from "vitest";
import type { Algorithm, MemoPair } from "@/db/database";
import { filterAlgorithms, filterMemoPairs } from "./filters";

const memoPairs: MemoPair[] = [
  { id: "AB", word: "Apple", notes: "fruit", status: "new", correctCount: 0, incorrectCount: 0 },
  { id: "AC", word: "Acorn", notes: "tree", status: "new", correctCount: 0, incorrectCount: 0 },
  { id: "BA", word: "Banana", notes: "fruit", status: "new", correctCount: 0, incorrectCount: 0 },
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

  it("filters algorithms by exact target-position letters and subset membership", () => {
    expect(filterAlgorithms(algorithms, { targetFirstLetter: "A" }).map((item) => item.id)).toEqual(["op-a-ab"]);
    expect(filterAlgorithms(algorithms, { targetSecondLetter: "A" }).map((item) => item.id)).toEqual(["op-b-ba"]);
    expect(filterAlgorithms(algorithms, {}, new Set(["op-b-ba"])).map((item) => item.id)).toEqual(["op-b-ba"]);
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
