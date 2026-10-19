import { describe, expect, it } from "vitest";
import { get3x3x3Puzzle, patternForAlg, solvedPattern } from "./model";

describe("3x3x3 puzzle model", () => {
  it("loads the cubing.js kpuzzle with the expected orbits", async () => {
    const puzzle = await get3x3x3Puzzle();

    expect(puzzle.definition.orbits.map((orbit) => orbit.orbitName)).toEqual([
      "EDGES",
      "CORNERS",
      "CENTERS",
    ]);
  });

  it("applies moves to the solved pattern", async () => {
    const solved = await solvedPattern();
    const afterR = solved.applyAlg("R");

    expect(afterR.isIdentical(solved)).toBe(false);
    expect(afterR.patternData.CORNERS).toEqual({
      pieces: [4, 0, 2, 3, 7, 5, 6, 1],
      orientation: [2, 1, 0, 0, 1, 0, 0, 2],
    });
  });

  it("keeps verified move identities", async () => {
    const solved = await solvedPattern();

    expect(solved.applyAlg("r").isIdentical(solved.applyAlg("R M'"))).toBe(true);
    expect(solved.applyAlg("x").isIdentical(solved.applyAlg("R M' L'"))).toBe(true);
    expect(solved.applyAlg("x R x'").isIdentical(solved.applyAlg("R"))).toBe(true);
    expect(solved.applyAlg("x y x'").isIdentical(solved.applyAlg("z"))).toBe(true);
  });

  it("returns to solved after six repetitions of the sexy move", async () => {
    const solved = await solvedPattern();
    const six = await patternForAlg("(R U R' U')6");

    expect(six.isIdentical(solved)).toBe(true);
  });
});
