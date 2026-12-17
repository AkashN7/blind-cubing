# BlindCubing Statistics & Analytics — Implementation Plan

Source design document: `blind-cubing/design/stats-analytics-plan.md`  
Target architecture: Local-first React + TypeScript + Vite + Dexie (IndexedDB) + Zustand + Recharts + TanStack Table/Virtual.

This plan converts the analytics design doc into **21 self-contained Work Packages (WPs)** grouped across **5 sequential stages**. Each WP is scoped so a smaller-context model agent can complete it in one focused session without reading unrelated parts of the repository.

---

## 0. Locked Design Decisions (Stage 0 Record)

All open product and schema decisions are locked below. Do not re-litigate these inside individual WPs.

1. **Memo source of truth & reset/edit semantics**
   - `memoReviews` is authoritative for historical analytics (accuracy, retention, lapses, activity).
   - `MemoPair.progress` is authoritative for SRS schedule/status/due load.
   - Add `resetAt?: Partial<Record<MemoTrainingMode, number>>` on `MemoPair` and `wordSnapshot?: string` on `MemoReviewEvent`.
   - Resetting a pair's mode progress (`resetPairLearning`) or editing a memo word (`updateMemoWord` / CSV word change) updates `resetAt` **without deleting `memoReviews`**.
   - Memo analytics default to **"since reset"** (`event.timestamp >= (pair.resetAt?.[mode] ?? 0)`) and provide an explicit **"All history"** toggle on the Memo tab / pair drilldown.
2. **Algorithm correctness & SRS grading model**
   - Stop deriving SM-2 quality from `isNewBest`.
   - Timed unhinted attempts default to `outcome: "success"` and SM-2 `quality: 4` (keep `isNewBest` strictly for UI PB celebration).
   - Provide a lightweight **"Mark failed"** action on the last-attempt banner in `AlgorithmTrainer` that updates that `Solve` to `outcome: "fail"`, `quality: 2` and re-applies SM-2 failure from the pre-attempt snapshot.
   - Hint reveals (`applyHintReview` and `recordHintedAttempt`) must log a `Solve` row with `outcome: "revealed"`, `quality: 2`, `hintUsed: true` (`totalTimeMs: 0` when hint-only without timing) so review history is complete.
   - Legacy algorithm attempts without `outcome` must be labeled **Unassisted** (never "clean" implying correctness). Never display algorithm DNF metrics for legacy attempts lacking `outcome`.
3. **Algorithm timer scope**
   - **Single-phase only** (`recognitionMs` and `execMs` are **out of scope / deferred**).
4. **Capture scope**
   - **Included**:
     - Memo `elapsedMs`, `intervalBefore`, `scheduledIntervalDays`, `easeBefore`, `repetitionsBefore`, `statusBefore`, `subsetId`, `sessionId`, `orderIndex`, `answer` (stored locally for confusion analysis), and `wordSnapshot`.
     - Algorithm `outcome`, `quality`, `intervalBefore`, `easeBefore`, `repetitionsBefore`, `algorithmSnapshot`, and hint-only `Solve` logging.
     - New Dexie tables: `scrambleAttempts`, `cubieAttempts`, and `goals`.
   - **Explicitly Deferred / Out of Scope** (do **not** implement):
     - Timer `TrainingContext` snapshot, `SessionKind` (`practice | mock | competition | drill`), solve `tags`, `dnfReason`, and `inspectionMs`.
     - Algorithm two-phase `recognitionMs` / `execMs`.
     - Any §3/§5 analytics rows solely powered by those deferred fields (DNF causes, practice-vs-mock split, buffer/method historical context snapshots on timer solves, recognition-vs-execution split, inspection/hold-time loss).
5. **Memo pair identity**
   - **Ordered pairs only (`AB ≠ BA`)** everywhere (24×24 matrix, first/second-letter marginals, weak-spot tables, direction asymmetry).
6. **Legacy / old-data policy**
   - Never coerce missing fields (`elapsedMs`, `intervalBefore`, `outcome`, `answer`, etc.) to `0` or `"0%"`. Always render `"Not captured"` or `--` and exclude uncaptured rows from capture-dependent denominators.
7. **Core metric & display guardrails (§7)**
   - Never pool single-phase and multi-phase timer solves when decomposing memo/execution or comparing mode distributions.
   - Never pool memo directions (`pair-to-word` vs `word-to-pair`) when measuring retention or latency.
   - Never count reveals as correct; show typed-only retention and all-review accuracy separately.
   - Use "collection" for named `Session` folders and "sitting" for contiguous timestamp-gap bouts (never call a folder a "practice session").
   - Express rate changes in **percentage points** (e.g., `+6 pp`), not relative percent (`+50%`).
   - Enforce minimum sample-size thresholds centrally before showing percentiles, p99, retention buckets, "best hour", or projections.

---

## Execution Order & Dependency Graph

```text
Stage 1 (Schema & Capture — land first so real data starts accumulating)
  WP-1A (Dexie v10 + Types + Indexes)
    ├──► WP-1B (Memo Capture & Reset Epoch)
    ├──► WP-1C (Algorithm Outcome + Hint Logging)
    ├──► WP-1D (Scramble & Cubie Persistence)
    └──► WP-1E (Backup Round-Trip + Goals CRUD/Model)

Stage 2 (Pure Analytics Core — starts as soon as WP-1A types exist)
  WP-2A (Sample-Size Policy, Percentiles, Rolling Averages, Deltas)
  WP-2B (Global Filters, Custom Ranges, Compare Windows, URL & Saved Views)
    ├──► WP-2C (Range-Indexed Queries, Data Health & Overview Engine)
    ├──► WP-2D (Solves / Timer Analytics Engine)
    ├──► WP-2E (Memo Analytics Engine)
    ├──► WP-2F (Algorithm Analytics Engine)
    └──► WP-2G (Scramble Complexity, Scramble/Cubie Analytics & Goal Projections)

Stage 3 (Page Shell & Shared UI — depends on WP-2A, WP-2B, WP-2C)
  WP-3A (StatsPage Shell, Header, Filter Bar, URL Sync, Saved Views Menu)
  WP-3B (Shared Primitives, Chart/Table Toggle, Virtualized Table, CSV Export)

Stage 4 (Core Tab Rebuilds — parallelizable once Stage 2 + Stage 3 land)
  ├──► WP-4A (Overview Tab + Goals UI)          [depends on WP-2C, WP-3A, WP-3B]
  ├──► WP-4B (Solves / Timer Tab)               [depends on WP-2D, WP-3A, WP-3B]
  ├──► WP-4C (Memo Tab)                         [depends on WP-2E, WP-3A, WP-3B]
  └──► WP-4D (Algorithms Tab)                   [depends on WP-2F, WP-3A, WP-3B]

Stage 5 (Cross-Tab Polish, New Tabs & Advanced Analytics)
  ├──► WP-5A (Compare Mode, Accessibility & Performance Pass)  [depends on WP-4A..4D]
  ├──► WP-5B (Scramble & Cubie Tabs)                           [depends on WP-1D, WP-2G, WP-3A, WP-3B]
  └──► WP-5C (Advanced Analytics: Complexity, Curves, Sim)     [depends on WP-2G, WP-4A..4D]
```

**Global rules for every agent executing a WP:**
- Follow `AGENTS.md` (local-first, no server calls, preserve existing comments/docstrings, keep `totalTimeMs` raw without baking in `+2`).
- Run `npm run test -- <affected test files>` and `npm run lint` before finishing each WP; run `npm run build` for any WP touching `src/db/`, routing, or shared app types.

---

## Stage 1 — Schema, Capture & Backup Foundation

### WP-1A: Dexie v10 Schema, Types, Compound Indexes & Migration
- **Stage / Dependencies:** Stage 1 (no dependencies; unblocks WP-1B..1E and Stage 2).
- **Goal:** Add all new optional capture fields, new tables (`scrambleAttempts`, `cubieAttempts`, `goals`), compound indexes for range queries, and a non-destructive Dexie `version(10)` migration.
- **Files to Read First:**
  - `src/db/database.ts`
  - `src/db/database.test.ts`
  - `src/db/seed-data.ts`
  - `src/db/hooks.ts`
- **Files to Modify:**
  - `src/db/database.ts`
  - `src/db/seed-data.ts`
  - `src/db/hooks.ts`
  - `src/db/database.test.ts`
- **Detailed Specification:**
  1. In `src/db/database.ts`, update/add types:
     - `MemoPair`: add `resetAt?: Partial<Record<MemoTrainingMode, number>>`.
     - `MemoReviewEvent`: add optional fields `elapsedMs?: number`, `intervalBefore?: number`, `scheduledIntervalDays?: number`, `easeBefore?: number`, `repetitionsBefore?: number`, `statusBefore?: ReviewStatus`, `sessionId?: string`, `subsetId?: string`, `orderIndex?: number`, `answer?: string`, `wordSnapshot?: string`.
     - `AlgorithmAttemptOutcomeType = "success" | "fail" | "revealed"`.
     - `Solve`: add optional algorithm capture fields `outcome?: AlgorithmAttemptOutcomeType`, `quality?: number`, `intervalBefore?: number`, `easeBefore?: number`, `repetitionsBefore?: number`, `algorithmSnapshot?: string`. (Do **not** add `recognitionMs`, `execMs`, `context`, `sessionKind`, `tags`, `dnfReason`, or `inspectionMs`.)
     - New interfaces:
       - `ScrambleErrorType = "wrong_target" | "missed_flip" | "extra_flip" | "twist_direction" | "missed_twist" | "extra_twist" | "parity" | "invalid_cycle" | "invalid_input"`.
       - `ScrambleAttempt`: `{ id?: number; timestamp: number; scramble: string; method: BldMethod; buffers: { corner: string; edge: string; parityEdgeSwap: string }; edgesInput: string; cornersInput: string; flipsInput: string; twistsInput: string; result: { edges: boolean; corners: boolean; flips: boolean; twists: boolean; parity: boolean }; valid: boolean; errorTypes: ScrambleErrorType[]; elapsedMs?: number; solutionShown: boolean }`.
       - `CubieAttempt`: `{ id?: number; timestamp: number; mode: "edge" | "corner" | "both"; pieceType: PieceType; markedSticker: string; correctAnswer: string; userAnswer: string; correct: boolean; elapsedMs?: number }`.
       - `GoalMetric = "single" | "ao5" | "ao12" | "dnfRate" | "memoRetention" | "memoCoverage" | "algCoverage" | "weeklyMinutes"`.
       - `Goal`: `{ id: string; title: string; metric: GoalMetric; targetValue: number; targetDate?: number; createdAt: number; archivedAt?: number }`.
  2. On `BlindCubingDB`, declare `scrambleAttempts!: EntityTable<ScrambleAttempt, "id">`, `cubieAttempts!: EntityTable<CubieAttempt, "id">`, and `goals!: EntityTable<Goal, "id">`.
  3. Add `this.version(10).stores({...})` **without modifying versions 3–9**:
     - `memoPairs: "id, lastReviewed, nextReviewAt"`
     - `algorithms: "id, method, pieceType, buffer, target, status, lastReviewed, nextReviewAt"`
     - `solves: "++id, sessionId, trainerType, timestamp, correct, algorithmId, [trainerType+timestamp], [sessionId+timestamp], [algorithmId+timestamp]"`
     - `sessions: "id, trainerType, lastUsedAt"`
     - `subsets: "id, type, createdAt"`
     - `memoReviews: "++id, pairId, timestamp, mode, [mode+timestamp], [pairId+mode+timestamp]"`
     - `scrambleAttempts: "++id, timestamp, method, [method+timestamp]"`
     - `cubieAttempts: "++id, timestamp, pieceType, markedSticker, [pieceType+timestamp]"`
     - `goals: "id, metric, createdAt"`
     - `meta: "key"`
  4. In `src/db/seed-data.ts`: update `resetAllUserData` to clear `db.scrambleAttempts.clear()`, `db.cubieAttempts.clear()`, and `db.goals.clear()` inside the transaction.
  5. In `src/db/hooks.ts`: add `useScrambleAttempts()`, `useCubieAttempts()`, and `useGoals()` live-query hooks (ordered by `timestamp` / `createdAt`).
