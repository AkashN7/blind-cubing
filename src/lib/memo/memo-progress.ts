import type {
  MemoPair,
  MemoReviewEvent,
  MemoTrainingMode,
  MemoTrainingProgress,
} from "@/db/database";
import type { ReviewStatus } from "@/lib/algorithms/spaced-repetition";

export const MEMO_TRAINING_MODES = [
  "pair-to-word",
  "word-to-pair",
] as const satisfies readonly MemoTrainingMode[];

export const MEMO_TRAINING_MODE_LABELS: Record<MemoTrainingMode, string> = {
  "pair-to-word": "Pair → Word",
  "word-to-pair": "Word → Pair",
};

const REVIEW_STATUSES: readonly ReviewStatus[] = [
  "new",
  "learning",
  "reviewing",
  "mastered",
];

export interface MemoProgressSource {
  progress?: Partial<Record<MemoTrainingMode, Partial<MemoTrainingProgress>>>;
  status?: ReviewStatus;
  lastReviewed?: number;
  nextReviewAt?: number;
  interval?: number;
  easeFactor?: number;
  repetitions?: number;
  correctCount?: number;
  incorrectCount?: number;
}

export function isMemoTrainingMode(value: unknown): value is MemoTrainingMode {
  return value === "pair-to-word" || value === "word-to-pair";
}

