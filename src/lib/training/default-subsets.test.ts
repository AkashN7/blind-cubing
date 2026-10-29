import { describe, expect, it } from "vitest";
import type { Algorithm } from "@/db/database";
import { allLetterPairs } from "@/lib/cube/speffz";
import {
  DEFAULT_SUBSET_IDS,
  buildDefaultAlgorithmSubsets,
  buildDefaultMemoSubsets,
  isBuiltInSubsetId,
  type DefaultSubsetSettings,
} from "./default-subsets";

const settings: DefaultSubsetSettings = {
  primaryMethod: "3style",
  cornerBuffer: "C",
  edgeBuffer: "C",
};

function buildAlgorithm(overrides: Partial<Algorithm>): Algorithm {
  return {
    id: "algorithm",
    method: "3style",
    pieceType: "edge",
    buffer: "C",
    target: "AB",
    algorithm: "R U R' U'",
    status: "new",
    ...overrides,
  };
}

describe("default subsets", () => {
  it("builds memo subsets from buffer-piece possibilities", () => {
    const pairs = ["AB", "JM", "JI", "CI", "AA", "AX"].map((id) => ({ id }));
    const [all, edges, corners] = buildDefaultMemoSubsets(settings, pairs);

    expect(all).toMatchObject({
      id: DEFAULT_SUBSET_IDS.memo.all,
      name: "3-Style · all possible",
      builtIn: true,
    });
    expect(all.items).toEqual(["AB", "JM", "AX"]);
    expect(edges.items).toEqual(["AB", "JM", "AX"]);
    expect(corners.items).toEqual(["AB", "AX"]);
    expect(edges.name).toBe("3-Style · edges (buffer C)");
    expect(corners.name).toBe("3-Style · corners (buffer C)");
  });

  it("matches expected memo counts for the seeded pair ranges", () => {
    const pairs = allLetterPairs()
      .filter((id) => id[0] !== id[1])
      .map((id) => ({ id }));
    const [all, edges, corners] = buildDefaultMemoSubsets(settings, pairs);

    // Updated counts after fixing isPairPossible to exclude same-piece pairs
    // Edge buffer C (UF), Corner buffer C (UFR)
    expect(all.items).toHaveLength(494);
    expect(edges.items).toHaveLength(440);
    expect(corners.items).toHaveLength(378);
  });

  it("filters algorithm subsets by method, buffer, piece type, and target", () => {
    const algorithms = [
      buildAlgorithm({ id: "edge-jm", pieceType: "edge", target: "JM" }),
      buildAlgorithm({ id: "corner-ab", pieceType: "corner", target: "AB" }),
      buildAlgorithm({ id: "corner-jm", pieceType: "corner", target: "JM" }),
      buildAlgorithm({ id: "edge-ci", pieceType: "edge", target: "CI" }),
      buildAlgorithm({
        id: "edge-a-buffer",
        pieceType: "edge",
        buffer: "A",
        target: "AB",
      }),
      buildAlgorithm({
        id: "op-corner",
        method: "op",
        pieceType: "corner",
        buffer: "A",
        target: "A",
      }),
      buildAlgorithm({
        id: "malformed",
        pieceType: "corner",
        target: "A",
      }),
    ];

    const [all, edges, corners] = buildDefaultAlgorithmSubsets(
      settings,
      algorithms,
    );

    expect(all.items).toEqual(["edge-jm", "corner-ab"]);
    expect(edges.items).toEqual(["edge-jm"]);
    expect(corners.items).toEqual(["corner-ab"]);
    expect(all.name).toBe("3-Style · all possible");
  });

  it("updates names and contents when settings change", () => {
    const algorithms = [
      buildAlgorithm({
        id: "op-corner-cd",
        method: "op",
        pieceType: "corner",
        buffer: "A",
        target: "CD",
      }),
      buildAlgorithm({
        id: "op-corner-ab",
        method: "op",
        pieceType: "corner",
        buffer: "A",
        target: "AB",
      }),
      buildAlgorithm({
        id: "m2-edge-c",
        method: "m2",
        pieceType: "edge",
        buffer: "U",
        target: "C",
      }),
      buildAlgorithm({
        id: "m2-edge-u",
        method: "m2",
        pieceType: "edge",
        buffer: "U",
        target: "U",
      }),
    ];

    const [opAll, opEdges, opCorners] = buildDefaultAlgorithmSubsets(
      { primaryMethod: "op", cornerBuffer: "A", edgeBuffer: "A" },
      algorithms,
    );
    expect(opAll.name).toBe("Old Pochmann · all possible");
    expect(opAll.items).toEqual(["op-corner-cd"]);
    expect(opEdges.items).toEqual([]);
    expect(opCorners.items).toEqual(["op-corner-cd"]);

    const [m2All, m2Edges] = buildDefaultAlgorithmSubsets(
      { primaryMethod: "m2", cornerBuffer: "A", edgeBuffer: "U" },
      algorithms,
    );
    expect(m2All.name).toBe("M2 · all possible");
    expect(m2All.items).toEqual(["m2-edge-c"]);
    expect(m2Edges.name).toBe("M2 · edges (buffer U)");
    expect(m2Edges.items).toEqual(["m2-edge-c"]);
  });

  it("recognizes built-in subset ids", () => {
    expect(isBuiltInSubsetId(DEFAULT_SUBSET_IDS.memo.all)).toBe(true);
    expect(isBuiltInSubsetId(DEFAULT_SUBSET_IDS.algorithm.corners)).toBe(true);
    expect(isBuiltInSubsetId("memo-favorites")).toBe(false);
    expect(isBuiltInSubsetId(null)).toBe(false);
  });
});
