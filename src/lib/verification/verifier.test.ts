import { describe, expect, it } from "vitest";
import { buildExpectedLettersFromScramble } from "@/lib/cube/scramble-trainer";
import { verifyMemoTarget, type MemoSubmission } from "./verifier";

const PURE_CORNER_TWIST =
  "R' U (R2' U' R2 U') R' U (R U R' U') (R2 U' R2 U)";
const PURE_EDGE_FLIP = "M' U M' U M' U2 M U M U M U2";

function submission(overrides: Partial<MemoSubmission> = {}): MemoSubmission {
  return {
    edges: "",
    corners: "",
    edgeFlips: "",
    cornerTwists: "",
    ...overrides,
  };
}

describe("verifyMemoTarget", () => {
  it("accepts a correct R U 3-Style submission", async () => {
    const target = await buildExpectedLettersFromScramble("R U", "3style");
    const result = verifyMemoTarget(
      submission({ edges: "JV TB AD", corners: "BA DK WQ" }),
      "3style",
      target,
    );

    expect(result.valid).toBe(true);
    expect(result.supported).toBe(true);
    expect(result.diagnostics).toEqual(["All memo sections match."]);
  });

  it("accepts an alternate corner break-in", async () => {
    const target = await buildExpectedLettersFromScramble("R U", "3style");
    const result = verifyMemoTarget(
      submission({ edges: "JV TB AD", corners: "K W Q E I P" }),
      "3style",
      target,
    );

    expect(result.valid).toBe(true);
    expect(result.sections.corners.missing).toEqual([]);
    expect(result.sections.corners.extras).toEqual([]);
  });

  it("accepts the parity edge memo for U", async () => {
    const target = await buildExpectedLettersFromScramble("U", "3style");
    const result = verifyMemoTarget(
      submission({ edges: "BA DB", corners: "BA D" }),
      "3style",
      target,
    );

    expect(target.parity).toBe(true);
    expect(result.valid).toBe(true);
    expect(result.sections.edges.valid).toBe(true);
    expect(result.sections).not.toHaveProperty("parity");
  });

  it("flags missing targets", async () => {
    const target = await buildExpectedLettersFromScramble("R U", "3style");
    const result = verifyMemoTarget(
      submission({ edges: "JV", corners: "BA DK WQ" }),
      "3style",
      target,
    );

    expect(result.valid).toBe(false);
    expect(result.sections.edges.valid).toBe(false);
    expect(result.sections.corners.valid).toBe(true);
    expect(result.sections.edges.missing.length).toBeGreaterThan(0);
  });

  it("flags extra targets", async () => {
    const target = await buildExpectedLettersFromScramble("R U", "3style");
    const result = verifyMemoTarget(
      submission({ edges: "JV TB AD Z", corners: "BA DK WQ" }),
      "3style",
      target,
    );

    expect(result.valid).toBe(false);
    expect(result.sections.edges.message).toContain("Invalid letters");
  });

  it("accepts either sticker when checking edge flips", async () => {
    const target = await buildExpectedLettersFromScramble(
      PURE_EDGE_FLIP,
      "3style",
    );
    const result = verifyMemoTarget(
      submission({ edgeFlips: "Q" }),
      "3style",
      target,
    );

    expect(target.edgeFlips).toEqual(["A"]);
    expect(result.valid).toBe(true);
  });

  it("accepts either sticker when checking corner twists", async () => {
    const target = await buildExpectedLettersFromScramble(
      PURE_CORNER_TWIST,
      "3style",
    );
    const result = verifyMemoTarget(
      submission({ cornerTwists: "N cw, P ccw" }),
      "3style",
      target,
    );

    expect(target.cornerTwists).toEqual([
      { letter: "B", direction: "cw" },
      { letter: "V", direction: "ccw" },
    ]);
    expect(result.valid).toBe(true);
  });

  it("rejects a wrong corner twist direction", async () => {
    const target = await buildExpectedLettersFromScramble(
      PURE_CORNER_TWIST,
      "3style",
    );
    const result = verifyMemoTarget(
      submission({ cornerTwists: "N cw, V cw" }),
      "3style",
      target,
    );

    expect(result.valid).toBe(false);
    expect(result.sections.cornerTwists.message).toContain("should be ccw");
  });

  it("rejects buffer-piece flips and twists", async () => {
    const flipTarget = await buildExpectedLettersFromScramble(
      PURE_EDGE_FLIP,
      "3style",
    );
    const flipResult = verifyMemoTarget(
      submission({ edgeFlips: "C" }),
      "3style",
      flipTarget,
    );

    expect(flipResult.valid).toBe(false);
    expect(flipResult.sections.edgeFlips.message).toContain("buffer");

    const twistTarget = await buildExpectedLettersFromScramble(
      PURE_CORNER_TWIST,
      "3style",
    );
    const twistResult = verifyMemoTarget(
      submission({ cornerTwists: "C cw" }),
      "3style",
      twistTarget,
    );

    expect(twistResult.valid).toBe(false);
    expect(twistResult.sections.cornerTwists.message).toContain("buffer");
  });

  it("does not auto-pass an empty memo", async () => {
    const target = await buildExpectedLettersFromScramble("R U", "3style");
    const result = verifyMemoTarget(submission(), "3style", target);

    expect(result.valid).toBe(false);
    expect(result.sections.edges.valid).toBe(false);
    expect(result.sections.corners.valid).toBe(false);
  });

  it("accepts an empty memo for a solved scramble", async () => {
    const target = await buildExpectedLettersFromScramble("", "3style");
    const result = verifyMemoTarget(submission(), "3style", target);

    expect(result.valid).toBe(true);
  });

  it("rejects invalid memo characters", async () => {
    const target = await buildExpectedLettersFromScramble("R U", "3style");
    const result = verifyMemoTarget(
      submission({ edges: "J Z", corners: "BA DK WQ" }),
      "3style",
      target,
    );

    expect(result.valid).toBe(false);
    expect(result.sections.edges.extras).toContain("Z");
  });

  it("does not verify OP or M2 scrambles", async () => {
    const target = await buildExpectedLettersFromScramble("R U", "op");
    const result = verifyMemoTarget(
      submission({ edges: "JV TB AD" }),
      "op",
      target,
    );

    expect(result.valid).toBe(false);
    expect(result.supported).toBe(false);
    expect(result.summary).toContain("3-Style only");
  });
});
