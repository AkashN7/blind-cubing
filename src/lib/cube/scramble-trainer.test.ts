import { describe, expect, it } from "vitest";
import { buildExpectedLettersFromScramble } from "./scramble-trainer";

describe("buildExpectedLettersFromScramble", () => {
  it("returns no targets for the solved state", async () => {
    const target = await buildExpectedLettersFromScramble("", "3style");

    expect(target.letters).toEqual([]);
    expect(target.summary).toBe("");
    expect(target.corners.summary).toEqual([]);
    expect(target.edges.summary).toEqual([]);
  });

  it("derives 3-style targets from the real permutation", async () => {
    const target = await buildExpectedLettersFromScramble("R U", "3style");

    expect(target.corners.buffer).toBe("C");
    expect(target.corners.targets).toEqual([
      "J", "M",
      "A", "D", "K", "W", "Q", "E", "I", "P", "O", "N", "R", "F", "V", "T", "B",
    ]);
    expect(target.edges.buffer).toBe("C");
    expect(target.edges.targets).toEqual([
      "J", "V", "T", "B", "A", "D",
      "E", "I", "P", "O", "N", "M", "Q",
    ]);
    expect(target.letters).toEqual([
      "J", "M",
      "A", "D", "K", "W", "Q", "E", "I", "P", "O", "N", "R", "F", "V", "T", "B",
      "J", "V", "T", "B", "A", "D",
      "E", "I", "P", "O", "N", "M", "Q",
    ]);
    expect(target.corners.summary).toEqual([
      "C→J | J→M | M→C",
      "A→D | D→K | K→W | W→Q | Q→E | E→I | I→P | P→O | O→N | N→R | R→F | F→V | V→T | T→B | B→A",
    ]);
  });

  it("traces cycle breaks from the OP buffers", async () => {
    const target = await buildExpectedLettersFromScramble("R U", "op");

    expect(target.corners.buffer).toBe("A");
    expect(target.corners.targets).toEqual([
      "D", "K", "W", "Q", "E", "I", "P", "O", "N", "R", "F", "V", "T", "B",
      "C", "J", "M",
    ]);
    expect(target.edges.buffer).toBe("A");
    expect(target.edges.targets).toEqual([
      "D", "C", "J", "V", "T", "B",
      "E", "I", "P", "O", "N", "M", "Q",
    ]);
  });

  it("uses the M2 edge buffer and keeps the OP corner buffer", async () => {
    const target = await buildExpectedLettersFromScramble("R U", "m2");

    expect(target.corners.buffer).toBe("A");
    expect(target.edges.buffer).toBe("U");
    expect(target.edges.targets).toEqual([
      "A", "D", "C", "J", "V", "T", "B",
      "E", "I", "P", "O", "N", "M", "Q",
    ]);
  });
});
