import {
  db,
  type BldMethod,
  type CubieAttempt,
  type Goal,
  type GoalMetric,
  type MemoReviewEvent,
  type ScrambleAttempt,
  type ScrambleErrorType,
  type Solve,
  type TrainerType,
} from "@/db/database";
import {
  isMemoTrainingMode,
  normalizeMemoPairRecord,
  normalizeMemoReviewEvent,
} from "@/lib/memo/memo-progress";
import {
  isBldMethod,
  isColorScheme,
  isFlashcardOrder,
  isParityEdgeSwap,
  isSpeffzLetter,
  isThemePreference,
  useSettingsStore,
} from "@/stores/settings-store";

const TRAINER_TYPES: readonly TrainerType[] = [
  "memo",
  "algorithm",
  "scramble",
  "timer",
];
const PENALTIES = ["none", "+2", "DNF"] as const;
const TIMER_MODES = ["single", "multi"] as const;
const ALGORITHM_OUTCOMES = ["success", "fail", "revealed"] as const;
const CUBIE_ATTEMPT_MODES = ["edge", "corner", "both"] as const;
const GOAL_METRICS: readonly GoalMetric[] = [
  "single",
  "ao5",
  "ao12",
  "dnfRate",
  "memoRetention",
  "memoCoverage",
  "algCoverage",
  "weeklyMinutes",
];
const SCRAMBLE_ERROR_TYPES: readonly ScrambleErrorType[] = [
  "wrong_target",
  "missed_flip",
  "extra_flip",
  "twist_direction",
  "missed_twist",
  "extra_twist",
  "parity",
  "invalid_cycle",
  "invalid_input",
];

