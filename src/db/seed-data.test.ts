import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  db,
  type Algorithm,
  type Solve,
  type TrainingSubset,
} from "./database";
import {
  buildDefaultAlgorithms,
  buildDefaultMemoPairs,
  ensureSeedData,
  resetAllUserData,
} from "./seed-data";

function buildAlgorithm(
  overrides: Partial<Algorithm> & Pick<Algorithm, "id">,
): Algorithm {
  return {
    method: "3style",
    pieceType: "corner",
    buffer: "C",
    target: "AB",
    algorithm: "R U R' U'",
    status: "new",
    ...overrides,
  };
}

function buildSubset(
  overrides: Partial<TrainingSubset> & Pick<TrainingSubset, "id">,
): TrainingSubset {
  return {
    name: "Subset",
    type: "algorithm",
    items: [],
    createdAt: 1,
    ...overrides,
  };
}

function buildSolve(overrides: Partial<Solve> = {}): Solve {
  return {
    sessionId: "session-1",
    trainerType: "algorithm",
    timestamp: 1,
    totalTimeMs: 1000,
    penalty: "none",
    ...overrides,
  };
}

describe("seed data", () => {
  it("seeds every non-double Speffz pair and leaves double-letter pairs user-created", () => {
    const pairs = buildDefaultMemoPairs();
    expect(pairs).toHaveLength(552);
    expect(pairs.every((pair) => pair.id[0] !== pair.id[1])).toBe(true);
    expect(pairs.some((pair) => pair.id === "AA")).toBe(false);
    expect(pairs.some((pair) => pair.id === "AB")).toBe(true);
    expect(pairs[0].progress).toMatchObject({
      "pair-to-word": { status: "new", correctCount: 0, incorrectCount: 0 },
      "word-to-pair": { status: "new", correctCount: 0, incorrectCount: 0 },
    });
  });

  it("creates algorithm entries across method and piece variants", () => {
    const algorithms = buildDefaultAlgorithms();
    expect(algorithms.length).toBeGreaterThan(20);
    expect(algorithms.some((algorithm) => algorithm.method === "3style" && algorithm.pieceType === "corner")).toBe(true);
    expect(algorithms.some((algorithm) => algorithm.method === "op" && algorithm.target === "AB")).toBe(true);
    expect(algorithms.some((algorithm) => algorithm.method === "m2" && algorithm.target === "AB")).toBe(true);
    expect(
      algorithms
        .filter((algorithm) => algorithm.method === "3style")
        .every(
          (algorithm) =>
            algorithm.verificationStatus === "valid" &&
            algorithm.verifiedAlgorithm === algorithm.algorithm,
        ),
    ).toBe(true);
    expect(
      algorithms
        .filter((algorithm) => algorithm.method !== "3style")
        .every((algorithm) => algorithm.verificationStatus === undefined),
    ).toBe(true);
  });

  it("seeds 3style corner algorithms with the C buffer", () => {
    const algorithms = buildDefaultAlgorithms();
    const cornerAlgorithms = algorithms.filter(
      (algorithm) => algorithm.method === "3style" && algorithm.pieceType === "corner",
    );
    expect(cornerAlgorithms.length).toBeGreaterThan(0);
    expect(
      cornerAlgorithms.every(
        (algorithm) =>
          algorithm.buffer === "C" &&
          algorithm.id === `3style:corner:C:${algorithm.target}`,
      ),
    ).toBe(true);
    expect(algorithms.some((algorithm) => algorithm.id.startsWith("3style:corner:A:"))).toBe(false);
  });
});

