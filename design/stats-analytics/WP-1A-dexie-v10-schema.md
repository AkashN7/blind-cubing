# WP-1A: Dexie v10 Schema, Types, Compound Indexes & Migration

- **Stage / Dependencies:** Stage 1 (no dependencies; unblocks WP-1B..1E and Stage 2).
- **Goal:** Add all new optional capture fields, new tables (`scrambleAttempts`, `cubieAttempts`, `goals`), compound indexes for range queries, and a non-destructive Dexie `version(10)` migration.

## Locked Constraints Relevant to This WP

- Never edit historical Dexie migrations (`version(3)` through `version(9)`). Add `version(10)` cleanly.
- Do **not** add deferred fields (`recognitionMs`, `execMs`, `context`, `sessionKind`, `tags`, `dnfReason`, or `inspectionMs`).
- Keep all new fields optional so legacy rows remain valid without backfilling fake values.

## Files to Read First

- `src/db/database.ts`
- `src/db/database.test.ts`
- `src/db/seed-data.ts`
- `src/db/hooks.ts`

## Files to Modify

- `src/db/database.ts`
- `src/db/seed-data.ts`
- `src/db/hooks.ts`
- `src/db/database.test.ts`

## Detailed Specification

1. In `src/db/database.ts`, update/add types:
   - `MemoPair`: add `resetAt?: Partial<Record<MemoTrainingMode, number>>`.
   - `MemoReviewEvent`: add optional fields:
     - `elapsedMs?: number`
     - `intervalBefore?: number`
     - `scheduledIntervalDays?: number`
     - `easeBefore?: number`
     - `repetitionsBefore?: number`
     - `statusBefore?: ReviewStatus`
     - `sessionId?: string`
     - `subsetId?: string`
     - `orderIndex?: number`
     - `answer?: string`
     - `wordSnapshot?: string`
   - `AlgorithmAttemptOutcomeType = "success" | "fail" | "revealed"`.
   - `Solve`: add optional algorithm capture fields:
     - `outcome?: AlgorithmAttemptOutcomeType`
     - `quality?: number`
     - `intervalBefore?: number`
     - `easeBefore?: number`
     - `repetitionsBefore?: number`
     - `algorithmSnapshot?: string`
   - New interfaces:
     - `ScrambleErrorType = "wrong_target" | "missed_flip" | "extra_flip" | "twist_direction" | "missed_twist" | "extra_twist" | "parity" | "invalid_cycle" | "invalid_input"`.
     - `ScrambleAttempt`:
       ```ts
       export interface ScrambleAttempt {
         id?: number;
         timestamp: number;
         scramble: string;
         method: BldMethod;
         buffers: {
           corner: string;
           edge: string;
           parityEdgeSwap: string;
         };
         edgesInput: string;
         cornersInput: string;
         flipsInput: string;
         twistsInput: string;
         result: {
           edges: boolean;
           corners: boolean;
           flips: boolean;
           twists: boolean;
           parity: boolean;
         };
         valid: boolean;
         errorTypes: ScrambleErrorType[];
         elapsedMs?: number;
         solutionShown: boolean;
       }
       ```
     - `CubieAttempt`:
       ```ts
       export interface CubieAttempt {
         id?: number;
         timestamp: number;
         mode: "edge" | "corner" | "both";
         pieceType: PieceType;
         markedSticker: string;
         correctAnswer: string;
         userAnswer: string;
         correct: boolean;
         elapsedMs?: number;
       }
       ```
     - `GoalMetric = "single" | "ao5" | "ao12" | "dnfRate" | "memoRetention" | "memoCoverage" | "algCoverage" | "weeklyMinutes"`.
     - `Goal`:
       ```ts
       export interface Goal {
         id: string;
         title: string;
         metric: GoalMetric;
         targetValue: number;
         targetDate?: number;
         createdAt: number;
         archivedAt?: number;
       }
       ```
2. On `BlindCubingDB`, declare:
   - `scrambleAttempts!: EntityTable<ScrambleAttempt, "id">;`
   - `cubieAttempts!: EntityTable<CubieAttempt, "id">;`
   - `goals!: EntityTable<Goal, "id">;`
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

## Acceptance Criteria & Verification

- Add a migration test in `src/db/database.test.ts` that opens a DB at version 9, inserts sample `solves`, `memoPairs`, and `memoReviews`, upgrades to version 10, and verifies all rows survive intact and compound index `.where("[trainerType+timestamp]").between(...)` and `.where("[mode+timestamp]").between(...)` queries work.
- Run:
  ```bash
  npm run test -- src/db/database.test.ts src/db/seed-data.test.ts
  npm run lint
  npm run build
  ```
