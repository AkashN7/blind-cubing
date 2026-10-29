import { describe, expect, it } from "vitest";
import { verifyAlgorithm, verifyAlgorithmSequence } from "./algorithm-verifier";

const AB_CORNER = "[R' B' R : [R D R' , U']]";

describe("verifyAlgorithmSequence", () => {
  it("parses a recognized sequence and counts moves", () => {
    const result = verifyAlgorithmSequence("R U R' U'", "AB", "3style");

    expect(result.valid).toBe(true);
    expect(result.issues).toHaveLength(0);
    expect(result.moveCount).toBe(4);
  });

  it("counts leaf moves inside nested groups", () => {
    const result = verifyAlgorithmSequence(AB_CORNER, "AB", "3style");

    expect(result.valid).toBe(true);
    expect(result.moveCount).toBe(14);
  });

  it("accepts a conjugation without outer brackets", () => {
    const result = verifyAlgorithmSequence(
      "R' B' R : [R D R' , U']",
      "AB",
      "3style",
    );

    expect(result.valid).toBe(true);
    expect(result.issues).toHaveLength(0);
    expect(result.moveCount).toBe(14);
    expect(result.normalizedSequence).toBe(AB_CORNER);
  });

  it("accepts a commutator without outer brackets", () => {
    const result = verifyAlgorithmSequence("R D R' , U'", "AB", "3style");

    expect(result.valid).toBe(true);
    expect(result.issues).toHaveLength(0);
    expect(result.moveCount).toBe(8);
    expect(result.normalizedSequence).toBe("[R D R' , U']");
  });

  it("flags malformed bracket notation", () => {
    const result = verifyAlgorithmSequence("[R, U", "AB", "3style");

    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.type === "invalid-token")).toBe(
      true,
    );
    expect(result.issues[0]?.message).toMatch(/Brackets are unbalanced/);
  });

  it("flags targets that do not match the method", () => {
    const singleLetter = verifyAlgorithmSequence("R U R' U'", "R", "3style");
    expect(
      singleLetter.issues.some((issue) => issue.type === "invalid-target"),
    ).toBe(true);

    const outsideRange = verifyAlgorithmSequence("R U R' U'", "YZ", "3style");
    expect(
      outsideRange.issues.some((issue) => issue.type === "invalid-target"),
    ).toBe(true);

    const repeated = verifyAlgorithmSequence("R U R' U'", "AA", "3style");
    expect(
      repeated.issues.some((issue) => issue.type === "invalid-target"),
    ).toBe(true);
  });
});

describe("verifyAlgorithm", () => {
  it("accepts a correct 3-style algorithm for its target", async () => {
    const result = await verifyAlgorithm(AB_CORNER, "AB", "3style", "corner");

    expect(result.valid).toBe(true);
    expect(result.issues).toHaveLength(0);
    expect(result.deepCheck?.kind).toBe("standard");
  });

  it("validates against a non-default buffer", async () => {
    const result = await verifyAlgorithm(
      AB_CORNER,
      "CA",
      "3style",
      "corner",
      "B",
    );

    expect(result.valid).toBe(true);
    expect(result.issues).toHaveLength(0);
    expect(result.deepCheck?.kind).toBe("standard");
  });

  it("reports the buffer location when the target includes the buffer", async () => {
    const result = await verifyAlgorithm(
      AB_CORNER,
      "CA",
      "3style",
      "corner",
      "C",
    );

    expect(result.valid).toBe(false);
    expect(
      result.issues.some((issue) => issue.type === "invalid-target"),
    ).toBe(true);
    expect(result.issues.some((issue) => issue.message.includes("C (UFR)"))).toBe(
      true,
    );
  });

  it("reports a wrong cycle for a non-default buffer", async () => {
    const result = await verifyAlgorithm(
      AB_CORNER,
      "CA",
      "3style",
      "corner",
      "D",
    );

    expect(result.valid).toBe(false);
    expect(result.deepCheck?.kind).toBe("wrong-cycle");
    expect(result.issues.some((issue) => issue.type === "target-mismatch")).toBe(
      true,
    );
  });

  it("flags unknown moves that parse syntactically", async () => {
    const result = await verifyAlgorithm("X Y Z", "AB", "3style", "corner");

    expect(result.valid).toBe(false);
    expect(result.issues.some((issue) => issue.type === "invalid-token")).toBe(
      true,
    );
    expect(result.deepCheck).toBeUndefined();
  });

  it("flags an algorithm that solves the pair in reverse order", async () => {
    const result = await verifyAlgorithm(
      "[L' F' : [E , L2]]",
      "NE",
      "3style",
      "edge",
    );

    expect(result.valid).toBe(false);
    expect(result.deepCheck?.kind).toBe("reversed");
    expect(result.issues.some((issue) => issue.type === "reversed-target")).toBe(
      true,
    );
  });

  it("names the pieces involved in a wrong cycle", async () => {
    const result = await verifyAlgorithm(
      "[R' D R U2 : [R' D' R , U]]",
      "AB",
      "3style",
      "corner",
    );

    expect(result.valid).toBe(false);
    expect(result.deepCheck?.kind).toBe("wrong-cycle");
    expect(result.issues[0]?.message).toBe(
      "Sequence is a 3-cycle over different pieces (UBL, UFL, UFR); it does not solve AB.",
    );
  });

  it("flags sequences with side effects", async () => {
    const result = await verifyAlgorithm("R U R' U'", "AB", "3style", "corner");

    expect(result.valid).toBe(false);
    expect(result.deepCheck?.kind).toBe("side-effects");
    expect(
      result.issues.some((issue) => issue.type === "target-side-effects"),
    ).toBe(true);
  });

  it("flags same-piece and buffer targets", async () => {
    const samePiece = await verifyAlgorithm(
      AB_CORNER,
      "AR",
      "3style",
      "corner",
    );
    expect(samePiece.valid).toBe(false);
    expect(
      samePiece.issues.some((issue) => issue.type === "invalid-target"),
    ).toBe(true);

    const withBuffer = await verifyAlgorithm(
      AB_CORNER,
      "CA",
      "3style",
      "corner",
    );
    expect(withBuffer.valid).toBe(false);
    expect(
      withBuffer.issues.some((issue) => issue.type === "invalid-target"),
    ).toBe(true);
  });

  it("stays structural for op and m2 methods", async () => {
    const result = await verifyAlgorithm("R2 U2 R2", "AB", "m2", "edge");

    expect(result.valid).toBe(true);
    expect(result.deepCheck).toBeUndefined();
  });
});