describe("ensureSeedData", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
  });

  it("clears memo review history when resetting all user data", async () => {
    await ensureSeedData();
    await db.memoReviews.add({
      pairId: "AB",
      mode: "pair-to-word",
      timestamp: 10,
      correct: true,
      source: "typed",
    });
    await db.solves.add(buildSolve({ id: 1 }));
    await db.scrambleAttempts.add({
      timestamp: 10,
      scramble: "R U R'",
      method: "3style",
      buffers: { corner: "C", edge: "C", parityEdgeSwap: "UF" },
      edgesInput: "",
      cornersInput: "",
      flipsInput: "",
      twistsInput: "",
      result: {
        edges: true,
        corners: true,
        flips: true,
        twists: true,
        parity: true,
      },
      valid: true,
      errorTypes: [],
      solutionShown: false,
    });
    await db.cubieAttempts.add({
      timestamp: 10,
      mode: "both",
      pieceType: "edge",
      markedSticker: "A",
      correctAnswer: "B",
      userAnswer: "B",
      correct: true,
    });
    await db.goals.add({
      id: "goal-1",
      title: "Sub 60",
      metric: "single",
      targetValue: 60000,
      createdAt: 10,
    });

    await resetAllUserData();

    expect(await db.memoReviews.count()).toBe(0);
    expect(await db.solves.count()).toBe(0);
    expect(await db.scrambleAttempts.count()).toBe(0);
    expect(await db.cubieAttempts.count()).toBe(0);
    expect(await db.goals.count()).toBe(0);
    expect(await db.memoPairs.count()).toBe(552);
  });

  it("seeds version 4 defaults into an empty database", async () => {
    await ensureSeedData();

    expect((await db.meta.get("seedVersion"))?.value).toBe("4");
    expect(await db.memoPairs.count()).toBe(552);

    const algorithms = await db.algorithms.toArray();
    expect(algorithms.some((algorithm) => algorithm.id === "3style:corner:C:AB")).toBe(true);
    expect(algorithms.some((algorithm) => algorithm.id.startsWith("3style:corner:A:"))).toBe(false);
    const trusted = await db.algorithms.get("3style:corner:C:AB");
    expect(trusted?.verificationStatus).toBe("valid");
    expect(trusted?.verifiedAlgorithm).toBe(trusted?.algorithm);
  });

  it("renames version 2 3style corner A-buffer algorithms and their references", async () => {
    await db.algorithms.bulkAdd([
      buildAlgorithm({ id: "3style:corner:A:AB", buffer: "A", target: "AB" }),
      buildAlgorithm({ id: "op:corner:A:AB", method: "op", buffer: "A" }),
    ]);
    await db.subsets.add(
      buildSubset({
        id: "subset-1",
        items: ["3style:corner:A:AB", "op:corner:A:AB"],
      }),
    );
    await db.solves.add(buildSolve({ algorithmId: "3style:corner:A:AB" }));
    await db.solves.add(buildSolve({ algorithmId: "op:corner:A:AB" }));
    await db.meta.put({ key: "seedVersion", value: "2" });

    await ensureSeedData();

    const migrated = await db.algorithms.get("3style:corner:C:AB");
    expect(migrated?.buffer).toBe("C");
    expect(migrated?.target).toBe("AB");
    expect(await db.algorithms.get("3style:corner:A:AB")).toBeUndefined();
    expect((await db.algorithms.get("op:corner:A:AB"))?.buffer).toBe("A");

    expect((await db.subsets.get("subset-1"))?.items).toEqual([
      "3style:corner:C:AB",
      "op:corner:A:AB",
    ]);

    const solves = await db.solves.toArray();
    expect(solves.map((solve) => solve.algorithmId)).toEqual([
      "3style:corner:C:AB",
      "op:corner:A:AB",
    ]);

    expect((await db.meta.get("seedVersion"))?.value).toBe("4");
  });

  it("trusts unchanged version 3 catalog rows without overwriting edits", async () => {
    const defaults = buildDefaultAlgorithms();
    const trustedDefault = defaults.find(
      (algorithm) => algorithm.id === "3style:corner:C:AB",
    );
    const editedDefault = defaults.find(
      (algorithm) => algorithm.id === "3style:corner:C:AD",
    );
    expect(trustedDefault).toBeTruthy();
    expect(editedDefault).toBeTruthy();

    await db.algorithms.bulkAdd([
      buildAlgorithm({
        id: "3style:corner:C:AB",
        target: "AB",
        algorithm: trustedDefault?.algorithm ?? "",
      }),
      buildAlgorithm({
        id: "3style:corner:C:AD",
        target: "AD",
        algorithm: "my custom algorithm",
      }),
      buildAlgorithm({
        id: "op:corner:A:AB",
        method: "op",
        buffer: "A",
        target: "AB",
      }),
    ]);
    await db.meta.put({ key: "seedVersion", value: "3" });

    await ensureSeedData();

    const trusted = await db.algorithms.get("3style:corner:C:AB");
    expect(trusted?.verificationStatus).toBe("valid");
    expect(trusted?.verifiedAlgorithm).toBe(trustedDefault?.algorithm);

    const edited = await db.algorithms.get("3style:corner:C:AD");
    expect(edited?.algorithm).toBe("my custom algorithm");
    expect(edited?.verificationStatus).toBeUndefined();

    expect(
      (await db.algorithms.get("op:corner:A:AB"))?.verificationStatus,
    ).toBeUndefined();
    expect((await db.meta.get("seedVersion"))?.value).toBe("4");
  });

  it("renames version 1 3style corner A-buffer algorithms as well", async () => {
    await db.algorithms.add(buildAlgorithm({ id: "3style:corner:A:AB", buffer: "A" }));
    await db.meta.put({ key: "seedVersion", value: "1" });

    await ensureSeedData();

    expect((await db.algorithms.get("3style:corner:C:AB"))?.buffer).toBe("C");
    expect(await db.algorithms.get("3style:corner:A:AB")).toBeUndefined();
  });

  it("keeps an existing C-buffer algorithm and leaves the conflicting A-buffer row untouched", async () => {
    await db.algorithms.bulkAdd([
      buildAlgorithm({ id: "3style:corner:A:AB", buffer: "A" }),
      buildAlgorithm({ id: "3style:corner:C:AB", buffer: "C", algorithm: "keep me" }),
    ]);
    await db.subsets.add(
      buildSubset({
        id: "subset-1",
        items: ["3style:corner:A:AB", "3style:corner:C:AB"],
      }),
    );
    await db.solves.add(buildSolve({ algorithmId: "3style:corner:A:AB" }));
    await db.meta.put({ key: "seedVersion", value: "2" });

    await ensureSeedData();

    expect((await db.algorithms.get("3style:corner:A:AB"))?.buffer).toBe("A");
    expect((await db.algorithms.get("3style:corner:C:AB"))?.algorithm).toBe("keep me");
    expect((await db.subsets.get("subset-1"))?.items).toEqual([
      "3style:corner:A:AB",
      "3style:corner:C:AB",
    ]);
    expect((await db.solves.toArray())[0]?.algorithmId).toBe("3style:corner:A:AB");
  });
});
