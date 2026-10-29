import { describe, expect, it } from "vitest";
import {
  getBufferPieceLetters,
  getPossiblePairLetters,
  isPairPossible,
  isPairPossibleForEither,
  isTargetPossible,
} from "./possible-pairs";

describe("possible pairs", () => {
  it("excludes every sticker on the buffer piece", () => {
    expect(getBufferPieceLetters("edge", "C")).toEqual(["C", "I"]);
    expect(getBufferPieceLetters("corner", "C")).toEqual(["C", "J", "M"]);
    expect(getBufferPieceLetters("edge", "A")).toEqual(["A", "Q"]);
    expect(getBufferPieceLetters("corner", "A")).toEqual(["A", "R", "E"]);
  });

  it("builds possible letter sets from the buffer piece", () => {
    const edgeLetters = getPossiblePairLetters("edge", "C");
    const cornerLetters = getPossiblePairLetters("corner", "C");

    expect(edgeLetters).toHaveLength(22);
    expect(edgeLetters).not.toContain("C");
    expect(edgeLetters).not.toContain("I");
    expect(cornerLetters).toHaveLength(21);
    expect(cornerLetters).not.toContain("C");
    expect(cornerLetters).not.toContain("J");
    expect(cornerLetters).not.toContain("M");
  });

  it("rejects pairs containing unavailable or repeated letters", () => {
    expect(isPairPossible("CI", "edge", "C")).toBe(false);
    expect(isPairPossible("CI", "corner", "C")).toBe(false);
    expect(isPairPossible("CJ", "corner", "C")).toBe(false);
    expect(isPairPossible("JM", "corner", "C")).toBe(false);
    expect(isPairPossible("JM", "edge", "C")).toBe(true);
    expect(isPairPossible("AB", "edge", "C")).toBe(true);
    expect(isPairPossible("AA", "edge", "C")).toBe(false);
    expect(isPairPossible("A1", "edge", "C")).toBe(false);
  });

  it("combines edge and corner possibilities for memo pairs", () => {
    expect(isPairPossibleForEither("JM", "C", "C")).toBe(true);
    expect(isPairPossibleForEither("JI", "C", "C")).toBe(false);
    expect(isPairPossibleForEither("CI", "C", "C")).toBe(false);
    expect(isPairPossibleForEither("AX", "C", "C")).toBe(true);
  });

  it("validates single-letter and pair targets for algorithms", () => {
    expect(isTargetPossible("A", "corner", "C")).toBe(true);
    expect(isTargetPossible("C", "corner", "C")).toBe(false);
    expect(isTargetPossible("AB", "corner", "C")).toBe(true);
    expect(isTargetPossible("JM", "corner", "C")).toBe(false);
    expect(isTargetPossible("JM", "edge", "C")).toBe(true);
    expect(isTargetPossible("AA", "edge", "C")).toBe(false);
    expect(isTargetPossible("ABC", "edge", "C")).toBe(false);
  });
});
