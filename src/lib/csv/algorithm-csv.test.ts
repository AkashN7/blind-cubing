import { describe, expect, it } from "vitest";
import type { Algorithm } from "@/db/database";
import {
  exportAlgorithmCsv,
  mergeAlgorithmCsvRows,
  parseAlgorithmCsvText,
} from "./algorithm-csv";

describe("algorithm CSV helpers", () => {
  it("parses algorithm rows from a CSV string", () => {
    const csv = [
      "target,method,pieceType,buffer,algorithm,notes",
      "AB,3style,corner,A,R U R' U',practice",
      "CD,m2,edge,U,R2 U2 R2,review",
    ].join("\n");

    const rows = parseAlgorithmCsvText(csv);

    expect(rows).toEqual([
      {
        target: "AB",
        method: "3style",
        pieceType: "corner",
        buffer: "A",
        algorithm: "R U R' U'",
        notes: "practice",
      },
      {
        target: "CD",
        method: "m2",
        pieceType: "edge",
        buffer: "U",
        algorithm: "R2 U2 R2",
        notes: "review",
      },
    ]);
  });

  it("preserves verification and review state when the algorithm is unchanged", () => {
    const existing: Algorithm = {
      id: "3style:corner:C:AB",
      method: "3style",
      pieceType: "corner",
      buffer: "C",
      target: "AB",
      algorithm: "R U R' U'",
      notes: "old notes",
      status: "reviewing",
      lastReviewed: 10,
      nextReviewAt: 20,
      interval: 3,
      easeFactor: 2.1,
      repetitions: 4,
      bestTimeMs: 1000,
      lastTimeMs: 2000,
      verificationStatus: "valid",
      verificationMessage: "Valid 3-cycle in 4 moves.",
      verifiedAlgorithm: "R U R' U'",
    };

    const [merged] = mergeAlgorithmCsvRows(
      [
        {
          target: "AB",
          method: "3style",
          pieceType: "corner",
          buffer: "C",
          algorithm: "R U R' U'",
          notes: "new notes",
        },
      ],
      [existing],
    );

    expect(merged).toMatchObject({
      notes: "new notes",
      status: "reviewing",
      verificationStatus: "valid",
      verificationMessage: "Valid 3-cycle in 4 moves.",
      verifiedAlgorithm: "R U R' U'",
    });
  });

  it("resets verification and review state when the algorithm changes", () => {
    const existing: Algorithm = {
      id: "3style:corner:C:AB",
      method: "3style",
      pieceType: "corner",
      buffer: "C",
      target: "AB",
      algorithm: "R U",
      status: "reviewing",
      lastReviewed: 10,
      nextReviewAt: 20,
      interval: 3,
      easeFactor: 2.1,
      repetitions: 4,
      verificationStatus: "valid",
      verificationMessage: "Valid 3-cycle in 4 moves.",
      verifiedAlgorithm: "R U",
    };

    const [merged] = mergeAlgorithmCsvRows(
      [
        {
          target: "AB",
          method: "3style",
          pieceType: "corner",
          buffer: "C",
          algorithm: "R U2",
        },
      ],
      [existing],
    );

    expect(merged).toMatchObject({
      status: "new",
      lastReviewed: undefined,
      nextReviewAt: undefined,
    });
    expect(merged.verificationStatus).toBeUndefined();
    expect(merged.verificationMessage).toBeUndefined();
    expect(merged.verifiedAlgorithm).toBeUndefined();
  });

  it("exports algorithm rows back to CSV", () => {
    const csv = exportAlgorithmCsv([
      {
        id: "3style:corner:A:AB",
        method: "3style",
        pieceType: "corner",
        buffer: "A",
        target: "AB",
        algorithm: "R U R' U'",
        notes: "practice",
        status: "new",
        easeFactor: 2.5,
        interval: 0,
        repetitions: 0,
      },
    ]);

    expect(csv).toContain("target,method,pieceType,buffer,algorithm,notes");
    expect(csv).toContain("AB,3style,corner,A,R U R' U',practice");
  });
});