interface BackupFile {
  exportedAt?: string;
  settings?: Partial<ReturnType<typeof pickSettings>>;
  memoPairs?: unknown[];
  algorithms?: unknown[];
  solves?: unknown[];
  sessions?: unknown[];
  subsets?: unknown[];
  memoReviews?: unknown[];
  scrambleAttempts?: unknown[];
  cubieAttempts?: unknown[];
  goals?: unknown[];
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function nonNegativeNumber(value: unknown): number | undefined {
  const number = finiteNumber(value);
  return number !== undefined && number >= 0 ? number : undefined;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function includesValue<T extends string>(
  values: readonly T[],
  value: unknown,
): value is T {
  return typeof value === "string" && (values as readonly string[]).includes(value);
}

function normalizeSolveRecord(value: unknown): Solve | null {
  const record = asRecord(value);
  if (!record) return null;

  const sessionId = readString(record.sessionId);
  const trainerType = record.trainerType;
  const timestamp = finiteNumber(record.timestamp);
  const penalty = includesValue(PENALTIES, record.penalty)
    ? record.penalty
    : "none";
  const rawTotalTimeMs =
    record.totalTimeMs === null && penalty === "DNF"
      ? Number.POSITIVE_INFINITY
      : record.totalTimeMs;
  const totalTimeMs =
    penalty === "DNF" &&
    rawTotalTimeMs === Number.POSITIVE_INFINITY
      ? Number.POSITIVE_INFINITY
      : nonNegativeNumber(rawTotalTimeMs);

  if (
    sessionId === undefined ||
    !includesValue(TRAINER_TYPES, trainerType) ||
    timestamp === undefined ||
    totalTimeMs === undefined
  ) {
    return null;
  }

  const solve: Solve = {
    sessionId,
    trainerType,
    timestamp,
    totalTimeMs,
    penalty,
  };

  const id = finiteNumber(record.id);
  if (id !== undefined) solve.id = id;
  const algorithmId = readString(record.algorithmId);
  if (algorithmId !== undefined) solve.algorithmId = algorithmId;
  const memoTimeMs = nonNegativeNumber(record.memoTimeMs);
  if (memoTimeMs !== undefined) solve.memoTimeMs = memoTimeMs;
  const execTimeMs = nonNegativeNumber(record.execTimeMs);
  if (execTimeMs !== undefined) solve.execTimeMs = execTimeMs;
  if (includesValue(TIMER_MODES, record.timerMode)) {
    solve.timerMode = record.timerMode;
  }
  const scramble = readString(record.scramble);
  if (scramble !== undefined) solve.scramble = scramble;
  if (typeof record.hintUsed === "boolean") solve.hintUsed = record.hintUsed;
  const userMemo = readString(record.userMemo);
  if (userMemo !== undefined) solve.userMemo = userMemo;
  if (typeof record.correct === "boolean") solve.correct = record.correct;
  const notes = readString(record.notes);
  if (notes !== undefined) solve.notes = notes;
  if (includesValue(ALGORITHM_OUTCOMES, record.outcome)) {
    solve.outcome = record.outcome;
  }
  const quality = finiteNumber(record.quality);
  if (quality !== undefined) solve.quality = quality;
  const intervalBefore = finiteNumber(record.intervalBefore);
  if (intervalBefore !== undefined) solve.intervalBefore = intervalBefore;
  const easeBefore = finiteNumber(record.easeBefore);
  if (easeBefore !== undefined) solve.easeBefore = easeBefore;
  const repetitionsBefore = finiteNumber(record.repetitionsBefore);
  if (repetitionsBefore !== undefined) {
    solve.repetitionsBefore = repetitionsBefore;
  }
  const algorithmSnapshot = readString(record.algorithmSnapshot);
  if (algorithmSnapshot !== undefined) {
    solve.algorithmSnapshot = algorithmSnapshot;
  }

  return solve;
}

function normalizeScrambleAttemptRecord(value: unknown): ScrambleAttempt | null {
  const record = asRecord(value);
  if (!record) return null;

  const timestamp = finiteNumber(record.timestamp);
  const scramble = readString(record.scramble);
  const method: BldMethod | undefined = isBldMethod(record.method)
    ? record.method
    : undefined;
  const buffers = asRecord(record.buffers);
  const corner = readString(buffers?.corner);
  const edge = readString(buffers?.edge);
  const parityEdgeSwap = readString(buffers?.parityEdgeSwap);
  const result = asRecord(record.result);
  const errorTypes = Array.isArray(record.errorTypes)
    ? Array.from(
        new Set(
          record.errorTypes.filter((type): type is ScrambleErrorType =>
            includesValue(SCRAMBLE_ERROR_TYPES, type),
          ),
        ),
      )
    : [];

  if (
    timestamp === undefined ||
    scramble === undefined ||
    method === undefined ||
    corner === undefined ||
    edge === undefined ||
    parityEdgeSwap === undefined
  ) {
    return null;
  }

  const elapsedMs = nonNegativeNumber(record.elapsedMs);
  return {
    ...(finiteNumber(record.id) !== undefined
      ? { id: finiteNumber(record.id) }
      : {}),
    timestamp,
    scramble,
    method,
    buffers: { corner, edge, parityEdgeSwap },
    edgesInput: readString(record.edgesInput) ?? "",
    cornersInput: readString(record.cornersInput) ?? "",
    flipsInput: readString(record.flipsInput) ?? "",
    twistsInput: readString(record.twistsInput) ?? "",
    result: {
      edges: result?.edges === true,
      corners: result?.corners === true,
      flips: result?.flips === true,
      twists: result?.twists === true,
      parity: result?.parity === true,
    },
    valid: record.valid === true,
    errorTypes,
    ...(elapsedMs !== undefined ? { elapsedMs } : {}),
    solutionShown: record.solutionShown === true,
  };
}

function normalizeCubieAttemptRecord(value: unknown): CubieAttempt | null {
  const record = asRecord(value);
  if (!record) return null;

  const timestamp = finiteNumber(record.timestamp);
  const pieceType =
    record.pieceType === "corner" || record.pieceType === "edge"
      ? record.pieceType
      : undefined;
  const markedSticker = readString(record.markedSticker);
  const correctAnswer = readString(record.correctAnswer);
  const userAnswer = readString(record.userAnswer);

  if (
    timestamp === undefined ||
    !includesValue(CUBIE_ATTEMPT_MODES, record.mode) ||
    pieceType === undefined ||
    markedSticker === undefined ||
    correctAnswer === undefined ||
    userAnswer === undefined
  ) {
    return null;
  }

  const elapsedMs = nonNegativeNumber(record.elapsedMs);
  return {
    ...(finiteNumber(record.id) !== undefined
      ? { id: finiteNumber(record.id) }
      : {}),
    timestamp,
    mode: record.mode,
    pieceType,
    markedSticker,
    correctAnswer,
    userAnswer,
    correct: record.correct === true,
    ...(elapsedMs !== undefined ? { elapsedMs } : {}),
  };
}

function normalizeGoalRecord(value: unknown): Goal | null {
  const record = asRecord(value);
  if (!record) return null;

  const id = readString(record.id);
  const title = readString(record.title);
  const targetValue = finiteNumber(record.targetValue);
  const createdAt = finiteNumber(record.createdAt);

  if (
    id === undefined ||
    id.length === 0 ||
    title === undefined ||
    !includesValue(GOAL_METRICS, record.metric) ||
    targetValue === undefined ||
    createdAt === undefined
  ) {
    return null;
  }

  const targetDate = finiteNumber(record.targetDate);
  const archivedAt = finiteNumber(record.archivedAt);
  return {
    id,
    title,
    metric: record.metric,
    targetValue,
    ...(targetDate !== undefined ? { targetDate } : {}),
    createdAt,
    ...(archivedAt !== undefined ? { archivedAt } : {}),
  };
}

function normalizeRows<T>(
  rows: unknown[],
  normalize: (value: unknown) => T | null,
): T[] {
  return rows.flatMap((row) => {
    const normalized = normalize(row);
    return normalized === null ? [] : [normalized];
  });
}

function pickSettings(state: ReturnType<typeof useSettingsStore.getState>) {
  const {
    theme,
    primaryMethod,
    cornerBuffer,
    edgeBuffer,
    parityEdgeSwap,
    timerHoldDurationMs,
    timerMultiPhase,
    flashcardOrder,
    memoTrainingMode,
    colorScheme,
  } = state;
  return {
    theme,
    primaryMethod,
    cornerBuffer,
    edgeBuffer,
    parityEdgeSwap,
    timerHoldDurationMs,
    timerMultiPhase,
    flashcardOrder,
    memoTrainingMode,
    colorScheme,
  };
}

function applyImportedSettings(
  next: Partial<ReturnType<typeof pickSettings>>,
): void {
  const settings = useSettingsStore.getState();

  if (typeof next.theme === "string" && isThemePreference(next.theme)) {
    settings.setTheme(next.theme);
  }
  if (typeof next.primaryMethod === "string" && isBldMethod(next.primaryMethod)) {
    settings.setPrimaryMethod(next.primaryMethod);
  }
  if (typeof next.cornerBuffer === "string" && isSpeffzLetter(next.cornerBuffer)) {
    settings.setCornerBuffer(next.cornerBuffer);
  }
  if (typeof next.edgeBuffer === "string" && isSpeffzLetter(next.edgeBuffer)) {
    settings.setEdgeBuffer(next.edgeBuffer);
  }
  if (typeof next.parityEdgeSwap === "string") {
    const currentEdgeBuffer = useSettingsStore.getState().edgeBuffer;
    if (isParityEdgeSwap(next.parityEdgeSwap, currentEdgeBuffer)) {
      settings.setParityEdgeSwap(next.parityEdgeSwap);
    }
  }
  if (typeof next.timerHoldDurationMs === "number") {
    settings.setTimerHoldDurationMs(next.timerHoldDurationMs);
  }
  if (typeof next.timerMultiPhase === "boolean") {
    settings.setTimerMultiPhase(next.timerMultiPhase);
  }
  if (
    typeof next.flashcardOrder === "string" &&
    isFlashcardOrder(next.flashcardOrder)
  ) {
    settings.setFlashcardOrder(next.flashcardOrder);
  }
  if (
    typeof next.memoTrainingMode === "string" &&
    isMemoTrainingMode(next.memoTrainingMode)
  ) {
    settings.setMemoTrainingMode(next.memoTrainingMode);
  }
  if (typeof next.colorScheme === "string" && isColorScheme(next.colorScheme)) {
    settings.setColorScheme(next.colorScheme);
  }
}

export async function exportLocalBackup(): Promise<string> {
  const payload = {
    exportedAt: new Date().toISOString(),
    settings: pickSettings(useSettingsStore.getState()),
    memoPairs: await db.memoPairs.toArray(),
    algorithms: await db.algorithms.toArray(),
    solves: await db.solves.toArray(),
    sessions: await db.sessions.toArray(),
    subsets: await db.subsets.toArray(),
    memoReviews: await db.memoReviews.toArray(),
    scrambleAttempts: await db.scrambleAttempts.toArray(),
    cubieAttempts: await db.cubieAttempts.toArray(),
    goals: await db.goals.toArray(),
  };
  return JSON.stringify(payload, null, 2);
}

export async function importLocalBackup(rawJson: string): Promise<void> {
  const parsed = JSON.parse(rawJson) as BackupFile;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid backup file.");
  }

  if (parsed.settings && typeof parsed.settings === "object") {
    applyImportedSettings(parsed.settings);
  }

  const hasLegacyCore =
    Array.isArray(parsed.memoPairs) || Array.isArray(parsed.solves);

  await db.transaction("rw", db.tables, async () => {
    if (Array.isArray(parsed.memoPairs)) {
      await db.memoPairs.clear();
      await db.memoPairs.bulkAdd(
        parsed.memoPairs
          .map(normalizeMemoPairRecord)
          .filter((pair) => pair.id.length > 0),
      );
    }
    if (Array.isArray(parsed.algorithms)) {
      await db.algorithms.clear();
      await db.algorithms.bulkAdd(parsed.algorithms as never);
    }
    if (Array.isArray(parsed.solves)) {
      await db.solves.clear();
      const solves = normalizeRows(parsed.solves, normalizeSolveRecord);
      if (solves.length > 0) await db.solves.bulkAdd(solves);
    }
    if (Array.isArray(parsed.sessions)) {
      await db.sessions.clear();
      await db.sessions.bulkAdd(parsed.sessions as never);
    }
    if (Array.isArray(parsed.subsets)) {
      await db.subsets.clear();
      await db.subsets.bulkAdd(parsed.subsets as never);
    }
    if (Array.isArray(parsed.memoReviews)) {
      await db.memoReviews.clear();
      const reviews: MemoReviewEvent[] = parsed.memoReviews.map(
        normalizeMemoReviewEvent,
      );
      if (reviews.length > 0) await db.memoReviews.bulkAdd(reviews);
    } else if (Array.isArray(parsed.memoPairs)) {
      await db.memoReviews.clear();
    }
    if (Array.isArray(parsed.scrambleAttempts)) {
      await db.scrambleAttempts.clear();
      const attempts = normalizeRows(
        parsed.scrambleAttempts,
        normalizeScrambleAttemptRecord,
      );
      if (attempts.length > 0) await db.scrambleAttempts.bulkAdd(attempts);
    } else if (hasLegacyCore) {
      await db.scrambleAttempts.clear();
    }
    if (Array.isArray(parsed.cubieAttempts)) {
      await db.cubieAttempts.clear();
      const attempts = normalizeRows(
        parsed.cubieAttempts,
        normalizeCubieAttemptRecord,
      );
      if (attempts.length > 0) await db.cubieAttempts.bulkAdd(attempts);
    } else if (hasLegacyCore) {
      await db.cubieAttempts.clear();
    }
    if (Array.isArray(parsed.goals)) {
      await db.goals.clear();
      const goals = normalizeRows(parsed.goals, normalizeGoalRecord);
      if (goals.length > 0) await db.goals.bulkAdd(goals);
    } else if (hasLegacyCore) {
      await db.goals.clear();
    }
  });
}
