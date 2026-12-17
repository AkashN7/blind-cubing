import defaultLetterPairInfo from "@/data/default-letter-pair-info.json";
import { allLetterPairs, SPEFFZ_LETTERS } from "@/lib/cube/speffz";
import {
  db,
  type Algorithm,
  type MemoPair,
} from "@/db/database";
import {
  MEMO_TRAINING_MODES,
  createDefaultMemoProgress,
  resolveMemoProgress,
} from "@/lib/memo/memo-progress";

const SEED_VERSION = "4";
const TRUSTED_CATALOG_MESSAGE = "Trusted default 3-Style catalog entry.";

type PairInfo = {
  word?: string;
  edgesAlgorithm?: string;
  cornersAlgorithm?: string;
};

type LetterPairCatalog = Record<string, Record<string, PairInfo>>;

const catalog = defaultLetterPairInfo as LetterPairCatalog;

export function buildDefaultMemoPairs(): MemoPair[] {
  return allLetterPairs()
    .filter((id) => id[0] !== id[1])
    .map((id) => {
      const first = id[0];
      const second = id[1];
      const word = catalog[first]?.[second]?.word ?? "";
      return {
        id,
        word,
        progress: createDefaultMemoProgress(),
      };
    });
}

export function buildDefaultAlgorithms(): Algorithm[] {
  const algorithms: Algorithm[] = [];
  const sampleTargets = ["AB", "CD", "EF", "GH", "IJ", "KL", "MN", "OP", "QR", "ST", "UV", "WX"];
  const sampleAlgorithms: Record<string, { op: string; m2: string }> = {
    AB: { op: "R U R' U'", m2: "R2 U2 R2" },
    CD: { op: "L' U L U'", m2: "L2 U2 L2" },
    EF: { op: "R U2 R' U'", m2: "M2 U M2" },
    GH: { op: "U R U' R'", m2: "R2 U R2 U'" },
    IJ: { op: "L U' L' U", m2: "L2 U' L2 U" },
    KL: { op: "R' U' R U", m2: "R2 U' R2 U" },
    MN: { op: "U' R U R'", m2: "M2 U2 M2" },
    OP: { op: "L U L' U'", m2: "L2 U2 L2" },
    QR: { op: "R U' R' U", m2: "R2 U2 R2" },
    ST: { op: "U L U' L'", m2: "L2 U L2 U'" },
    UV: { op: "R U2 R' U2", m2: "M2 U M2 U'" },
    WX: { op: "L U2 L' U2", m2: "L2 U' L2 U" },
  };

  for (const first of SPEFFZ_LETTERS) {
    for (const second of SPEFFZ_LETTERS) {
      const info = catalog[first]?.[second];
      if (!info) continue;
      const target = `${first}${second}`;

      if (info.cornersAlgorithm) {
        algorithms.push({
          id: `3style:corner:C:${target}`,
          method: "3style",
          pieceType: "corner",
          buffer: "C",
          target,
          algorithm: info.cornersAlgorithm,
          notes: "",
          status: "new",
          easeFactor: 2.5,
          interval: 0,
          verificationStatus: "valid",
          verificationMessage: TRUSTED_CATALOG_MESSAGE,
          verifiedAlgorithm: info.cornersAlgorithm,
        });
      }

      if (info.edgesAlgorithm) {
        algorithms.push({
          id: `3style:edge:C:${target}`,
          method: "3style",
          pieceType: "edge",
          buffer: "C",
          target,
          algorithm: info.edgesAlgorithm,
          notes: "",
          status: "new",
          easeFactor: 2.5,
          interval: 0,
          verificationStatus: "valid",
          verificationMessage: TRUSTED_CATALOG_MESSAGE,
          verifiedAlgorithm: info.edgesAlgorithm,
        });
      }
    }
  }

  for (const target of sampleTargets) {
    const sample = sampleAlgorithms[target];
    if (!sample) continue;

    algorithms.push({
      id: `op:corner:A:${target}`,
      method: "op",
      pieceType: "corner",
      buffer: "A",
      target,
      algorithm: sample.op,
      notes: "",
      status: "new",
      easeFactor: 2.5,
      interval: 0,
    });

    algorithms.push({
      id: `m2:edge:U:${target}`,
      method: "m2",
      pieceType: "edge",
      buffer: "U",
      target,
      algorithm: sample.m2,
      notes: "",
      status: "new",
      easeFactor: 2.5,
      interval: 0,
    });
  }

  return algorithms;
}

