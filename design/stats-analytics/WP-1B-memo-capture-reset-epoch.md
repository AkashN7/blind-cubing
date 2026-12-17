# WP-1B: Memo Capture & Reset/Edit Epoch Write Path

- **Stage / Dependencies:** Stage 1; depends on `WP-1A`. Can run in parallel with WP-1C, WP-1D, WP-1E.
- **Goal:** Capture latency, pre-review SRS snapshot, subset/order metadata, typed `answer`, and `wordSnapshot` on every `MemoReviewEvent`, and stamp `resetAt` on `MemoPair` when resetting progress or editing a memo word.

## Files to Read First

- `src/db/database.ts` (Memo types)
- `src/lib/memo/memo-progress.ts`
- `src/lib/memo/memo-training.ts`
- `src/pages/memo/MemoTrainer.tsx`
- `src/pages/memo/MemoManager.tsx` (lines 95–265)

## Files to Modify

- `src/lib/memo/memo-progress.ts`
- `src/lib/memo/memo-training.ts`
- `src/pages/memo/MemoTrainer.tsx`
- `src/pages/memo/MemoManager.tsx`
- `src/lib/memo/memo-progress.test.ts`
- `src/lib/memo/memo-training.test.ts`
- `src/pages/memo/MemoTrainer.test.tsx`

## Detailed Specification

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

## Acceptance Criteria & Verification

- Verify `recordMemoReview` snapshots pre-review state and `wordSnapshot` accurately.
- Verify resetting or editing a pair's word sets `resetAt` and does **not** delete `memoReviews`.
- Run `npm run test -- src/lib/memo/memo-progress.test.ts src/lib/memo/memo-training.test.ts src/pages/memo/MemoTrainer.test.tsx`.