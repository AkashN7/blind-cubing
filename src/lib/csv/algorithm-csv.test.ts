import { describe, expect, it } from "vitest";
import { exportAlgorithmCsv, parseAlgorithmCsvText } from "./algorithm-csv";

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
