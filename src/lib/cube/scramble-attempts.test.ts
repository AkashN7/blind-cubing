import { describe, expect, it } from "vitest";
import { traceLetterCycles } from "./cycle-tracer";
import { extractScrambleErrorTypes } from "./scramble-attempts";
import { buildExpectedLettersFromScramble } from "./scramble-trainer";
import { verifyMemoTarget } from "@/lib/verification/verifier";

const PURE_CORNER_TWIST =
  "R' U (R2' U' R2 U') R' U (R U R' U') (R2 U' R2 U)";
const PURE_EDGE_FLIP = "M' U M' U M' U2 M U M U M U2";

describe("extractScrambleErrorTypes", () => {
  it("returns no error types for a correct memo", async () => {
    const target = await buildExpectedLettersFromScramble("R U", "3style");
    const verification = verifyMemoTarget(
      {
        edges: target.edges.join(""),
        corners: target.corners.join(""),
        edgeFlips: "",
        cornerTwists: "",
      },
      "3style",
      target,
    );

    expect(verification.valid).toBe(true);
    expect(extractScrambleErrorTypes(verification, target)).toEqual([]);
  });

  it("classifies wrong targets", async () => {
    const target = await buildExpectedLettersFromScramble("R U", "3style");
    const verification = verifyMemoTarget(
      {
        edges: target.edges[0],
        corners: target.corners.join(""),
        edgeFlips: "",
        cornerTwists: "",
      },
      "3style",
      target,
    );

    expect(verification.sections.edges.valid).toBe(false);
    expect(extractScrambleErrorTypes(verification, target)).toEqual([
      "wrong_target",
    ]);
  });

  it("classifies missing flips", async () => {
    const target = await buildExpectedLettersFromScramble(
      PURE_EDGE_FLIP,
      "3style",
    );
    const verification = verifyMemoTarget(
      { edges: "", corners: "", edgeFlips: "", cornerTwists: "" },
      "3style",
      target,
    );

    expect(extractScrambleErrorTypes(verification, target)).toEqual([
      "missed_flip",
    ]);
  });

  it("classifies wrong twist directions", async () => {
    const target = await buildExpectedLettersFromScramble(
      PURE_CORNER_TWIST,
      "3style",
    );
    const verification = verifyMemoTarget(
      {
        edges: "",
        corners: "",
        edgeFlips: "",
        cornerTwists: "B ccw, V ccw",
      },
      "3style",
      target,
    );

    expect(extractScrambleErrorTypes(verification, target)).toEqual([
      "twist_direction",
    ]);
  });

  it("classifies parity mismatches", async () => {
    const target = await buildExpectedLettersFromScramble("U", "3style");
    const unswapped = traceLetterCycles(
      "edge",
      target.edgeData,
      target.buffers.edge,
    ).targets;
    expect(unswapped).not.toEqual(target.edges);

    const verification = verifyMemoTarget(
      {
        edges: unswapped.join(""),
        corners: target.corners.join(""),
        edgeFlips: "",
        cornerTwists: "",
      },
      "3style",
      target,
    );

    expect(verification.sections.edges.valid).toBe(false);
    expect(extractScrambleErrorTypes(verification, target)).toEqual(["parity"]);
  });

  it("classifies invalid input letters", async () => {
    const target = await buildExpectedLettersFromScramble("R U", "3style");
    const verification = verifyMemoTarget(
      {
        edges: "Z",
        corners: "",
        edgeFlips: "",
        cornerTwists: "",
      },
      "3style",
      target,
    );

    expect(extractScrambleErrorTypes(verification, target)).toContain(
      "invalid_input",
    );
  });
});