- **Acceptance Criteria & Verification:**
  - Add a migration test in `src/db/database.test.ts` that opens a DB at version 9, inserts sample `solves`, `memoPairs`, and `memoReviews`, upgrades to version 10, and verifies all rows survive intact and compound index `.where("[trainerType+timestamp]").between(...)` and `.where("[mode+timestamp]").between(...)` queries work.
  - Run `npm run test -- src/db/database.test.ts src/db/seed-data.test.ts` and `npm run build`.

---

### WP-1B: Memo Capture & Reset/Edit Epoch Write Path
- **Stage / Dependencies:** Stage 1; depends on `WP-1A`. Can run in parallel with WP-1C, WP-1D, WP-1E.
- **Goal:** Capture latency, pre-review SRS snapshot, subset/order metadata, typed `answer`, and `wordSnapshot` on every `MemoReviewEvent`, and stamp `resetAt` on `MemoPair` when resetting progress or editing a memo word.
- **Files to Read First:**
  - `src/db/database.ts` (Memo types)
  - `src/lib/memo/memo-progress.ts`
  - `src/lib/memo/memo-training.ts`
  - `src/pages/memo/MemoTrainer.tsx`
  - `src/pages/memo/MemoManager.tsx` (lines 95–265)
- **Files to Modify:**
  - `src/lib/memo/memo-progress.ts`
  - `src/lib/memo/memo-training.ts`
  - `src/pages/memo/MemoTrainer.tsx`
  - `src/pages/memo/MemoManager.tsx`
  - `src/lib/memo/memo-progress.test.ts`
  - `src/lib/memo/memo-training.test.ts`
  - `src/pages/memo/MemoTrainer.test.tsx`
- **Detailed Specification:**
  1. In `src/lib/memo/memo-progress.ts`:
     - Update `normalizeMemoPairRecord` to preserve valid `resetAt` (`pair-to-word` / `word-to-pair` finite timestamps).
     - Update `normalizeMemoReviewEvent` to preserve all new optional fields (`elapsedMs`, `intervalBefore`, `scheduledIntervalDays`, `easeBefore`, `repetitionsBefore`, `statusBefore`, `sessionId`, `subsetId`, `orderIndex`, `answer`, `wordSnapshot`) when valid, leaving absent fields `undefined`.
     - Add helper `withMemoResetAt(pair, modes, timestamp)` returning updated `resetAt` map.
  2. In `src/lib/memo/memo-training.ts`:
     - Extend `recordMemoReview` signature with optional 6th parameter `meta?: { elapsedMs?: number; subsetId?: string | null; sessionId?: string; orderIndex?: number; answer?: string }`.
     - Inside the transaction, read `progress = resolveMemoProgress(pair, mode)` **before** updating and snapshot onto `db.memoReviews.add({...})`:
       - `elapsedMs`: sanitized finite `>= 0` if provided
       - `intervalBefore: progress.interval`
       - `scheduledIntervalDays`: `(progress.lastReviewed !== undefined && progress.nextReviewAt !== undefined) ? (progress.nextReviewAt - progress.lastReviewed) / 86_400_000 : undefined`
       - `easeBefore: progress.easeFactor`
       - `repetitionsBefore: progress.repetitions`
       - `statusBefore: progress.status`
       - `subsetId: meta?.subsetId ?? undefined`
       - `sessionId: meta?.sessionId`
       - `orderIndex: meta?.orderIndex`
       - `answer: meta?.answer` (only for typed attempts; `undefined` on reveal)
       - `wordSnapshot: pair.word`
  3. In `src/pages/memo/MemoTrainer.tsx`:
     - Track `cardShownAtRef = useRef<number>(performance.now())` and reset it in the effect keyed by `[activePairId, sessionKey]`.
     - Maintain a stable ephemeral `trainerSessionIdRef = useRef(crypto.randomUUID())` (reset when `sessionKey` changes) and `reviewOrderRef = useRef(0)` (incremented per recorded review in the session).
     - Pass `{ elapsedMs: Math.round(performance.now() - cardShownAtRef.current), subsetId: activeSubsetId, sessionId: trainerSessionIdRef.current, orderIndex: reviewOrderRef.current, answer: source === "typed" ? normalizedAnswer : undefined }` into `recordMemoReview`.
     - Preserve all existing keyboard/reveal behaviors (`Enter` submits, `Tab` reveals, wrong answer stays on same pair, post-reveal correct advances without extra count).
  4. In `src/pages/memo/MemoManager.tsx`:
     - `updateMemoWord`: when `word !== pair.word`, also set `resetAt: withMemoResetAt(pair, ["pair-to-word", "word-to-pair"], Date.now())`.
     - `resetPairLearning`: also set `resetAt: withMemoResetAt(pair, [memoTrainingMode], Date.now())` without deleting `db.memoReviews`.
     - `handleCsvImport`: when `wordChanged`, set `resetAt: withMemoResetAt(existing, ["pair-to-word", "word-to-pair"], now)` on the imported row.
- **Acceptance Criteria & Verification:**
  - Verify `recordMemoReview` snapshots pre-review state and `wordSnapshot` accurately.
  - Verify resetting or editing a pair's word sets `resetAt` and does **not** delete `memoReviews`.
  - Run `npm run test -- src/lib/memo/memo-progress.test.ts src/lib/memo/memo-training.test.ts src/pages/memo/MemoTrainer.test.tsx`.

---

### WP-1C: Algorithm Capture, Correctness Model & Hint Event Logging
- **Stage / Dependencies:** Stage 1; depends on `WP-1A`. Can run in parallel with WP-1B, WP-1D, WP-1E.
- **Goal:** Replace "new best = quality 5" with explicit `outcome` + `quality` grading, snapshot pre-attempt state & `algorithmSnapshot`, log hint-only reviews as `Solve` rows, and add a quick "Mark failed" override on the last timed attempt. (Single-phase only.)
- **Files to Read First:**
  - `src/db/database.ts` (Algorithm & Solve types)
  - `src/lib/algorithms/algorithm-training.ts`
  - `src/lib/algorithms/algorithm-training.test.ts`
  - `src/pages/algorithms/AlgorithmTrainer.tsx`
  - `src/pages/algorithms/AlgorithmTrainer.test.tsx`
- **Files to Modify:**
  - `src/lib/algorithms/algorithm-training.ts`
  - `src/pages/algorithms/AlgorithmTrainer.tsx`
  - `src/lib/algorithms/algorithm-training.test.ts`
  - `src/pages/algorithms/AlgorithmTrainer.test.tsx`
- **Detailed Specification:**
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
- **Acceptance Criteria & Verification:**
  - Verify `recordAlgorithmAttempt` uses `quality: 4` regardless of `isNewBest`.
  - Verify `applyHintReview` creates a `Solve` row with `outcome: "revealed"` and `totalTimeMs: 0`.
  - Verify `markAlgorithmAttemptFailed` updates both `Solve` and `Algorithm` SRS/`bestTimeMs`.
  - Run `npm run test -- src/lib/algorithms/algorithm-training.test.ts src/pages/algorithms/AlgorithmTrainer.test.tsx`.

---

### WP-1D: Scramble & Cubie Attempt Persistence
- **Stage / Dependencies:** Stage 1; depends on `WP-1A`. Can run in parallel with WP-1B, WP-1C, WP-1E.
- **Goal:** Persist every verified Scramble Trainer attempt into `db.scrambleAttempts` and every Cubie Trainer answer check into `db.cubieAttempts`.
- **Files to Read First:**
  - `src/db/database.ts` (`ScrambleAttempt`, `CubieAttempt`)
  - `src/lib/verification/verifier.ts` (`VerificationResult`, `MemoSectionKey`)
  - `src/pages/scramble/ScrambleTrainer.tsx`
  - `src/pages/scramble/ScrambleTrainer.test.tsx`
  - `src/pages/cubie/CubieTrainer.tsx`
  - `src/pages/cubie/CubieTrainer.test.tsx`
- **Files to Create:**
  - `src/lib/cube/scramble-attempts.ts`
  - `src/lib/cube/cubie-attempts.ts`
- **Files to Modify:**
  - `src/pages/scramble/ScrambleTrainer.tsx`
  - `src/pages/cubie/CubieTrainer.tsx`
  - `src/pages/scramble/ScrambleTrainer.test.tsx`
  - `src/pages/cubie/CubieTrainer.test.tsx`
