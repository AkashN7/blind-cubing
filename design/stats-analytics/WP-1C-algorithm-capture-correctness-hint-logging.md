# WP-1C: Algorithm Capture, Correctness Model & Hint Event Logging

- **Stage / Dependencies:** Stage 1; depends on `WP-1A`. Can run in parallel with WP-1B, WP-1D, WP-1E.
- **Goal:** Replace "new best = quality 5" with explicit `outcome` + `quality` grading, snapshot pre-attempt state & `algorithmSnapshot`, log hint-only reviews as `Solve` rows, and add a quick "Mark failed" override on the last timed attempt. (Single-phase only.)

## Files to Read First

- `src/db/database.ts` (Algorithm & Solve types)
- `src/lib/algorithms/algorithm-training.ts`
- `src/lib/algorithms/algorithm-training.test.ts`
- `src/pages/algorithms/AlgorithmTrainer.tsx`
- `src/pages/algorithms/AlgorithmTrainer.test.tsx`

## Files to Modify

- `src/lib/algorithms/algorithm-training.ts`
- `src/pages/algorithms/AlgorithmTrainer.tsx`
- `src/lib/algorithms/algorithm-training.test.ts`
- `src/pages/algorithms/AlgorithmTrainer.test.tsx`

## Detailed Specification

1. In `src/lib/algorithms/algorithm-training.ts`:
   - Update `recordAlgorithmAttempt(algorithmId, sessionId, totalTimeMs)`:
     - Keep `isNewBest = algorithm.bestTimeMs === undefined || totalTimeMs < algorithm.bestTimeMs` purely for UI feedback.
     - Always grade SRS with `quality = 4` (no longer `isNewBest ? 5 : 4`).
     - Snapshot `intervalBefore: algorithm.interval ?? 0`, `easeBefore: algorithm.easeFactor ?? 2.5`, `repetitionsBefore: algorithm.repetitions ?? 0`, `algorithmSnapshot: algorithm.algorithm`.
     - Store `outcome: "success"`, `quality: 4`, plus snapshots on the `db.solves.add(...)` row, and return `{ quality, isNewBest, review, solveId }` (`solveId` from `db.solves.add`).
   - Update `applyHintReview(algorithmId, sessionId?)`:
     - Resolve `sessionId` via `getOrCreateAlgorithmSession` if omitted.
     - Inside a transaction over `db.algorithms`, `db.solves`, `db.sessions`: snapshot pre-review SRS fields, update `db.algorithms` with `quality = 2`, and insert a `Solve` row: `{ sessionId: resolvedSessionId, trainerType: "algorithm", algorithmId, timestamp: now, totalTimeMs: 0, penalty: "none", hintUsed: true, outcome: "revealed", quality: 2, intervalBefore, easeBefore, repetitionsBefore, algorithmSnapshot: algorithm.algorithm }`.
   - Update `recordHintedAttempt(algorithmId, sessionId, totalTimeMs)`:
     - Snapshot `algorithm.interval ?? 0`, `algorithm.easeFactor ?? 2.5`, `algorithm.repetitions ?? 0`, `algorithmSnapshot: algorithm.algorithm`, and write `outcome: "revealed"`, `quality: 2`, `hintUsed: true` on the `Solve` row (returns `solveId`). Do not double-penalize `db.algorithms` SRS since `applyHintReview` already updated SRS for that card reveal.
   - Add `markAlgorithmAttemptFailed(solveId: number): Promise<void>`:
     - Load `solve = await db.solves.get(solveId)` and `algorithm = await db.algorithms.get(solve.algorithmId)`.
     - Update `solve` to `outcome: "fail"`, `quality: 2`.
     - Recompute SM-2 from `(solve.intervalBefore ?? algorithm.interval ?? 0, solve.easeBefore ?? algorithm.easeFactor ?? 2.5, solve.repetitionsBefore ?? algorithm.repetitions ?? 0, 2, solve.timestamp)`.
     - Recompute `bestTimeMs` and `lastTimeMs` from remaining successful solves (`entry.penalty !== "DNF" && !entry.hintUsed && entry.outcome !== "fail" && entry.outcome !== "revealed"`) and update `db.algorithms`.
   - Update `deleteAlgorithmSolve(solveId)`: exclude `entry.outcome === "fail" || entry.outcome === "revealed"` when recomputing `bestTimeMs` and `lastTimeMs`.

2. In `src/pages/algorithms/AlgorithmTrainer.tsx`:
   - Pass `sessionId` (via `ensureSessionId()`) into `applyHintReview`.
   - Extend `LastResult` with `solveId?: number`, `algorithmId: string`, `outcome: "success" | "fail" | "revealed"`.
   - Render a **"Mark failed"** button (and `F` keyboard shortcut guarded by `isBlockedShortcutTarget`) in the `lastResult` card whenever `lastResult.outcome === "success" && lastResult.solveId !== undefined`. Clicking it calls `markAlgorithmAttemptFailed`, updates `lastResult.outcome = "fail"`, and shows a confirmation toast.
   - Keep timer strictly **single-phase** (`idle -> holding -> running`).

## Acceptance Criteria & Verification

- Verify `recordAlgorithmAttempt` uses `quality: 4` regardless of `isNewBest`.
- Verify `applyHintReview` creates a `Solve` row with `outcome: "revealed"` and `totalTimeMs: 0`.
- Verify `markAlgorithmAttemptFailed` updates both `Solve` and `Algorithm` SRS/`bestTimeMs`.
- Run `npm run test -- src/lib/algorithms/algorithm-training.test.ts src/pages/algorithms/AlgorithmTrainer.test.tsx`.