function isReviewStatus(value: unknown): value is ReviewStatus {
  return (
    typeof value === "string" &&
    REVIEW_STATUSES.includes(value as ReviewStatus)
  );
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function nonNegativeNumber(value: unknown): number | undefined {
  const number = finiteNumber(value);
  return number !== undefined && number >= 0 ? number : undefined;
}

function normalizeMemoResetAt(
  value: unknown,
): Partial<Record<MemoTrainingMode, number>> | undefined {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  const resetAt: Partial<Record<MemoTrainingMode, number>> = {};
  for (const mode of MEMO_TRAINING_MODES) {
    const timestamp = finiteNumber(record[mode]);
    if (timestamp !== undefined) resetAt[mode] = timestamp;
  }
  return Object.keys(resetAt).length > 0 ? resetAt : undefined;
}

export function withMemoResetAt(
  pair: Pick<MemoPair, "resetAt">,
  modes: readonly MemoTrainingMode[],
  timestamp: number,
): Partial<Record<MemoTrainingMode, number>> {
  const resetAt = normalizeMemoResetAt(pair.resetAt) ?? {};
  if (Number.isFinite(timestamp)) {
    for (const mode of modes) {
      resetAt[mode] = timestamp;
    }
  }
  return resetAt;
}

export function createEmptyMemoProgress(): MemoTrainingProgress {
  return {
    status: "new",
    interval: 0,
    easeFactor: 2.5,
    repetitions: 0,
    correctCount: 0,
    incorrectCount: 0,
  };
}

export function createDefaultMemoProgress(): Record<
  MemoTrainingMode,
  MemoTrainingProgress
> {
  return {
    "pair-to-word": createEmptyMemoProgress(),
    "word-to-pair": createEmptyMemoProgress(),
  };
}

function normalizeMemoProgress(
  value: Partial<MemoTrainingProgress> | undefined,
  legacy?: MemoProgressSource,
): MemoTrainingProgress {
  const source = value ?? legacy;
  return {
    status: isReviewStatus(source?.status) ? source.status : "new",
    lastReviewed: finiteNumber(source?.lastReviewed),
    nextReviewAt: finiteNumber(source?.nextReviewAt),
    interval: finiteNumber(source?.interval) ?? 0,
    easeFactor: finiteNumber(source?.easeFactor) ?? 2.5,
    repetitions: finiteNumber(source?.repetitions) ?? 0,
    correctCount: finiteNumber(source?.correctCount) ?? 0,
    incorrectCount: finiteNumber(source?.incorrectCount) ?? 0,
  };
}

export function resolveMemoProgress(
  pair: MemoProgressSource,
  mode: MemoTrainingMode,
): MemoTrainingProgress {
  const stored = pair.progress?.[mode];
  if (stored) {
    return normalizeMemoProgress(stored);
  }
  if (mode === "pair-to-word") {
    return normalizeMemoProgress(undefined, pair);
  }
  return createEmptyMemoProgress();
}

export function resetMemoProgress(
  progress: MemoTrainingProgress,
): MemoTrainingProgress {
  return {
    status: "new",
    interval: 0,
    easeFactor: 2.5,
    repetitions: 0,
    correctCount: progress.correctCount,
    incorrectCount: progress.incorrectCount,
  };
}

export function resetMemoProgressForMode(
  pair: MemoProgressSource,
  mode: MemoTrainingMode,
  options: { resetStats?: boolean } = {},
): Record<MemoTrainingMode, MemoTrainingProgress> {
  const progress = {
    "pair-to-word": resolveMemoProgress(pair, "pair-to-word"),
    "word-to-pair": resolveMemoProgress(pair, "word-to-pair"),
  };
  progress[mode] = resetMemoProgress(progress[mode]);
  if (options.resetStats) {
    progress[mode] = {
      ...progress[mode],
      correctCount: 0,
      incorrectCount: 0,
    };
  }
  return progress;
}

export function resetAllMemoProgress(
  pair: MemoProgressSource,
): Record<MemoTrainingMode, MemoTrainingProgress> {
  const progress = {
    "pair-to-word": resolveMemoProgress(pair, "pair-to-word"),
    "word-to-pair": resolveMemoProgress(pair, "word-to-pair"),
  };
  progress["pair-to-word"] = resetMemoProgress(progress["pair-to-word"]);
  progress["word-to-pair"] = resetMemoProgress(progress["word-to-pair"]);
  return progress;
}

export function withMemoProgress(
  pair: MemoProgressSource,
  mode: MemoTrainingMode,
  progress: MemoTrainingProgress,
): Record<MemoTrainingMode, MemoTrainingProgress> {
  return {
    "pair-to-word":
      mode === "pair-to-word"
        ? progress
        : resolveMemoProgress(pair, "pair-to-word"),
    "word-to-pair":
      mode === "word-to-pair"
        ? progress
        : resolveMemoProgress(pair, "word-to-pair"),
  };
}

export function hasMemoWord(pair: Pick<MemoPair, "word">): boolean {
  return pair.word.trim().length > 0;
}

export function memoPairSupportsMode(
  pair: Pick<MemoPair, "word">,
  mode: MemoTrainingMode,
): boolean {
  return mode === "pair-to-word" || hasMemoWord(pair);
}

export function memoReviewMode(event: Pick<MemoReviewEvent, "mode">): MemoTrainingMode {
  return isMemoTrainingMode(event.mode) ? event.mode : "pair-to-word";
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function asProgressRecord(
  value: unknown,
): MemoProgressSource["progress"] | undefined {
  return value && typeof value === "object"
    ? (value as MemoProgressSource["progress"])
    : undefined;
}

export function normalizeMemoPairRecord(value: unknown): MemoPair {
  const record =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const source: MemoProgressSource = {
    progress: asProgressRecord(record.progress),
    status: isReviewStatus(record.status) ? record.status : undefined,
    lastReviewed: finiteNumber(record.lastReviewed),
    nextReviewAt: finiteNumber(record.nextReviewAt),
    interval: finiteNumber(record.interval),
    easeFactor: finiteNumber(record.easeFactor),
    repetitions: finiteNumber(record.repetitions),
    correctCount: finiteNumber(record.correctCount),
    incorrectCount: finiteNumber(record.incorrectCount),
  };

  return {
    id: readString(record.id) ?? "",
    word: readString(record.word) ?? "",
    image: readString(record.image),
    notes: readString(record.notes),
    progress: {
      "pair-to-word": resolveMemoProgress(source, "pair-to-word"),
      "word-to-pair": resolveMemoProgress(source, "word-to-pair"),
    },
    resetAt: normalizeMemoResetAt(record.resetAt),
  };
}

export function normalizeMemoReviewEvent(value: unknown): MemoReviewEvent {
  const record =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    ...(record as Omit<MemoReviewEvent, "mode">),
    mode: isMemoTrainingMode(record.mode) ? record.mode : "pair-to-word",
    elapsedMs: nonNegativeNumber(record.elapsedMs),
    intervalBefore: nonNegativeNumber(record.intervalBefore),
    scheduledIntervalDays: nonNegativeNumber(record.scheduledIntervalDays),
    easeBefore: finiteNumber(record.easeBefore),
    repetitionsBefore: nonNegativeNumber(record.repetitionsBefore),
    statusBefore: isReviewStatus(record.statusBefore)
      ? record.statusBefore
      : undefined,
    sessionId: readString(record.sessionId),
    subsetId: readString(record.subsetId),
    orderIndex: nonNegativeNumber(record.orderIndex),
    answer: readString(record.answer),
    wordSnapshot: readString(record.wordSnapshot),
  };
}