- **Detailed Specification:**
  1. Create `src/lib/cube/scramble-attempts.ts`:
     - Export `extractScrambleErrorTypes(verification: VerificationResult, target: ScrambleMemoTarget): ScrambleErrorType[]` mapping section failures and diagnostics (`wrong_target`, `missed_flip`, `extra_flip`, `twist_direction`, `missed_twist`, `extra_twist`, `parity`, `invalid_cycle`, `invalid_input`) deterministically from `verification.sections` and `verification.diagnostics`.
     - Export `recordScrambleAttempt(input): Promise<number | undefined>` writing to `db.scrambleAttempts`.
  2. In `src/pages/scramble/ScrambleTrainer.tsx`:
     - Track `scrambleShownAtRef = useRef<number>(performance.now())`, reset whenever `scramble` changes.
     - Track `lastRecordedSignatureRef = useRef<string | null>(null)` so repeatedly pressing Verify on unchanged inputs does not double-count the same submission.
     - Inside `verifyMemo()`, after `verifyMemoTarget(...)`, call `void recordScrambleAttempt(...)` (fire-and-forget with non-blocking `toast.error` on failure, never breaking synchronous UI feedback) passing `scramble`, `method`, `buffers: { corner: cornerBuffer, edge: edgeBuffer, parityEdgeSwap }`, raw inputs, per-section booleans (`edges`, `corners`, `flips`, `twists`, `parity: verification.sections.edges.valid`), `valid: verification.valid`, `errorTypes`, `elapsedMs: Math.round(performance.now() - scrambleShownAtRef.current)`, `solutionShown: showSolution`.
  3. Create `src/lib/cube/cubie-attempts.ts`:
     - Export `recordCubieAttempt(input: Omit<CubieAttempt, "id">): Promise<number | undefined>` writing to `db.cubieAttempts`.
  4. In `src/pages/cubie/CubieTrainer.tsx`:
     - Track `roundShownAtRef = useRef<number>(performance.now())`, reset in `startNewRound` and `handleModeChange`.
     - On both `"correct"` and `"wrong"` submission paths (not `"empty"`), call `void recordCubieAttempt({ timestamp: Date.now(), mode, pieceType: round.pieceType, markedSticker: round.markedSticker, correctAnswer: round.answer, userAnswer: answer, correct: answer === round.answer, elapsedMs: Math.round(performance.now() - roundShownAtRef.current) })`.
     - Update the informational footer text to remove `"This mode does not yet record scores or history."` and mention that attempts are recorded locally in Statistics.
- **Acceptance Criteria & Verification:**
  - Verify `extractScrambleErrorTypes` classifies missing flips, wrong twist direction, parity mismatch, and wrong targets cleanly.
  - Verify `ScrambleTrainer` saves one record per unique verification and `CubieTrainer` saves both wrong and correct checks with `elapsedMs`.
  - Run `npm run test -- src/pages/scramble/ScrambleTrainer.test.tsx src/pages/cubie/CubieTrainer.test.tsx`.

---

### WP-1E: Backup Export/Import Round-Trip & Goals Storage/Evaluation
- **Stage / Dependencies:** Stage 1; depends on `WP-1A`. Can run in parallel with WP-1B..1D.
- **Goal:** Ensure full JSON backup export/import round-trips `scrambleAttempts`, `cubieAttempts`, `goals`, and all new optional fields cleanly; implement pure Goals CRUD & evaluation helpers.
- **Files to Read First:**
  - `src/db/database.ts`
  - `src/pages/settings/SettingsPage.tsx` (lines 44–195)
  - `src/lib/memo/memo-progress.ts`
- **Files to Create:**
  - `src/lib/db/backup.ts`
  - `src/lib/db/backup.test.ts`
  - `src/lib/stats/goals.ts`
  - `src/lib/stats/goals.test.ts`
- **Files to Modify:**
  - `src/pages/settings/SettingsPage.tsx`