async function migrate3StyleCornerBufferToC(): Promise<void> {
  const algorithms = await db.algorithms.toArray();
  const existingIds = new Set(algorithms.map((algorithm) => algorithm.id));
  const renames = new Map<string, string>();

  for (const algorithm of algorithms) {
    if (
      algorithm.method !== "3style" ||
      algorithm.pieceType !== "corner" ||
      algorithm.buffer !== "A"
    ) {
      continue;
    }
    const newId = `3style:corner:C:${algorithm.target}`;
    if (existingIds.has(newId)) continue;
    renames.set(algorithm.id, newId);
  }

  if (renames.size === 0) return;

  for (const [from, to] of renames) {
    const algorithm = await db.algorithms.get(from);
    if (!algorithm) continue;
    await db.algorithms.delete(from);
    await db.algorithms.put({ ...algorithm, id: to, buffer: "C" });
  }

  const subsets = await db.subsets.where("type").equals("algorithm").toArray();
  await Promise.all(
    subsets
      .filter((subset) => subset.items.some((id) => renames.has(id)))
      .map((subset) =>
        db.subsets.update(subset.id, {
          items: subset.items.map((id) => renames.get(id) ?? id),
        }),
      ),
  );

  for (const [from, to] of renames) {
    await db.solves.where("algorithmId").equals(from).modify({ algorithmId: to });
  }
}

async function markTrustedSeedAlgorithms(): Promise<void> {
  const trusted = new Map(
    buildDefaultAlgorithms()
      .filter((algorithm) => algorithm.method === "3style")
      .map((algorithm) => [algorithm.id, algorithm.algorithm] as const),
  );
  const algorithms = await db.algorithms.toArray();

  await Promise.all(
    algorithms.map((algorithm) => {
      if (algorithm.method !== "3style" || algorithm.buffer !== "C") return;
      if (
        algorithm.verificationStatus &&
        algorithm.verificationStatus !== "unverified"
      ) {
        return;
      }
      if (trusted.get(algorithm.id) !== algorithm.algorithm) return;

      return db.algorithms.update(algorithm.id, {
        verificationStatus: "valid",
        verificationMessage: TRUSTED_CATALOG_MESSAGE,
        verifiedAlgorithm: algorithm.algorithm,
      });
    }),
  );
}

export async function ensureSeedData(): Promise<void> {
  const seeded = await db.meta.get("seedVersion");
  if (seeded?.value === SEED_VERSION) return;

  const previousVersion =
    typeof seeded?.value === "string" ? seeded.value : undefined;
  const memoCount = await db.memoPairs.count();
  const algCount = await db.algorithms.count();

  await db.transaction("rw", db.memoPairs, db.algorithms, db.solves, db.subsets, db.meta, async () => {
    if (memoCount === 0) {
      await db.memoPairs.bulkAdd(buildDefaultMemoPairs());
    } else if (previousVersion === "1") {
      const existingPairs = await db.memoPairs.toArray();
      const removableIds = existingPairs
        .filter(
          (pair) =>
            pair.id.length === 2 &&
            pair.id[0] === pair.id[1] &&
            !pair.word.trim() &&
            !pair.notes &&
            !pair.image &&
            MEMO_TRAINING_MODES.every((mode) => {
              const progress = resolveMemoProgress(pair, mode);
              return (
                progress.status === "new" &&
                progress.correctCount === 0 &&
                progress.incorrectCount === 0 &&
                progress.lastReviewed === undefined &&
                progress.nextReviewAt === undefined &&
                progress.interval === 0 &&
                progress.easeFactor === 2.5 &&
                progress.repetitions === 0
              );
            }),
        )
        .map((pair) => pair.id);
      if (removableIds.length > 0) {
        await db.memoPairs.bulkDelete(removableIds);
        const removable = new Set(removableIds);
        const subsets = await db.subsets.where("type").equals("memo").toArray();
        await Promise.all(
          subsets
            .filter((subset) => subset.items.some((id) => removable.has(id)))
            .map((subset) =>
              db.subsets.update(subset.id, {
                items: subset.items.filter((id) => !removable.has(id)),
              }),
            ),
        );
      }
    }
    if (algCount === 0) {
      await db.algorithms.bulkAdd(buildDefaultAlgorithms());
    } else {
      if (previousVersion === "1" || previousVersion === "2") {
        await migrate3StyleCornerBufferToC();
      }
      await markTrustedSeedAlgorithms();
    }
    await db.meta.put({ key: "seedVersion", value: SEED_VERSION });
  });
}

export async function resetAllUserData(): Promise<void> {
  await db.transaction("rw", db.tables, async () => {
    await Promise.all([
      db.memoPairs.clear(),
      db.algorithms.clear(),
      db.solves.clear(),
      db.sessions.clear(),
      db.subsets.clear(),
      db.memoReviews.clear(),
      db.scrambleAttempts.clear(),
      db.cubieAttempts.clear(),
      db.goals.clear(),
      db.meta.clear(),
    ]);
  });
  await ensureSeedData();
}
