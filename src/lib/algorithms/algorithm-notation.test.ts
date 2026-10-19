import { describe, expect, it } from "vitest";
import { tokenizeAlgorithmNotation } from "./algorithm-notation";

describe("tokenizeAlgorithmNotation", () => {
  it("keeps brackets and separators attached to their moves", () => {
    expect(tokenizeAlgorithmNotation("[R' B' R : [R D R' , U']]")).toEqual([
      "[R'",
      "B'",
      "R :",
      "[R",
      "D",
      "R' ,",
      "U']]",
    ]);
  });

  it("collapses whitespace without dropping notation", () => {
    expect(tokenizeAlgorithmNotation("  R   U R'  U' ")).toEqual(["R", "U", "R'", "U'"]);
  });

  it("preserves wide and slice move casing", () => {
    expect(tokenizeAlgorithmNotation("r D' U")).toEqual(["r", "D'", "U"]);
  });
});