- **Detailed Specification:**
  1. Extract `exportLocalBackup()` and `importLocalBackup(rawJson)` into `src/lib/db/backup.ts` and call them from `SettingsPage.tsx`:
     - Export includes `memoPairs`, `algorithms`, `solves`, `sessions`, `subsets`, `memoReviews`, `scrambleAttempts`, `cubieAttempts`, `goals`, and `settings`.
     - Import handles legacy backup files that omit `scrambleAttempts`, `cubieAttempts`, or `goals` (clearing existing rows in those tables only if present in backup or resetting cleanly when `memoPairs`/`solves` are imported—document exact replace behavior: clear & bulkAdd `scrambleAttempts`/`cubieAttempts`/`goals` when present in `parsed`, and clear when missing only if full-replace backup; wait—be explicit: if `parsed.scrambleAttempts` array is provided, clear & bulkAdd; if omitted in a legacy backup, clear `db.scrambleAttempts` so partial/old backup restores don't leave stale orphaned data, OR preserve? Actually matching `memoReviews` pattern: clear `scrambleAttempts`/`cubieAttempts`/`goals` on full backup import and bulkAdd if present).
     - Validate/normalize `memoPairs` (`resetAt`), `memoReviews` (`normalizeMemoReviewEvent`), `solves`, `scrambleAttempts`, `cubieAttempts`, `goals`.
  2. Create `src/lib/stats/goals.ts`:
     - CRUD helpers: `createGoal(input)`, `updateGoal(id, patch)`, `deleteGoal(id)` operating on `db.goals`.
     - Pure evaluator `evaluateGoalProgress(goal, currentMetrics)`: computes `currentValue`, `progressRatio` (0–1, handling lower-is-better for `single`, `ao5`, `ao12`, `dnfRate` vs higher-is-better for `memoRetention`, `memoCoverage`, `algCoverage`, `weeklyMinutes`), `met: boolean`, and `remainingDelta`.
- **Acceptance Criteria & Verification:**
  - Test full backup export -> reset DB -> import round-trip preserving `scrambleAttempts`, `cubieAttempts`, `goals`, `MemoPair.resetAt`, `MemoReviewEvent.elapsedMs`/`answer`, and `Solve.outcome`.
  - Test `evaluateGoalProgress` for both lower-is-better and higher-is-better goal metrics.
  - Run `npm run test -- src/lib/db/backup.test.ts src/lib/stats/goals.test.ts`.

---

## Stage 2 — Analytics Core Engine (Pure Functions, No React)

### WP-2A: Sample-Size Policy, Percentiles, Rolling Averages & Delta Primitives
- **Stage / Dependencies:** Stage 2; depends on `WP-1A` types. Can run in parallel with WP-2B.
- **Goal:** Establish shared statistical primitives, WCA rolling metrics (`mo3`, `ao5`, `ao12`, `ao50`, `ao100`, best rolling averages), percentiles (`p10`–`p99`), IQR, CV, percentage-point deltas, and the central minimum-`n` policy.
- **Files to Read First:**
  - `src/lib/timer/solve-stats.ts`
  - `src/lib/timer/solve-stats.test.ts`
  - `src/lib/stats/format.ts`
- **Files to Create:**
  - `src/lib/stats/sample-size.ts`
  - `src/lib/stats/sample-size.test.ts`
- **Files to Modify:**
  - `src/lib/timer/solve-stats.ts`
  - `src/lib/timer/solve-stats.test.ts`
  - `src/lib/stats/format.ts`
- **Detailed Specification:**
  1. Create `src/lib/stats/sample-size.ts`:
     - Export constants: `MIN_PERCENTILES_N = 20`, `MIN_P99_N = 100`, `MIN_RETENTION_BUCKET_N = 30`, `MIN_TIME_OF_DAY_N = 20`, `MIN_PAIR_ATTEMPTS_DEFAULT = 3`, `MIN_ALG_ATTEMPTS_DEFAULT = 3`, `MIN_PROJECTION_N = 15`.
     - Export `checkSampleSize(actual: number, required: number): { sufficient: boolean; actual: number; required: number; message: string }`.
  2. Extend `src/lib/timer/solve-stats.ts`:
     - Add `calculateMeanOf3(solves: readonly number[]): number | null` (WCA: returns `null` if `< 3`; returns `Infinity` if any of last 3 is non-finite; else mean of last 3).
     - Add `calculateAo50(solves: readonly number[]): number | null`.
     - Add `calculateBestRollingAverage(effectiveTimes: readonly number[], count: number, mode?: "wca" | "mean"): { value: number; endIndex: number } | null` (ignores `Infinity` when scanning best finite rolling window; if all windows are `Infinity` and at least one window exists, returns `Infinity` at first index).
  3. Extend `src/lib/stats/format.ts`:
     - Add `percentile(values: readonly number[], p: number): number | null` (linear interpolation on sorted finite values, `p` in `0..100`).
     - Add `interquartileRange(values: readonly number[]): number | null` (`p75 - p25`).
     - Add `coefficientOfVariation(values: readonly number[]): number | null` (`standardDeviation / average`, guarded against `mean === 0` or `n < 2`).
     - Add `percentagePointChange(currentRate: number | null, previousRate: number | null): number | null` (returns `(currentRate - previousRate) * 100` in percentage points).
     - Add `formatPercentagePointDelta(points: number | null, digits = 1): string` (e.g. `"+6.0 pp"`, `"-3.2 pp"`, `"0.0 pp"`).
- **Acceptance Criteria & Verification:**
  - Unit tests cover `calculateMeanOf3` with DNF, `calculateAo50`, `calculateBestRollingAverage`, `percentile` (p10/p25/p50/p75/p90/p95/p99), `IQR`, `CV`, `percentagePointChange`, and `checkSampleSize`.
  - Run `npm run test -- src/lib/timer/solve-stats.test.ts src/lib/stats/sample-size.test.ts`.

---

### WP-2B: Global Filter Model, Custom Time Ranges, Compare Windows & Saved Views
- **Stage / Dependencies:** Stage 2; depends on `WP-1A` types. Can run in parallel with WP-2A.
- **Goal:** Support custom date ranges, compare-period windows, global cross-tab filter state, URL search-param serialization, and saved views persistence.
- **Files to Read First:**
  - `src/lib/stats/time-range.ts`
  - `src/lib/stats/time-range.test.ts`
  - `src/lib/stats/stats-filters.ts`
  - `src/lib/stats/stats-filters.test.ts`
- **Files to Create:**
  - `src/lib/stats/global-filters.ts`
  - `src/lib/stats/global-filters.test.ts`
- **Files to Modify:**
  - `src/lib/stats/time-range.ts`
  - `src/lib/stats/time-range.test.ts`
  - `src/lib/stats/stats-filters.ts`
  - `src/lib/stats/stats-filters.test.ts`
- **Detailed Specification:**
  1. Extend `src/lib/stats/time-range.ts`:
     - Extend `StatsRange = "all" | "7d" | "30d" | "90d" | "365d" | "week" | "ytd" | "custom"`.
     - Add `resolveTimeWindow(range: StatsRange, now?: number, custom?: { start?: number; end?: number }): TimeWindow | null`.
     - Add `resolveCompareWindow(primary: TimeWindow | null, mode: "previous" | "custom", customCompare?: { start?: number; end?: number }, now?: number): TimeWindow | null`.
     - Update `filterByRange`, `buildTimeBuckets` to accept `TimeWindow | StatsRange` cleanly without breaking existing callers.
  2. Create `src/lib/stats/global-filters.ts`:
     - Define `StatsTab = "overview" | "solves" | "memo" | "algorithms" | "scramble" | "cubie"`.
     - Define `StatsFilterState`:
       - `tab: StatsTab`
       - `subTab?: string`
       - `range: StatsRange`
       - `customStart?: number`
       - `customEnd?: number`
       - `compareEnabled: boolean`
       - `compareMode: "previous" | "custom"`
       - `compareStart?: number`
       - `compareEnd?: number`
       - `compareSessionId?: string`
       - `sessionId?: string`
       - `method?: BldMethod`
       - `pieceType?: PieceType`
       - `memoMode?: MemoTrainingMode`
       - `subsetId?: string`
       - `outcome?: "all" | "valid" | "dnf" | "plus2" | "correct" | "incorrect" | "revealed" | "unassisted" | "hinted" | "fail"`
       - `dayKey?: string` (`YYYY-MM-DD` from clickable calendar heatmap)
       - `weekday?: number` (`0..6` from clickable weekday bar)
       - `hour?: number` (`0..23` from clickable hour bar)
       - `pairId?: string` (clickable 24×24 cell)
       - `verifiedOnly: boolean`
       - `includePreReset: boolean`
     - Implement `parseStatsSearchParams(searchParams: URLSearchParams): StatsFilterState` and `serializeStatsSearchParams(state: StatsFilterState): URLSearchParams` (omitting defaults for clean URLs).
     - Implement Saved Views persistence under localStorage key `"blind-cubing-stats-views"` with `STARTER_SAVED_VIEWS` (`"Last 30 days"`, `"Memo weak spots"`, `"Stalled algorithms"`, `"This week"`), `loadSavedViews()`, `saveView(name, state)`, `deleteSavedView(id)`.
  3. Update `src/lib/stats/stats-filters.ts`: add `applyGlobalSolveFilters`, `applyGlobalMemoReviewFilters`, `applyGlobalAlgorithmFilters`, and `applyGlobalScrambleFilters` that apply `dayKey`, `weekday`, `hour`, `sessionId`, `method`, `pieceType`, `memoMode`, `subsetId`, `outcome`, `pairId`, `verifiedOnly` consistently while keeping all existing table filter helpers intact.
- **Acceptance Criteria & Verification:**
  - Verify URL serialization round-trips every field and omits default values.
  - Verify `"week"`, `"ytd"`, `"custom"`, and compare window math at fixed `now` timestamps (including timezone-safe day boundaries).
  - Run `npm run test -- src/lib/stats/time-range.test.ts src/lib/stats/global-filters.test.ts src/lib/stats/stats-filters.test.ts`.

---

### WP-2C: Range-Indexed Queries, Data Health & Overview Engine
- **Stage / Dependencies:** Stage 2; depends on `WP-1A`, `WP-2A`, `WP-2B`.
- **Goal:** Replace full-table unconditional loads with compound-index range queries, compute data health diagnostics across all tables, and build the Overview analytics engine ("What changed", "Focus next", calendar heatmap, readiness, training mix, PBs/milestones).
- **Files to Read First:**
  - `src/db/database.ts`
  - `src/lib/stats/overview.ts`
  - `src/lib/stats/overview.test.ts`
  - `src/lib/stats/time-range.ts`
  - `src/lib/stats/global-filters.ts`
- **Files to Create:**
  - `src/lib/stats/queries.ts`
  - `src/lib/stats/data-health.ts`
  - `src/lib/stats/data-health.test.ts`
- **Files to Modify:**
  - `src/lib/stats/overview.ts`
  - `src/lib/stats/overview.test.ts`
- **Detailed Specification:**
  1. Create `src/lib/stats/queries.ts`:
     - Export `fetchStatsDataForWindows(primaryWindow: TimeWindow | null, compareWindow: TimeWindow | null)`:
       - When `primaryWindow` is bounded and `compareWindow` is bounded, compute the minimal enclosing `[minStart, maxEnd]` (or two indexed queries) using `[trainerType+timestamp]` on `db.solves`, `[mode+timestamp]` or `timestamp` on `db.memoReviews`, and `timestamp` on `db.scrambleAttempts` / `db.cubieAttempts`.
       - Always load lightweight reference tables (`sessions`, `subsets`, `memoPairs`, `algorithms`, `goals`).
     - Export `useStatsData(filters: StatsFilterState)` wrapping `useLiveQuery`.
  2. Create `src/lib/stats/data-health.ts`:
     - Export `analyzeDataHealth(data, now)`:
       - Timer: count of single-phase vs multi-phase solves, multi-phase solves missing valid splits, solves referencing missing `sessionId`.
       - Memo: count of pairs with `resetAt` edits, duplicate `word` strings across pairs, orphan `memoReviews` missing a `memoPairs` entry, pairs where `progress.correctCount + incorrectCount` diverges from post-reset `memoReviews` count.
       - Algorithms: attempts referencing deleted/missing `algorithmId`, count of `invalid` / `unverified` 3-Style algorithms, legacy attempts missing `outcome` (so pass/fail retention is partial).
       - Returns structured `DataHealthIssue[]` (`severity: "info" | "warning"`, `module`, `title`, `detail`, `count`).
  3. Extend `src/lib/stats/overview.ts`:
     - Keep `buildTrainingActivity` backward-compatible, plus add:
       - `buildOverviewHeroMetrics(data, primaryWindow, compareWindow, now)`: valid solves, median time, DNF rate, memo share (multi-phase only), due reviews (memo + algorithm), practice minutes (timer + algorithm + captured memo latency; annotate if memo latency is partially uncaptured).
       - `buildCalendarHeatmap(data, months = 6, now)`: daily buckets (`dayKey`, `total`, `timer`, `memo`, `algorithm`, `scramble`, `cubie`, `minutes`, `level: 0..4`).
       - `buildWhatChangedInsights(data, primaryWindow, compareWindow, now)`: 2–3 ranked plain-language insight cards with metric name, delta (percentage points for rates, duration/percent for times), `n` in both periods, and low-`n` caveat when below `sample-size.ts` thresholds.
       - `buildFocusNextItems(data, now)`: prioritized actionable items (due memo pairs count, top recency-weighted weak pairs, stalled/due algorithms, uncovered targets) with deep-link routes.
       - `buildDueReadinessSummary(memoPairs, algorithms, now)`: due now, overdue (`> 24h`), next 7 days, next 14 days split by Memo vs Algorithms.
       - `buildMilestonesAndStreaks(timerSolves, memoReviews, algorithmAttempts, now)`: active days, current/longest training streak, single/ao5/ao12/ao50/ao100/mo3 PBs with dates.
- **Acceptance Criteria & Verification:**
  - Verify `analyzeDataHealth` catches orphan IDs, duplicate memo words, reset divergence, unverified algs, and missing splits.
  - Verify `buildWhatChangedInsights` uses percentage points for DNF/retention deltas and respects minimum `n`.
  - Run `npm run test -- src/lib/stats/data-health.test.ts src/lib/stats/overview.test.ts`.

---

### WP-2D: Solves (Timer) Analytics Engine Extensions
- **Stage / Dependencies:** Stage 2; depends on `WP-1A`, `WP-2A`, `WP-2B`. Can run in parallel with WP-2C, WP-2E, WP-2F, WP-2G.
- **Goal:** Implement all non-deferred Solves analytics: percentiles (`p10`–`p99`), IQR, CV, tail loss, blow-up rate, DNF streaks & clean-round probability, `mo3`/`ao50`/`ao100` progression + PB markers, multi-phase memo/exec decomposition & correlation, sitting dynamics (gap-based), time-of-day/weekday, and PB milestones.
- **Files to Read First:**
  - `src/lib/stats/timer-analytics.ts`
  - `src/lib/stats/timer-analytics.test.ts`
  - `src/lib/timer/solve-stats.ts`
  - `src/lib/stats/sample-size.ts`
- **Files to Modify:**
  - `src/lib/stats/timer-analytics.ts`
  - `src/lib/stats/timer-analytics.test.ts`
- **Detailed Specification:**
  1. Preserve existing exports (`classifyTimerMode`, `summarizeTimerMode`, `buildTimerAttemptSeries`, `buildTimerSplitSeries`, `buildTimerDistribution`, `buildTimerActivity`, `summarizeTimerSessions`, `buildTimerSolveRows`) and extend/add:
     - `buildTimerAttemptSeries`: add `mo3Ms`, `ao50Ms`, `ao100Ms`, `rollingMedianMs`, `rollingP25Ms`, `rollingP75Ms`, and `isSinglePb`, `isAo5Pb`, `isAo12Pb` marker flags (computed **before** downsampling so PB markers are never lost!).
     - `summarizeTimerRisk(solves, mode?)`: returns `p10Ms`, `p25Ms`, `p50Ms`, `p75Ms`, `p90Ms`, `p95Ms`, `p99Ms` (each guarded by `checkSampleSize` from `sample-size.ts`), `iqrMs`, `cv`, `p90ToP50Ratio`, `blowUpThresholdMs` (`1.5 * median`), `blowUpRate`, `tailLossMs` (`mean - median`), `currentDnfFreeStreak`, `bestDnfFreeStreak`, `cleanRoundProbability` (`(1 - dnfRate) ** 3`), `maxDnfCluster`.
     - `summarizeMemoExecDecomposition(solves)` (**strictly** filters `classifyTimerMode(s) === "multi"` with valid splits): memo & exec medians/p90/IQR/CV, memo-share median & trend slope, Pearson `r` correlation between memo and exec, scatter points `{ index, solveId, timestamp, memoTimeMs, execTimeMs, dnf, penalty }`.
     - `groupTimerSittings(solves, gapMs = 45 * 60 * 1000)`: groups chronological solves into contiguous `SittingSummary[]` (`sittingIndex`, `startedAt`, `endedAt`, `solveCount`, `validCount`, `dnfCount`, `medianMs`, `bestMs`, `gapBeforeMs`).
     - `analyzeSittingDynamics(solves, gapMs)`: warm-up curve by solve index inside sitting (`1..N`, median & DNF rate at each index), fatigue slope (median change per solve after index 3), optimal sitting length summary, time since last sitting.
     - `analyzeTimerTimeOfDay(solves)`: buckets by local hour (`0..23`) and weekday (`0..6`) with `count`, `validCount`, `medianMs`, `dnfRate`, and `bestHour` guarded by `MIN_TIME_OF_DAY_N`.
     - `buildTimerMilestones(solves)`: PB history table for single, `mo3`, `ao5`, `ao12`, `ao50`, `ao100` (value, date, solves since last PB, days since last PB), plus first sub-X milestone milestones (e.g., first sub-120s, sub-90s, sub-60s, sub-45s, sub-30s).
- **Acceptance Criteria & Verification:**
  - Verify single-phase and multi-phase solves are never pooled in `summarizeMemoExecDecomposition`.
  - Verify `groupTimerSittings` splits on `> 45 min` gaps and computes warm-up indices accurately.
  - Verify `p99` is `null`/guarded when `n < 100` and `p10..p95` when `n < 20`.
  - Run `npm run test -- src/lib/stats/timer-analytics.test.ts`.

---

### WP-2E: Memo Analytics Engine Extensions
- **Stage / Dependencies:** Stage 2; depends on `WP-1A`, `WP-2A`, `WP-2B`. Can run in parallel with WP-2C, WP-2D, WP-2F, WP-2G.
- **Goal:** Rebuild memo analytics around authoritative `memoReviews` history (filtered by `resetAt` by default, with `allHistory` toggle), strict direction separation (`pair-to-word` vs `word-to-pair`), ordered `AB ≠ BA` 24×24 matrix, recency-weighted leech scoring, and capture-dependent interval/latency/lapse/confusion selectors.
- **Files to Read First:**
  - `src/lib/stats/memo-analytics.ts`
  - `src/lib/stats/memo-analytics.test.ts`
  - `src/lib/memo/memo-progress.ts`
  - `src/lib/cube/speffz.ts`
- **Files to Modify:**
  - `src/lib/stats/memo-analytics.ts`
  - `src/lib/stats/memo-analytics.test.ts`
- **Detailed Specification:**
  1. Add `filterMemoEventsByResetEpoch(events, pairs, mode, includePreReset)`:
     - When `includePreReset` is `false` (default), filter out events where `event.timestamp < (pair.resetAt?.[memoReviewMode(event)] ?? 0)`.
     - Always isolate by `mode` (`"pair-to-word"` or `"word-to-pair"` — never pool directions for retention or latency!).
  2. Extend/add pure selectors:
     - `summarizeTrueVsAssistedRetention(events, mode)`: separates `typedOnlyAccuracy` (`source === "typed"`), `allReviewAccuracy`, `revealCount`, `revealRate`, `typedAttempts`, `totalAttempts`.
     - `buildMemoDueForecast(pairs, mode, now, days = 14 | 30)`: overdue age buckets (`<1d`, `1-3d`, `3-7d`, `7d+`), daily forecast for 7/14/30 days, and `backlogVsCapacity` (overdue + 7d due vs recent 14d daily review throughput).
     - `buildMemoPairMatrix(pairs, events, mode, now)`: **ordered 24×24 matrix** (`SPEFFZ_LETTERS` A–X × A–X, excluding same-letter diagonal marked `sameLetter: true`), returning per-cell `{ pairId, exists, attempts, typedAccuracy, allAccuracy, dueNow, medianElapsedMs, leechScore }` plus `firstLetterMarginals[24]` and `secondLetterMarginals[24]`.
     - `buildMemoDirectionAsymmetry(pairs, events, minAttempts = 3)`: per ordered `pairId`, compares `pair-to-word` vs `word-to-pair` typed accuracy and median latency, returning `accuracyGapPoints` and `latencyGapMs`.
     - `rankWeakMemoPairs(pairs, events, mode, now, options = { minAttempts: 3 })`: recency-weighted leech score (exponential time decay e.g. half-life 14 days on misses/reveals + overdue factor + current status weight; excludes pairs below `minAttempts`) and `findMostImprovedPairs` (comparing recent window vs prior window accuracy/latency).
     - Capture-dependent selectors (only include events where the captured field is defined; expose `capturedCount` / `totalCount` coverage):
       - `buildRetentionByInterval(events, mode)`: buckets by `intervalBefore` (`New (0d)`, `<1d`, `1–6d`, `7–20d`, `21d+ Mature`), guarded by `MIN_RETENTION_BUCKET_N`.
       - `summarizeMemoLatencyAndEfficiency(events, mode)`: `medianElapsedMs`, `p90ElapsedMs`, `correctPerMinute`, speed-accuracy quadrants per pair (`fast-accurate`, `slow-accurate`, `fast-inaccurate`, `slow-inaccurate`).
       - `analyzeMemoLapsesAndAdherence(events, mode)`: lapse rate (miss when `intervalBefore >= 1`), late-review penalty (`actualIntervalDays > scheduledIntervalDays`), recovery rate after failure.
       - `analyzeMemoSittingFatigue(events, mode)`: accuracy & median latency by `orderIndex` (or 15-min gap sitting index) and time-of-day.
       - `buildMemoReviewRows(events, pairMap, sessionMap)`: full log rows with `elapsedMs ?? null`, `intervalBefore ?? null`, `wordSnapshot ?? null`, `answer ?? null` (UI renders `"Not captured"` when `null`).
- **Acceptance Criteria & Verification:**
  - Verify `resetAt` filtering hides pre-reset events when `includePreReset = false` and shows them when `true`.
  - Verify `pair-to-word` and `word-to-pair` are never pooled in retention or latency summaries.
  - Verify 24×24 matrix preserves ordered identity (`AB` distinct from `BA`).
  - Run `npm run test -- src/lib/stats/memo-analytics.test.ts`.

---

### WP-2F: Algorithm Analytics Engine Extensions
- **Stage / Dependencies:** Stage 2; depends on `WP-1A`, `WP-2A`, `WP-2B`. Can run in parallel with WP-2C, WP-2D, WP-2E, WP-2G.
- **Goal:** Implement coverage matrices, `verifiedOnly` filtering, unassisted-vs-hinted speed/CV/distribution, stagnation detection, weak-spot ranking, move-count complexity per move, and capture-dependent `outcome` pass/fail retention. (Strictly single-phase; no `recognitionMs`/`execMs`, no legacy algorithm DNF.)
- **Files to Read First:**
  - `src/lib/stats/algorithm-analytics.ts`
  - `src/lib/stats/algorithm-analytics.test.ts`
  - `src/lib/algorithms/algorithm-notation.ts`
  - `src/lib/algorithms/algorithm-verification-state.ts`
  - `src/lib/training/possible-pairs.ts`
- **Files to Modify:**
  - `src/lib/stats/algorithm-analytics.ts`
  - `src/lib/stats/algorithm-analytics.test.ts`
- **Detailed Specification:**
  1. Preserve existing exports (renaming/clarifying any "clean" terminology in new fields to `unassisted` where `outcome` is unknown) and extend:
     - `buildAlgorithmCoverageMatrix(algorithms, settingsContext)`: groups by `(method, pieceType, buffer)` and computes expected valid targets (for 3-Style via `getPossiblePairLetters` / target rules), present count, learned (`status !== "new"`), mastered, verified valid/invalid/unverified, and explicit list of `uncoveredTargets`.
     - `summarizeAlgorithmAttemptsV2(attempts, options = { verifiedOnly: false })`:
       - Separates `unassisted` (`!attempt.hintUsed && attempt.outcome !== "fail" && attempt.outcome !== "revealed"`) from `hinted` (`attempt.hintUsed || attempt.outcome === "revealed"`).
       - Computes `capturedOutcomeCount`: only on attempts where `attempt.outcome !== undefined`, compute `passCount`, `failCount`, `revealedCount`, `trueRetention` (`pass / (pass + fail + revealed)`). Never treat legacy attempts as having 0 DNFs/fails.
       - Computes `medianMs`, `p90Ms`, `bestMs`, `cv`, `unassistedMedianMs`.
     - `buildAlgorithmPerformanceRowsV2(algorithms, attempts, now)`: adds `p90Ms`, `cv`, `moveCount` (via `tokenizeAlgorithmNotation(alg.algorithm).length`), `timePerMoveMs`, `attemptsSincePb`, `trendSlopeMsPerAttempt` (linear regression over recent attempts), `stalled` flag (`attempts >= 8 && attemptsSincePb >= 5 && slope >= 0`), `weakSpotScore` (composite of hint rate, p90 latency, CV, overdue days, invalid/unverified penalty; guarded by `MIN_ALG_ATTEMPTS_DEFAULT`), and `capturedPassRate` (`null` if no `outcome` rows).
     - `buildAlgorithmDrillRecommendations(performanceRows, now, limit = 10)`: prioritizes due + stalled + weak + unverified-valid items.
     - `buildAlgorithmDistribution(attempts, binCount = 10)` and `compareAlgorithmMethodsAndBuffers(algorithms, attempts)`.
     - `buildAlgorithmRetentionByInterval(attempts)`: uses `attempt.outcome` + `attempt.intervalBefore` (only on rows where both are captured, guarded by `MIN_RETENTION_BUCKET_N`).
- **Acceptance Criteria & Verification:**
  - Verify legacy rows without `outcome` yield `capturedOutcomeCount = 0` and `trueRetention = null` (never `100%` or `0%` fail rate).
  - Verify `stalled` detection and `timePerMoveMs` calculation.
  - Run `npm run test -- src/lib/stats/algorithm-analytics.test.ts`.

---

### WP-2G: Scramble Complexity, Scramble/Cubie Analytics & Goal Projections
- **Stage / Dependencies:** Stage 2; depends on `WP-1A`, `WP-2A`, `WP-2B`. Can run in parallel with WP-2C..2F.
- **Goal:** Build the scramble-complexity analyzer (with memoization), Scramble & Cubie analytics selectors, and Goal pace/projection range calculator.
- **Files to Read First:**
  - `src/lib/cube/scramble-trainer.ts`
  - `src/lib/cube/cycle-tracer.ts`
  - `src/lib/stats/goals.ts` (from WP-1E)
  - `src/stores/settings-store.ts`
- **Files to Create:**
  - `src/lib/stats/scramble-complexity.ts`
  - `src/lib/stats/scramble-complexity.test.ts`
  - `src/lib/stats/scramble-analytics.ts`
  - `src/lib/stats/scramble-analytics.test.ts`
  - `src/lib/stats/cubie-analytics.ts`
  - `src/lib/stats/cubie-analytics.test.ts`
- **Files to Modify:**
  - `src/lib/stats/goals.ts`
  - `src/lib/stats/goals.test.ts`
- **Detailed Specification:**
  1. Create `src/lib/stats/scramble-complexity.ts`:
     - Define `ScrambleComplexityMetrics`: `{ totalTargets: number; edgeTargets: number; cornerTargets: number; edgeCycles: number; cornerCycles: number; edgeBreakIns: number; cornerBreakIns: number; edgeFlips: number; cornerTwists: number; parity: boolean; complexityScore: number; bucket: "light" | "standard" | "heavy" }`.
     - Implement async `analyzeScrambleComplexity(scramble, method, buffers)` using `buildExpectedLettersFromScramble` with an in-memory `Map<string, ScrambleComplexityMetrics>` cache keyed by `${scramble}|${method}|${corner}|${edge}|${parityEdgeSwap}`.
     - Implement `analyzeSolvesComplexityBatch(solves, context, options?: { chunkSize?: number; onProgress?: (done, total) => void })` yielding `Map<number, ScrambleComplexityMetrics>` plus `summarizeScrambleAdjustedSolves(solves, complexityMap)` (`timePerTargetMs`, `medianByComplexityBucket`, `dnfRateByComplexityBucket`, `adjustedSeries`).
  2. Create `src/lib/stats/scramble-analytics.ts`:
     - `summarizeScrambleAttempts(attempts)`: overall valid accuracy, `solutionShownRate`, `medianElapsedMs`, `p90ElapsedMs`, section accuracy (`edges`, `corners`, `flips`, `twists`, `parity`), `errorTaxonomyCounts`, `methodAndBufferBreakdown`, and correlation summary vs timer DNF rate.
  3. Create `src/lib/stats/cubie-analytics.ts`:
     - `summarizeCubieAttempts(attempts)`: overall accuracy, edge vs corner accuracy & median latency, per-letter (`A–X`) stats (`attempts`, `accuracy`, `medianElapsedMs`), 24×24 confusion matrix (`userAnswer` × `correctAnswer`), and `recommendWeakCubieLetters(letterStats, minAttempts = 3)`.
  4. Extend `src/lib/stats/goals.ts`:
     - Add `projectGoalCompletion(goal, timeSeriesPoints)`: computes recent slope using rolling medians over valid points (`>= MIN_PROJECTION_N`) and returns `{ status: "insufficient_data" | "achieved" | "on_track" | "stalled" | "regressing"; optimisticMsOrDays?: number; medianMsOrDays?: number; conservativeMsOrDays?: number; note: string }` — always a **range** at current pace, never a single false-precision date.
- **Acceptance Criteria & Verification:**
  - Test `analyzeScrambleComplexity` on known scrambles (verifying parity, flips, twists, break-ins, cache hit).
  - Test `scramble-analytics.ts` error taxonomy & section rates, `cubie-analytics.ts` 24×24 confusion matrix, and `projectGoalCompletion` guard when `n < 15`.
  - Run `npm run test -- src/lib/stats/scramble-complexity.test.ts src/lib/stats/scramble-analytics.test.ts src/lib/stats/cubie-analytics.test.ts src/lib/stats/goals.test.ts`.

---

## Stage 3 — Page Shell & Shared UI Primitives

### WP-3A: StatsPage Shell, Header, Global Filter Bar, URL Sync & Saved Views
- **Stage / Dependencies:** Stage 3; depends on `WP-2B`, `WP-2C`.
- **Goal:** Rebuild `StatsPage.tsx` with URL-synced global filters, custom date range picker, compare toggle, Saved Views menu, removable active filter chips, and the 6-tab navigation shell (`Overview`, `Solves`, `Memo`, `Algorithms`, `Scramble`, `Cubie`).
- **Files to Read First:**
  - `src/pages/stats/StatsPage.tsx`
  - `src/pages/stats/stats-data.ts`
  - `src/lib/stats/global-filters.ts`
  - `src/lib/stats/queries.ts`
- **Files to Create:**
  - `src/pages/stats/StatsFilterBar.tsx`
  - `src/pages/stats/SavedViewsMenu.tsx`
- **Files to Modify:**
  - `src/pages/stats/StatsPage.tsx`
  - `src/pages/stats/stats-data.ts`
- **Detailed Specification:**
  1. Update `src/pages/stats/stats-data.ts`: expand `StatsData` to include `scrambleAttempts`, `cubieAttempts`, `goals`, `subsets`, `primaryWindow`, `compareWindow`, and `dataHealth`.
  2. Create `src/pages/stats/StatsFilterBar.tsx`:
     - Preset range select (`All time`, `Last 7 days`, `Last 30 days`, `Last 90 days`, `Last 365 days`, `This week`, `Since Jan 1`, `Custom`). When `Custom` is selected, show inline `start`/`end` `<input type="date">` controls.
     - Compare toggle + compare mode select (`Previous period` / `Custom range` / `Collection`).
     - Collapsible Filter Drawer with global selectors: Collection (`sessionId`), Method (`op`/`m2`/`3style`), Piece Type (`corner`/`edge`), Memo Direction (`pair-to-word`/`word-to-pair`), Subset (`subsetId`), Outcome, `Verified only` switch, `Include pre-reset memo` switch.
     - Removable active filter chips (including cross-filter chips set by clicking heatmap `dayKey`, `weekday`, `hour`, or `pairId`!).
  3. Create `src/pages/stats/SavedViewsMenu.tsx`: dropdown/popover to apply starter or user-saved views, save current `StatsFilterState` under a custom name, and delete custom views.
  4. Update `src/pages/stats/StatsPage.tsx`:
     - Wire `useSearchParams` (`react-router`) <-> `parseStatsSearchParams` / `serializeStatsSearchParams`.
     - Replace `"Timer"` tab label with `"Solves"` (`value="solves"`), add `"Scramble"` and `"Cubie"` tabs (kept lightweight until WP-5B fills them, showing `"Collecting data"` / placeholder until WP-5B).
     - Pass `filters` and `onUpdateFilters` down to all tabs so clicking any chart element updates the URL and cross-filters immediately.
- **Acceptance Criteria & Verification:**
  - Verify changing range, tab, or filter updates URL search params and survives back/forward navigation.
  - Run `npm run test -- src/pages/stats/StatsPage.test.tsx` (updating existing tab-label expectations from `"Timer"` to `"Solves"`).

---

### WP-3B: Shared Stats UI Primitives, Virtualized Table, Chart/Table Toggle & CSV Export
- **Stage / Dependencies:** Stage 3; depends on `WP-2A`. Can run in parallel with WP-3A.
- **Goal:** Upgrade shared stats components with plain-language metric tooltips, percentage-point delta formatting, Chart/Table toggle, sample-size insufficient states, empty states with trainer action links, Data Health banner, virtualized `StatsDataTable`, and filtered CSV export.
- **Files to Read First:**
  - `src/pages/stats/StatsUi.tsx`
  - `src/pages/stats/StatsDataTable.tsx`
  - `src/pages/stats/StatsCharts.tsx`
  - `src/lib/stats/sample-size.ts`
- **Files to Create:**
  - `src/lib/stats/csv-export.ts`
  - `src/lib/stats/csv-export.test.ts`
  - `src/pages/stats/StatsDataTable.test.tsx`
  - `src/pages/stats/StatsUi.test.tsx`
- **Files to Modify:**
  - `src/pages/stats/StatsUi.tsx`
  - `src/pages/stats/StatsDataTable.tsx`
- **Detailed Specification:**
  1. Create `src/lib/stats/csv-export.ts`: `exportRowsToCsv(filename, columns, rows)` using `papaparse` (`Papa.unparse`) + safe CSV formula-injection neutralization and browser download helper.
  2. Extend `src/pages/stats/StatsUi.tsx`:
     - `MetricCard`: support `deltaFormat?: "percent" | "pp" | "count"` (using `formatPercentagePointDelta` for rates), `sampleCount?: number` (`n=...` badge), and `tooltip?: string` (accessible Radix `HoverCard` or focusable info button with plain-language definition—include shared `METRIC_TOOLTIPS` dictionary for `ao5`, `ao12`, `ao50`, `ao100`, `mo3`, `p90`, `iqr`, `cv`, `trueRetention`, `matureRetention`, `hintRate`, `cleanRoundProb`, `tailLoss`).
     - `InsightCard`: renders "What changed" headline, delta badge, `n` counts (`current` vs `previous`), and confidence caveat.
     - `ChartCard`: add optional `tableData?: { columns: { header: string; accessor: (row) => string }[]; rows: unknown[] }`, `sampleCount?: number`, and `minSample?: { actual: number; required: number }`. Renders a **"Chart | Table"** segmented toggle when `tableData` is provided, an `n` badge in the header, and an inline "Not enough data yet (need ≥ X, currently Y)" state when `minSample` is unmet.
     - `EmptyStateWithTrainerLink`: renders empty message + `<Link>` button to the target trainer (`/timer`, `/memo/train`, `/algorithms/train`, `/scramble-trainer`, `/cubie-trainer`).
     - `DataHealthBanner`: collapsible banner listing `DataHealthIssue[]` warnings/info.
  3. Upgrade `src/pages/stats/StatsDataTable.tsx`:
     - Add `@tanstack/react-virtual` (`useVirtualizer`) on the scroll container (`rowHeight = 40px`, `overscan = 10`) so 5,000+ rows render only visible DOM rows while keeping sticky headers and sorting working smoothly.
     - Add optional `exportConfig?: { filename: string; columns: CsvColumn<TData>[] }` rendering an **"Export CSV"** button in the toolbar using `exportRowsToCsv`.
     - Add optional `onRowClick?: (row: TData) => void` for log drilldowns.
- **Acceptance Criteria & Verification:**
  - Test `StatsDataTable` virtualizes large datasets (e.g., 1,000 rows renders far fewer than 1,000 `<tr>` nodes) and exports filtered rows to CSV.
  - Test `ChartCard` switches cleanly between chart view and accessible table view, and shows sample-size guard when `actual < required`.
  - Run `npm run test -- src/lib/stats/csv-export.test.ts src/pages/stats/StatsDataTable.test.tsx src/pages/stats/StatsUi.test.tsx`.

---

## Stage 4 — Core Tab Rebuilds (Parallelizable Across Agents)

### WP-4A: Overview Tab Rebuild + Goals Strip
- **Stage / Dependencies:** Stage 4; depends on `WP-2C`, `WP-3A`, `WP-3B`, `WP-1E`. Can run in parallel with WP-4B, WP-4C, WP-4D.
- **Goal:** Rebuild `OverviewTab.tsx` as the decision cockpit ("What changed and what should I do next?") without duplicating detailed tab charts.
- **Files to Read First:**
  - `src/pages/stats/OverviewTab.tsx`
  - `src/lib/stats/overview.ts`
  - `src/lib/stats/data-health.ts`
  - `src/lib/stats/goals.ts`
  - `src/pages/stats/StatsUi.tsx`
  - `src/pages/stats/StatsCharts.tsx`
- **Files to Create:**
  - `src/pages/stats/GoalsPanel.tsx`
  - `src/pages/stats/OverviewTab.test.tsx`
- **Files to Modify:**
  - `src/pages/stats/OverviewTab.tsx`
- **Detailed Specification:**
  1. Hero row (6 `MetricCard`s with `n` and tooltips): Valid solves, Median time, DNF rate (`pp` delta), Memo share (multi-phase only), Due reviews (memo + alg), Practice minutes (with annotation if memo latency is uncaptured on older rows).
  2. **"What changed" insight strip**: 2–3 `InsightCard`s from `buildWhatChangedInsights`.
  3. **Training Calendar Heatmap**: interactive grid of daily squares (last ~26 weeks); clicking a day toggles `filters.dayKey` filter chip; includes Legend + "Table" toggle.
  4. **"Focus next" action card**: due pairs, top weak pairs, stalled algorithms, uncovered targets, each with one-click `<Link>` to the trainer or target tab.
  5. **PBs & Milestones strip** + **GoalsPanel** (`src/pages/stats/GoalsPanel.tsx`): displays active goals with progress bars & status badges + "Add goal" / edit / delete dialog writing to `db.goals`.
  6. **Training Mix over time**: stacked bar chart (`ChartCard` with Table toggle) + collapsible `DataHealthBanner`.
- **Acceptance Criteria & Verification:**
  - Verify clicking a calendar heatmap cell sets `dayKey` in `filters`.
  - Verify creating/deleting a Goal persists to `db.goals` and updates progress.
  - Run `npm run test -- src/pages/stats/OverviewTab.test.tsx`.

---

### WP-4B: Solves (Timer) Tab Rebuild
- **Stage / Dependencies:** Stage 4; depends on `WP-2D`, `WP-3A`, `WP-3B`. Can run in parallel with WP-4A, WP-4C, WP-4D.
- **Goal:** Rebuild `TimerTab.tsx` as the **Solves** tab with 6 sub-tabs: **Log**, **Progression**, **Risk & consistency**, **Memo vs execution**, **Sittings**, and **Collections**.
- **Files to Read First:**
  - `src/pages/stats/TimerTab.tsx`
  - `src/lib/stats/timer-analytics.ts`
  - `src/pages/timer/TimerSolveDetailsDialog.tsx`
  - `src/pages/stats/StatsUi.tsx`
  - `src/pages/stats/StatsDataTable.tsx`
- **Files to Create:**
  - `src/pages/stats/solves/SolvesLogSubtab.tsx`
  - `src/pages/stats/solves/SolvesProgressionSubtab.tsx`
  - `src/pages/stats/solves/SolvesRiskSubtab.tsx`
  - `src/pages/stats/solves/SolvesSplitsSubtab.tsx`
  - `src/pages/stats/solves/SolvesSittingsSubtab.tsx`
  - `src/pages/stats/solves/SolvesCollectionsSubtab.tsx`
  - `src/pages/stats/TimerTab.test.tsx`
- **Files to Modify:**
  - `src/pages/stats/TimerTab.tsx`
- **Detailed Specification:**
  1. Sub-tab switcher synced with `filters.subTab` (default `"progression"` or `"log"`): `Log`, `Progression`, `Risk & consistency`, `Memo vs execution`, `Sittings`, `Collections`.
  2. Enforce mode isolation toggle (`Multi-phase` / `Single-phase` / `All (times only)`) so single-phase and multi-phase solves are never pooled in split charts.
  3. **Log**: virtualized `StatsDataTable` with CSV export, coverage summary (`single` vs `multi`, missing splits), and row click opening `TimerSolveDetailsDialog` (`readOnly`).
  4. **Progression**: Recharts line/area chart showing raw times, rolling median, `mo3`/`ao5`/`ao12`/`ao50`/`ao100` toggles, p25–p75 band, PB markers, plus PB/Milestone summary table (`buildTimerMilestones`).
  5. **Risk & consistency**: distribution histogram, percentile strip (`p10`–`p99` guarded by `MIN_PERCENTILES_N` / `MIN_P99_N`), IQR, CV, `p90/p50`, blow-up rate, tail loss, DNF rate trend, DNF-free streaks, clean-round probability, and max DNF cluster.
  6. **Memo vs execution**: strictly multi-phase solves — memo & exec medians/p90/shares, share trend over time, scatter plot (`memoTimeMs` vs `execTimeMs`) with non-color shape/label encoding for DNF, and correlation readout.
  7. **Sittings**: warm-up curve by solve index inside sitting, fatigue slope, best sitting length, gap since last sitting, and clickable time-of-day / weekday bar charts (clicking sets `hour` / `weekday` global filter chip; "best hour" guarded by `MIN_TIME_OF_DAY_N`).
  8. **Collections**: collection summary table (`count`, `median`, `p90`, `ao5`, `ao12`, `DNF rate`, `memo share`) + head-to-head comparison selector.
  9. Every chart uses `ChartCard` with Table toggle, `n` readout, and empty/insufficient-data state linking to `/timer`.
- **Acceptance Criteria & Verification:**
  - Verify sub-tab switching, table toggle, solve drilldown dialog, and sample-size guards on percentiles/time-of-day.
  - Run `npm run test -- src/pages/stats/TimerTab.test.tsx`.

---

### WP-4C: Memo Tab Rebuild
- **Stage / Dependencies:** Stage 4; depends on `WP-2E`, `WP-3A`, `WP-3B`. Can run in parallel with WP-4A, WP-4B, WP-4D.
- **Goal:** Rebuild `MemoTab.tsx` with 5 sub-tabs (**Load**, **Retention**, **Pair map**, **Directions & weak spots**, **Log**), strict direction separation, `Since reset` vs `All history` toggle, ordered 24×24 heatmap, and graceful `"Not captured"` handling for pre-WP-1B rows.
- **Files to Read First:**
  - `src/pages/stats/MemoTab.tsx`
  - `src/lib/stats/memo-analytics.ts`
  - `src/lib/cube/speffz.ts`
  - `src/pages/stats/StatsUi.tsx`
  - `src/pages/stats/StatsDataTable.tsx`
- **Files to Create:**
  - `src/pages/stats/memo/MemoLoadSubtab.tsx`
  - `src/pages/stats/memo/MemoRetentionSubtab.tsx`
  - `src/pages/stats/memo/MemoPairMapSubtab.tsx`
  - `src/pages/stats/memo/MemoDirectionsSubtab.tsx`
  - `src/pages/stats/memo/MemoLogSubtab.tsx`
  - `src/pages/stats/MemoTab.test.tsx`
- **Files to Modify:**
  - `src/pages/stats/MemoTab.tsx`
- **Detailed Specification:**
  1. Top bar inside Memo tab: explicit **Direction selector** (`Pair → Word` | `Word → Pair` — never pooled for retention/latency!) and **`Since reset` / `All history`** switch (`filters.includePreReset`).
  2. **Load**: due now, overdue age breakdown, 7/14/30-day forecast bar chart, backlog vs daily throughput capacity, new-vs-review mix, buffer-aware edge/corner coverage & never-reviewed count.
  3. **Retention**: true retention (typed-only) vs all-review accuracy vs reveal rate over time; capture-dependent cards (interval retention buckets, mature retention, lapses & recovery, recall latency median/p90 & correct/min efficiency, late-review adherence, sitting fatigue) showing explicit `"Collecting data / Not captured on older reviews"` states when uncaptured or below `MIN_RETENTION_BUCKET_N`.
  4. **Pair map**: interactive ordered **24×24 CSS Grid heatmap** (A–X rows = 1st letter, A–X cols = 2nd letter; diagonal disabled) with metric toggle (`Accuracy`, `Volume`, `Due now`, `Median latency`), 1st-letter and 2nd-letter aggregate strips, hover tooltip with exact `n` & values, click cell -> sets `filters.pairId` chip and jumps/filters Review Log & Weak Spots, plus accessible Table toggle.
  5. **Directions & weak spots**: `pair-to-word` vs `word-to-pair` gap table & scatter per ordered pair; recency-weighted leech table with configurable minimum-attempts filter (default `3`); most improved pairs table.
  6. **Log**: virtualized `StatsDataTable` showing timestamp, pair, direction, word snapshot (`"Not captured"` if legacy), typed answer (`"Not captured"` if legacy), source (`typed`/`reveal`), result, latency (`elapsedMs` or `"Not captured"`), `intervalBefore` (`"Not captured"` if legacy), and CSV export.
- **Acceptance Criteria & Verification:**
  - Verify clicking a cell in the 24×24 matrix filters by `pairId` and never pools `AB` with `BA`.
  - Verify legacy `MemoReviewEvent` rows without `elapsedMs`/`intervalBefore` display `"Not captured"` (never `0ms`).
  - Run `npm run test -- src/pages/stats/MemoTab.test.tsx`.

---

### WP-4D: Algorithms Tab Rebuild
- **Stage / Dependencies:** Stage 4; depends on `WP-2F`, `WP-3A`, `WP-3B`. Can run in parallel with WP-4A, WP-4B, WP-4C.
- **Goal:** Rebuild `AlgorithmsTab.tsx` with 4 sub-tabs (**Coverage**, **Performance**, **Weak spots**, **Log**), persistent `Verified only` toggle, strict "Unassisted" wording for legacy rows, and pass/fail retention cards when `outcome` data exists.
- **Files to Read First:**
  - `src/pages/stats/AlgorithmsTab.tsx`
  - `src/lib/stats/algorithm-analytics.ts`
  - `src/pages/stats/StatsUi.tsx`
  - `src/pages/stats/StatsDataTable.tsx`
- **Files to Create:**
  - `src/pages/stats/algorithms/AlgCoverageSubtab.tsx`
  - `src/pages/stats/algorithms/AlgPerformanceSubtab.tsx`
  - `src/pages/stats/algorithms/AlgWeakSpotsSubtab.tsx`
  - `src/pages/stats/algorithms/AlgLogSubtab.tsx`
  - `src/pages/stats/AlgorithmsTab.test.tsx`
- **Files to Modify:**
  - `src/pages/stats/AlgorithmsTab.tsx`
- **Detailed Specification:**
  1. Top bar inside Algorithms tab: persistent **`Verified only`** toggle (`filters.verifiedOnly`) and method/piece filter summary.
  2. **Coverage**: target matrix by `method × pieceType × buffer`, verification status breakdown (`Verified`, `Invalid`, `Unverified`, `Unsupported`), SRS maturity snapshot, and expandable list of **uncovered valid targets** with `<Link to="/algorithms">`.
  3. **Performance**: unassisted vs hinted attempt summary (explicitly labeled **Unassisted**, never "Clean", when legacy rows lack `outcome`), median/p90/best/CV cards, speed distribution histogram, method/buffer/piece comparison table, algorithm move-count vs time-per-move scatter, and capture-dependent pass/fail true retention + lapses (guarded by `"Not captured on older attempts"`).
  4. **Weak spots**: hint rate vs median time quadrant scatter, stalled algorithms table (`attemptsSincePb`, slope), composite weak-spot ranking (with minimum attempts filter), and "Today's drill recommendation" list.
  5. **Log**: virtualized `StatsDataTable` showing timestamp, target, algorithm snapshot (or current alg with marker), verification badge, status/outcome (`Success` / `Fail` / `Revealed` / `Unassisted (legacy)`), duration (`--` if hint-only `0ms`), session, and CSV export.
- **Acceptance Criteria & Verification:**
  - Verify `Verified only` filters both charts and tables consistently.
  - Verify no algorithm DNF rate = `0%` metric is displayed for legacy rows without `outcome`.
  - Run `npm run test -- src/pages/stats/AlgorithmsTab.test.tsx`.

---

## Stage 5 — Cross-Tab Polish, New Tabs & Advanced Analytics

### WP-5A: Compare Mode, Accessibility & Performance Pass
- **Stage / Dependencies:** Stage 5; depends on `WP-4A`, `WP-4B`, `WP-4C`, `WP-4D`.
- **Goal:** Wire two-range / two-collection Compare Mode across all four core tabs, audit keyboard/non-color accessibility across every chart and table, and verify smooth performance on 5,000+ rows.
- **Files to Read First:**
  - `src/pages/stats/StatsPage.tsx`
  - `src/pages/stats/OverviewTab.tsx`
  - `src/pages/stats/TimerTab.tsx`
  - `src/pages/stats/MemoTab.tsx`
  - `src/pages/stats/AlgorithmsTab.tsx`
- **Files to Modify:**
  - `src/pages/stats/StatsPage.tsx`
  - `src/pages/stats/OverviewTab.tsx`
  - `src/pages/stats/TimerTab.tsx`
  - `src/pages/stats/MemoTab.tsx`
  - `src/pages/stats/AlgorithmsTab.tsx`
  - `src/pages/stats/StatsPage.test.tsx`
- **Detailed Specification:**
  1. When `filters.compareEnabled` is `true`, compute baseline summaries using `compareWindow` (or `compareSessionId` for collection-vs-collection mode in Solves) and pass `compareData` to tabs.
  2. Display side-by-side baseline values and percentage-point / duration deltas with both sample counts (`nA` vs `nB`) on hero metrics and key charts.
  3. Accessibility audit: verify every chart has a working `Table` toggle, every color encoding (DNF dots, heatmap intensity, verification badges, delta arrows) also includes text/icon/symbol encoding, and all interactive heatmap cells / filter chips / dialogs have `aria-label` and keyboard activation (`Enter`/`Space`).
  4. Performance audit: verify heavy selectors (`buildMemoPairMatrix`, `buildTimerAttemptSeries`, `buildAlgorithmPerformanceRowsV2`) are wrapped in `useMemo` with tight dependencies and log tables use virtualization.
- **Acceptance Criteria & Verification:**
  - Integration tests in `src/pages/stats/StatsPage.test.tsx` exercising compare mode toggle, URL restore, cross-tab filter chip removal, and Table toggles.
  - Run `npm run test -- src/pages/stats/` and `npm run lint` and `npm run build`.

---

### WP-5B: Scramble & Cubie Analytics Tabs
- **Stage / Dependencies:** Stage 5; depends on `WP-1D`, `WP-2G`, `WP-3A`, `WP-3B`. Can run in parallel with WP-5A.
- **Goal:** Implement full **Scramble** and **Cubie** statistics tabs with graceful `"Not enough data yet"` and trainer-CTA states.
- **Files to Read First:**
  - `src/lib/stats/scramble-analytics.ts`
  - `src/lib/stats/cubie-analytics.ts`
  - `src/pages/stats/StatsPage.tsx`
  - `src/pages/stats/StatsUi.tsx`
  - `src/pages/stats/StatsDataTable.tsx`
- **Files to Create:**
  - `src/pages/stats/ScrambleTab.tsx`
  - `src/pages/stats/ScrambleTab.test.tsx`
  - `src/pages/stats/CubieTab.tsx`
  - `src/pages/stats/CubieTab.test.tsx`
- **Files to Modify:**
  - `src/pages/stats/StatsPage.tsx`
- **Detailed Specification:**
  1. Create `src/pages/stats/ScrambleTab.tsx`:
     - Hero metrics: total attempts, full-memo accuracy, median verify time, solution-shown rate.
     - Section accuracy bar chart (`Edges`, `Corners`, `Edge flips`, `Corner twists`, `Parity`) with Table toggle.
     - Error taxonomy breakdown (`wrong_target`, `missed_flip`, `twist_direction`, `parity`, `invalid_cycle`, etc.).
     - Buffer/method breakdown table and scramble complexity vs accuracy breakdown.
     - Virtualized Scramble Attempt Log with CSV export and click-to-inspect raw inputs vs result.
     - Empty state linking directly to `/scramble-trainer`.
  2. Create `src/pages/stats/CubieTab.tsx`:
     - Hero metrics: total checks, overall accuracy, edge vs corner accuracy, median recognition latency.
     - 24-letter (`A–X`) accuracy & latency chart/table + edge vs corner split.
     - 24×24 Confusion Matrix (`userAnswer` vs `correctAnswer`) highlighting top confused letter pairs (guarded by `sample-size.ts`).
     - Weak-letter drill recommendations + virtualized Attempt Log with CSV export.
     - Empty state linking directly to `/cubie-trainer`.
  3. Wire both into `StatsPage.tsx`.
- **Acceptance Criteria & Verification:**
  - Test empty state CTAs, section accuracy rendering, error taxonomy counts, and cubie confusion matrix.
  - Run `npm run test -- src/pages/stats/ScrambleTab.test.tsx src/pages/stats/CubieTab.test.tsx`.

---

### WP-5C: Advanced Analytics — Scramble-Adjusted Solves, Retention Curves, Confusion & Competition Simulation
- **Stage / Dependencies:** Stage 5; depends on `WP-2G`, `WP-4A`, `WP-4B`, `WP-4C`, `WP-4D`.
- **Goal:** Layer Phase 3 advanced analytics onto existing tabs once core capture and tabs are stable.
- **Files to Read First:**
  - `src/lib/stats/scramble-complexity.ts`
  - `src/lib/stats/goals.ts`
  - `src/pages/stats/TimerTab.tsx`
  - `src/pages/stats/MemoTab.tsx`
  - `src/pages/stats/OverviewTab.tsx`
- **Files to Create:**
  - `src/pages/stats/solves/SolvesComplexityPanel.tsx`
  - `src/pages/stats/solves/SolvesCompetitionPanel.tsx`
  - `src/pages/stats/memo/MemoConfusionPanel.tsx`
  - `src/pages/stats/AdvancedAnalytics.test.tsx`
- **Files to Modify:**
  - `src/pages/stats/TimerTab.tsx`
  - `src/pages/stats/MemoTab.tsx`
  - `src/pages/stats/OverviewTab.tsx`
  - `src/pages/stats/GoalsPanel.tsx`
- **Detailed Specification:**
  1. **Scramble-adjusted Solves (`SolvesComplexityPanel`)**: asynchronously runs `analyzeSolvesComplexityBatch` for timer solves with scrambles (showing progress indicator, non-blocking via chunked `setTimeout`/animation ticks), displaying `timePerTargetMs` progression, median/DNF rate by complexity bucket (`light`/`standard`/`heavy`), and correlation with Scramble Trainer accuracy when `scrambleAttempts` exist.
  2. **Competition Simulation (`SolvesCompetitionPanel`)**: computes rolling `bo3` (best of 3) and `mo3` series, clean-round probability trend over time, and simulated 3BLD competition round outcomes.
  3. **Memo Confusion & Retention Curve (`MemoConfusionPanel` + retention curve in `MemoRetentionSubtab`)**:
     - Computes most confused typed answers (`expected` vs `answer`) from captured `MemoReviewEvent.answer`.
     - Renders retention-by-interval curve with binomial/Wilson confidence interval band and estimated memory half-life + late-review penalty once `intervalBefore` buckets meet `MIN_RETENTION_BUCKET_N`.
  4. **Goal Projections (`GoalsPanel`)**: integrates `projectGoalCompletion` showing optimistic–conservative projection range `"at current pace"` when `n >= MIN_PROJECTION_N`.
- **Acceptance Criteria & Verification:**
  - Test async scramble batching updates state cleanly without throwing on unmount or invalid scrambles.
  - Test confidence-interval retention curve, memo confusion aggregation, `bo3`/`mo3` competition simulation, and goal projection ranges.
  - Run full verification suite: `npm run test`, `npm run lint`, and `npm run build`.
