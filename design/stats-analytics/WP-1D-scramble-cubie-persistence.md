# WP-1D: Scramble & Cubie Attempt Persistence

- **Stage / Dependencies:** Stage 1; depends on `WP-1A`. Can run in parallel with WP-1B, WP-1C, WP-1E.
- **Goal:** Persist every verified Scramble Trainer attempt into `db.scrambleAttempts` and every Cubie Trainer answer check into `db.cubieAttempts`.

## Files to Read First

- `src/db/database.ts` (`ScrambleAttempt`, `CubieAttempt`)
- `src/lib/verification/verifier.ts` (`VerificationResult`, `MemoSectionKey`)
- `src/pages/scramble/ScrambleTrainer.tsx`
- `src/pages/scramble/ScrambleTrainer.test.tsx`
- `src/pages/cubie/CubieTrainer.tsx`
- `src/pages/cubie/CubieTrainer.test.tsx`

## Files to Create

- `src/lib/cube/scramble-attempts.ts`
- `src/lib/cube/cubie-attempts.ts`

## Files to Modify

- `src/pages/scramble/ScrambleTrainer.tsx`
- `src/pages/cubie/CubieTrainer.tsx`
- `src/pages/scramble/ScrambleTrainer.test.tsx`
- `src/pages/cubie/CubieTrainer.test.tsx`

## Detailed Specification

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

## Acceptance Criteria & Verification

- Verify `extractScrambleErrorTypes` classifies missing flips, wrong twist direction, parity mismatch, and wrong targets cleanly.
- Verify `ScrambleTrainer` saves one record per unique verification and `CubieTrainer` saves both wrong and correct checks with `elapsedMs`.
- Run `npm run test -- src/pages/scramble/ScrambleTrainer.test.tsx src/pages/cubie/CubieTrainer.test.tsx`.