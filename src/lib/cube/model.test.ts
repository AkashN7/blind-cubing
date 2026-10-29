import { describe, expect, it } from "vitest";
import {
  get3x3x3Puzzle,
  normalize3x3x3Orientation,
  patternForAlg,
  solvedPattern,
} from "./model";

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

  it("normalizes whole-cube rotations back to white-top/green-front", async () => {
    const solved = await solvedPattern();
    const rotated = await patternForAlg("x y' z");
    const normalized = await normalize3x3x3Orientation(rotated);

    expect(normalized.patternData.CENTERS).toEqual(
      solved.patternData.CENTERS,
    );
    expect(normalized.isIdentical(solved)).toBe(true);
  });

  it("undoes an appended whole-cube rotation", async () => {
    const afterRU = await patternForAlg("R U");
    const withRotation = await patternForAlg("R U x' y");
    const normalized = await normalize3x3x3Orientation(withRotation);

    expect(normalized.isIdentical(afterRU)).toBe(true);
  });

  it("normalizes wide-move orientation scrambles", async () => {
    const solved = await solvedPattern();
    const wideScramble = await patternForAlg("R U Rw Fw' Dw2");
    const normalized = await normalize3x3x3Orientation(wideScramble);

    expect(normalized.patternData.CENTERS).toEqual(
      solved.patternData.CENTERS,
    );
  });
});
