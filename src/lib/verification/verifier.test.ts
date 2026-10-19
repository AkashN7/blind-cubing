import { describe, expect, it } from "vitest";
import { buildExpectedLettersFromScramble } from "@/lib/cube/scramble-trainer";
import { verifyMemoTarget } from "./verifier";

describe("verifyMemoTarget", () => {
  it("accepts a correct OP memo", async () => {
    const target = await buildExpectedLettersFromScramble("R U", "op");
    const result = verifyMemoTarget(target.summary, "op", target);

    expect(result.valid).toBe(true);
    expect(result.expected).toEqual(target.letters);
    expect(result.missing).toEqual([]);
    expect(result.extras).toEqual([]);
    expect(result.cycleSummary.corners.length).toBeGreaterThan(0);
    expect(result.cycleSummary.edges.length).toBeGreaterThan(0);
  });

  it("pairs flat targets for 3-style", async () => {
    const target = await buildExpectedLettersFromScramble("R U", "3style");
    const result = verifyMemoTarget(target.summary, "3style", target);

    expect(result.expected).toEqual([
      "JM", "AD", "KW", "QE", "IP", "ON", "RF",
      "VT", "BJ", "VT", "BA", "DE", "IP", "ON", "MQ",
    ]);
    expect(result.valid).toBe(true);
  });

  it("accepts a correct M2 memo with the M2 buffer targets", async () => {
    const target = await buildExpectedLettersFromScramble("R U", "m2");
    const result = verifyMemoTarget(target.summary, "m2", target);

    expect(result.valid).toBe(true);
  });

  it("flags missing and extra groups with a diagnostic summary", async () => {
    const target = await buildExpectedLettersFromScramble("R U", "op");
    const result = verifyMemoTarget("A B Z", "op", target);

    expect(result.valid).toBe(false);
    expect(result.missing.length).toBeGreaterThan(0);
    expect(result.extras).toContain("Z");
    expect(result.diagnostics.join(" ")).toContain("Missing");
  });
});
