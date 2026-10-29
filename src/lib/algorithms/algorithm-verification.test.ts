import { describe, expect, it } from "vitest";
import {
  getAlgorithmVerificationState,
  verifyStoredAlgorithm,
} from "./algorithm-verification";

const validAlgorithm = "[R' B' R : [R D R' , U']]";

describe("getAlgorithmVerificationState", () => {
  it("marks OP and M2 algorithms as unsupported", () => {
    expect(
      getAlgorithmVerificationState({
        method: "op",
        algorithm: "R U R' U'",
        verificationStatus: "valid",
        verifiedAlgorithm: "R U R' U'",
      }),
    ).toBe("unsupported");
  });

  it("defaults missing verification data to unverified", () => {
    expect(
      getAlgorithmVerificationState({
        method: "3style",
        algorithm: validAlgorithm,
      }),
    ).toBe("unverified");
  });

  it("only trusts a result for the exact verified algorithm", () => {
    expect(
      getAlgorithmVerificationState({
        method: "3style",
        algorithm: validAlgorithm,
        verificationStatus: "valid",
        verifiedAlgorithm: validAlgorithm,
      }),
    ).toBe("valid");
    expect(
      getAlgorithmVerificationState({
        method: "3style",
        algorithm: `${validAlgorithm} U`,
        verificationStatus: "valid",
        verifiedAlgorithm: validAlgorithm,
      }),
    ).toBe("unverified");
  });
});

describe("verifyStoredAlgorithm", () => {
  it("returns a valid patch for a clean 3-cycle", async () => {
    const { result, patch } = await verifyStoredAlgorithm({
      method: "3style",
      pieceType: "corner",
      buffer: "C",
      target: "AB",
      algorithm: validAlgorithm,
    });

    expect(result.valid).toBe(true);
    expect(patch.verificationStatus).toBe("valid");
    expect(patch.verificationMessage).toMatch(/^Valid 3-cycle in \d+ moves\.$/);
    expect(patch.verifiedAlgorithm).toBe(validAlgorithm);
  });

  it("returns an invalid patch with a reason for a non-cycle", async () => {
    const { result, patch } = await verifyStoredAlgorithm({
      method: "3style",
      pieceType: "corner",
      buffer: "C",
      target: "AB",
      algorithm: "R U R' U'",
    });

    expect(result.valid).toBe(false);
    expect(patch.verificationStatus).toBe("invalid");
    expect(patch.verificationMessage.length).toBeGreaterThan(0);
  });

  it("rejects an invalid buffer before verification", async () => {
    const { result, patch } = await verifyStoredAlgorithm({
      method: "3style",
      pieceType: "corner",
      buffer: "Z",
      target: "AB",
      algorithm: validAlgorithm,
    });

    expect(result.valid).toBe(false);
    expect(patch.verificationMessage).toContain("Buffer \"Z\"");
  });
});
