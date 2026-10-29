import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { Alg } from "cubing/alg";
import catalog from "./default-letter-pair-info.json";
import { buildDefaultAlgorithms } from "@/db/seed-data";
import { patternForAlg } from "@/lib/cube/model";
import {
  SPEFFZ_LETTERS,
  type PieceType,
  type SpeffzLetter,
} from "@/lib/cube/speffz";
import { checkThreeCycle, type ThreeCycleKind } from "@/lib/cube/three-cycle";

type PairInfo = {
  word?: string;
  edgesAlgorithm?: string;
  cornersAlgorithm?: string;
};
type Catalog = Record<string, Record<string, PairInfo>>;

const data = catalog as Catalog;
const BUFFER: SpeffzLetter = "C";

const PARSE_ERRORS: string[] = [];

const SEMANTIC_ANOMALIES: Record<
  string,
  "reversed" | "wrong-cycle" | "mismatched-cycle" | "side-effects"
> = {};

type Kind = "parse-error" | "empty" | ThreeCycleKind;

interface Classification {
  kind: Kind;
  movementChain: string;
  movedPieces: string;
}

async function classify(
  algorithm: string,
  pieceType: PieceType,
  first: SpeffzLetter,
  second: SpeffzLetter,
  buffer: SpeffzLetter,
): Promise<Classification> {
  let alg: Alg;
  try {
    alg = new Alg(algorithm);
  } catch (error) {
    return {
      kind: "parse-error",
      movementChain: error instanceof Error ? error.message : String(error),
      movedPieces: "",
    };
  }

  if (alg.toString().trim() === "") {
    return { kind: "empty", movementChain: "", movedPieces: "" };
  }

  const check = checkThreeCycle(
    await patternForAlg(alg),
    pieceType,
    buffer,
    first,
    second,
  );

  return {
    kind: check.kind,
    movementChain: check.movementChain.join(""),
    movedPieces: check.movedPieces.join(", "),
  };
}

function eachAlgorithm(): [string, PieceType, string][] {
  const rows: [string, PieceType, string][] = [];
  for (const first of Object.keys(data)) {
    for (const second of Object.keys(data[first] ?? {})) {
      const info = data[first][second];
      if (info.cornersAlgorithm) {
        rows.push([`${first}${second}`, "corner", info.cornersAlgorithm]);
      }
      if (info.edgesAlgorithm) {
        rows.push([`${first}${second}`, "edge", info.edgesAlgorithm]);
      }
    }
  }
  return rows;
}

describe("default-letter-pair-info", () => {
  it("covers all ordered letter pairs with a word and algorithm counts", () => {
    const firstKeys = Object.keys(data);
    expect(firstKeys).toEqual([...SPEFFZ_LETTERS]);

    let rowCount = 0;
    let wordOnly = 0;
    for (const first of firstKeys) {
      for (const [second, info] of Object.entries(data[first])) {
        rowCount += 1;
        expect(second).not.toBe(first);
        expect(info.word?.trim()).toBeTruthy();
        if (!info.cornersAlgorithm && !info.edgesAlgorithm) {
          wordOnly += 1;
        }
      }
    }

    expect(rowCount).toBe(552);
    expect(wordOnly).toBe(58);
    expect(eachAlgorithm()).toHaveLength(817);

    const byType = eachAlgorithm().reduce<Record<string, number>>(
      (counts, [, pieceType]) => {
        counts[pieceType] = (counts[pieceType] ?? 0) + 1;
        return counts;
      },
      {},
    );
    expect(byType).toEqual({ edge: 440, corner: 377 });
  });

  it("parses every algorithm without malformed rows", async () => {
    const failures: string[] = [];
    for (const [pair, pieceType, algorithm] of eachAlgorithm()) {
      const result = await classify(
        algorithm,
        pieceType,
        pair[0] as SpeffzLetter,
        pair[1] as SpeffzLetter,
        BUFFER,
      );
      if (result.kind === "parse-error" || result.kind === "empty") {
        failures.push(`${pair}:${pieceType}`);
      }
    }
    expect(failures.sort()).toEqual([...PARSE_ERRORS].sort());
  });

  it("moves the buffer piece C → first → second for every algorithm", async () => {
    const anomalies: Record<string, string> = {};
    let standard = 0;
    for (const [pair, pieceType, algorithm] of eachAlgorithm()) {
      const result = await classify(
        algorithm,
        pieceType,
        pair[0] as SpeffzLetter,
        pair[1] as SpeffzLetter,
        BUFFER,
      );
      if (result.kind === "standard") {
        standard += 1;
      } else if (result.kind !== "parse-error" && result.kind !== "empty") {
        anomalies[`${pair}:${pieceType}`] = result.kind;
      }
    }

    expect(anomalies).toEqual(SEMANTIC_ANOMALIES);
    expect(standard).toBe(817);
  });

  it("rejects the placeholder OP and M2 algorithms as non-solutions", async () => {
    const placeholders = buildDefaultAlgorithms().filter(
      (algorithm) => algorithm.method === "op" || algorithm.method === "m2",
    );
    expect(placeholders).toHaveLength(24);

    for (const algorithm of placeholders) {
      const result = await classify(
        algorithm.algorithm,
        algorithm.pieceType,
        algorithm.target[0] as SpeffzLetter,
        algorithm.target[1] as SpeffzLetter,
        algorithm.buffer as SpeffzLetter,
      );
      expect(result.kind).not.toBe("standard");
    }
  });

  it("classifies known-good sample rows as standard 3-cycles", async () => {
    const samples: [string, PieceType, string][] = [
      ["AB", "corner", data.A.B.cornersAlgorithm!],
      ["AB", "edge", data.A.B.edgesAlgorithm!],
      ["AD", "corner", data.A.D.cornersAlgorithm!],
      ["XW", "corner", data.X.W.cornersAlgorithm!],
    ];
    for (const [pair, pieceType, algorithm] of samples) {
      const result = await classify(
        algorithm,
        pieceType,
        pair[0] as SpeffzLetter,
        pair[1] as SpeffzLetter,
        BUFFER,
      );
      expect(result).toEqual({
        kind: "standard",
        movementChain: `${pair}C`,
        movedPieces: expect.any(String),
      });
    }
  });
});
