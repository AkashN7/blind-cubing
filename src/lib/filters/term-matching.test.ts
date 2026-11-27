import { describe, expect, it } from "vitest";
import {
  includesAnyTerm,
  matchesAnyCharacterAt,
  splitFilterTerms,
} from "./term-matching";

describe("filter term matching", () => {
  it("splits comma-separated values, trims, lowercases, and drops empties", () => {
    expect(splitFilterTerms(" A, , b ,A ")).toEqual(["a", "b"]);
    expect(splitFilterTerms(" , ")).toEqual([]);
    expect(splitFilterTerms(undefined)).toEqual([]);
  });

  it("matches any substring case-insensitively", () => {
    expect(includesAnyTerm("Apple", ["app", "banana"])).toBe(true);
    expect(includesAnyTerm("Apple", ["banana"])).toBe(false);
    expect(includesAnyTerm(undefined, [])).toBe(true);
  });

  it("matches whole single-character terms only", () => {
    expect(matchesAnyCharacterAt("AB", 0, ["a", "x"])).toBe(true);
    expect(matchesAnyCharacterAt("AB", 1, ["a"])).toBe(false);
    expect(matchesAnyCharacterAt("AB", 0, ["ab"])).toBe(false);
    expect(matchesAnyCharacterAt("AB", 0, [])).toBe(true);
  });
});
