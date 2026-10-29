import { describe, expect, it } from "vitest";
import { Alg } from "cubing/alg";
import { patternForAlg } from "./model";
import { checkThreeCycle } from "./three-cycle";

const AB_CORNER = "[R' B' R : [R D R' , U']]";

async function check(
  algorithm: string | Alg,
  pieceType: "corner" | "edge",
  buffer: string,
  first: string,
  second: string,
) {
  const pattern = await patternForAlg(algorithm);
  return checkThreeCycle(
    pattern,
    pieceType,
    buffer as never,
    first as never,
    second as never,
  );
}

describe("checkThreeCycle", () => {
  it("recognizes a standard 3-cycle in catalog order", async () => {
    const result = await check(AB_CORNER, "corner", "C", "A", "B");

    expect(result.kind).toBe("standard");
    expect(result.movementChain).toEqual(["A", "B", "C"]);
    expect(result.movedPieceCount).toBe(3);
  });

  it("treats the inverted algorithm as the reversed cycle", async () => {
    const result = await check(
      new Alg(AB_CORNER).invert(),
      "corner",
      "C",
      "A",
      "B",
    );

    expect(result.kind).toBe("reversed");
    expect(result.movementChain).toEqual(["B", "A", "C"]);
  });

  it("reports a 3-cycle over the wrong pieces", async () => {
    const result = await check(
      "[R' D R U2 : [R' D' R , U]]",
      "corner",
      "C",
      "A",
      "B",
    );

    expect(result.kind).toBe("wrong-cycle");
    expect(result.movedPieceCount).toBe(3);
    expect(result.movedPieces).toEqual(["UBL", "UFL", "UFR"]);
  });

  it("reports a cycle with the wrong sticker mapping", async () => {
    const result = await check(
      "[D' R2 : [R' U' R , D']]",
      "corner",
      "C",
      "W",
      "L",
    );

    expect(result.kind).toBe("mismatched-cycle");
    expect(result.movementChain).toEqual(["U", "T", "C"]);
  });

  it("reports side effects when more than three pieces move", async () => {
    const result = await check("R U R' U'", "corner", "C", "A", "B");

    expect(result.kind).toBe("side-effects");
    expect(result.movedPieceCount).toBeGreaterThan(3);
  });

  it("reports a no-op sequence", async () => {
    const result = await check("R R'", "corner", "C", "A", "B");

    expect(result.kind).toBe("no-op");
    expect(result.movedPieceCount).toBe(0);
  });

  it("reports same-piece target letters", async () => {
    const result = await check(AB_CORNER, "corner", "C", "A", "R");

    expect(result.kind).toBe("same-piece");
  });

  it("checks edges with their own buffer and letters", async () => {
    const result = await check("[L' F' : [E , L2]]", "edge", "C", "E", "N");

    expect(result.kind).toBe("standard");
    expect(result.movementChain).toEqual(["E", "N", "C"]);
  });
});
