import { describe, expect, it } from "vitest";
import { buildBlddbUrl, buildColpiUrl } from "./community-links";

describe("buildColpiUrl", () => {
  it("links a letter pair to CoLPI", () => {
    expect(buildColpiUrl("MN")).toBe(
      "https://bestsiteever.net/colpi/?lp=MN",
    );
  });

  it("normalizes case and surrounding whitespace", () => {
    expect(buildColpiUrl(" mn ")).toBe(
      "https://bestsiteever.net/colpi/?lp=MN",
    );
  });

  it("rejects malformed letter pairs", () => {
    expect(buildColpiUrl("")).toBeNull();
    expect(buildColpiUrl("M")).toBeNull();
    expect(buildColpiUrl("MNX")).toBeNull();
    expect(buildColpiUrl("M1")).toBeNull();
  });
});

describe("buildBlddbUrl", () => {
  it("builds a corner URL from the buffer and target pair", () => {
    expect(buildBlddbUrl("corner", "C", "AB")).toBe(
      "https://v2.blddb.net/corner?position=UFR-UBL-UBR&mode=manmade",
    );
  });

  it("builds an edge URL from the buffer and target pair", () => {
    expect(buildBlddbUrl("edge", "C", "NQ")).toBe(
      "https://v2.blddb.net/edge?position=UF-RB-BU&mode=manmade",
    );
  });

  it("uses the buffer sticker name rather than the cubie name", () => {
    expect(buildBlddbUrl("corner", "E", "AB")).toBe(
      "https://v2.blddb.net/corner?position=LUB-UBL-UBR&mode=manmade",
    );
    expect(buildBlddbUrl("edge", "E", "NQ")).toBe(
      "https://v2.blddb.net/edge?position=LU-RB-BU&mode=manmade",
    );
  });

  it("rejects single-letter OP/M2 targets and malformed values", () => {
    expect(buildBlddbUrl("edge", "A", "B")).toBeNull();
    expect(buildBlddbUrl("edge", "1", "AB")).toBeNull();
    expect(buildBlddbUrl("edge", "A", "B1")).toBeNull();
    expect(buildBlddbUrl("corner", "", "AB")).toBeNull();
  });

  it("rejects repeated or buffer-including stickers that cannot form a 3-cycle", () => {
    expect(buildBlddbUrl("edge", "A", "AA")).toBeNull();
    expect(buildBlddbUrl("edge", "A", "AB")).toBeNull();
    expect(buildBlddbUrl("corner", "C", "CA")).toBeNull();
  });
});
