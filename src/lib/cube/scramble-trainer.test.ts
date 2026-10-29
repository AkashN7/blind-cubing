import { describe, expect, it } from "vitest";
import type { OrbitData } from "./letter-state";
import {
  buildExpectedLettersFromScramble,
  detectCornerTwists,
  detectEdgeFlips,
  formatCornerTwists,
  formatMemoSequence,
} from "./scramble-trainer";

const PURE_CORNER_TWIST =
  "R' U (R2' U' R2 U') R' U (R U R' U') (R2 U' R2 U)";
const PURE_EDGE_FLIP = "M' U M' U M' U2 M U M U M U2";

describe("buildExpectedLettersFromScramble", () => {
  it("returns no targets for the solved state", async () => {
    const target = await buildExpectedLettersFromScramble("", "3style");

    expect(target.edges).toEqual([]);
    expect(target.corners).toEqual([]);
    expect(target.edgeFlips).toEqual([]);
    expect(target.cornerTwists).toEqual([]);
    expect(target.parity).toBe(false);
    expect(target.cornerTrace.summary).toEqual([]);
    expect(target.edgeTrace.summary).toEqual([]);
  });

  it("builds R U corner and edge targets without the buffer twist", async () => {
    const target = await buildExpectedLettersFromScramble("R U", "3style");

    expect(target.buffers).toEqual({ corner: "C", edge: "C" });
    expect(target.parityEdgeSwap).toBe("B");
    expect(target.corners).toEqual(["B", "A", "D", "K", "W", "Q"]);
    expect(target.edges).toEqual(["J", "V", "T", "B", "A", "D"]);
    expect(target.cornerTwists).toEqual([]);
    expect(target.edgeFlips).toEqual([]);
    expect(target.parity).toBe(false);
  });

  it("applies the parity edge swap for U", async () => {
    const target = await buildExpectedLettersFromScramble("U", "3style");

    expect(target.corners).toEqual(["B", "A", "D"]);
    expect(target.edges).toEqual(["B", "A", "D", "B"]);
    expect(target.parity).toBe(true);
  });

  it("applies the parity edge swap for R", async () => {
    const target = await buildExpectedLettersFromScramble("R", "3style");

    expect(target.corners).toEqual(["K", "W", "Q"]);
    expect(target.edges).toEqual(["B", "J", "V", "T"]);
    expect(target.parity).toBe(true);
  });

  it("normalizes appended whole-cube rotations", async () => {
    const plain = await buildExpectedLettersFromScramble("R U", "3style");
    const rotated = await buildExpectedLettersFromScramble(
      "R U x' y",
      "3style",
    );

    expect(rotated.corners).toEqual(plain.corners);
    expect(rotated.edges).toEqual(plain.edges);
    expect(rotated.edgeFlips).toEqual(plain.edgeFlips);
    expect(rotated.cornerTwists).toEqual(plain.cornerTwists);
    expect(rotated.parity).toBe(plain.parity);
  });

  it("lists non-buffer corner twists", async () => {
    const target = await buildExpectedLettersFromScramble(
      PURE_CORNER_TWIST,
      "3style",
    );

    expect(target.corners).toEqual([]);
    expect(target.cornerTwists).toEqual([
      { letter: "B", direction: "cw" },
      { letter: "V", direction: "ccw" },
    ]);
    expect(target.parity).toBe(false);
  });

  it("omits a buffer twist in place", () => {
    const data: OrbitData = {
      pieces: Array.from({ length: 8 }, (_, index) => index),
      orientation: [1, 0, 0, 0, 0, 0, 0, 0],
    };

    expect(detectCornerTwists(data, "C")).toEqual([]);
  });

  it("omits a buffer flip in place", () => {
    const data: OrbitData = {
      pieces: Array.from({ length: 12 }, (_, index) => index),
      orientation: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    };

    expect(detectEdgeFlips(data, "C")).toEqual([]);
  });

  it("lists non-buffer edge flips", async () => {
    const target = await buildExpectedLettersFromScramble(
      PURE_EDGE_FLIP,
      "3style",
    );

    expect(target.edges).toEqual([]);
    expect(target.edgeFlips).toEqual(["A"]);
    expect(target.parity).toBe(false);
  });

  it("honors explicit buffers and parity swap", async () => {
    const target = await buildExpectedLettersFromScramble("U", "3style", {
      corner: "A",
      edge: "U",
      parityEdgeSwap: "D",
    });

    expect(target.buffers).toEqual({ corner: "A", edge: "U" });
    expect(target.parityEdgeSwap).toBe("D");
  });
});

describe("memo formatting", () => {
  it("pairs memo letters and preserves a trailing single", () => {
    expect(formatMemoSequence(["J", "V", "T"])).toBe("JV T");
    expect(formatMemoSequence([])).toBe("");
  });

  it("formats corner twists with directions", () => {
    expect(
      formatCornerTwists([
        { letter: "C", direction: "cw" },
        { letter: "V", direction: "ccw" },
      ]),
    ).toBe("C cw, V ccw");
  });
});
