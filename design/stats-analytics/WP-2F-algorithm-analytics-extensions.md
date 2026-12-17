# WP-2F: Algorithm Analytics Engine Extensions

- **Stage / Dependencies:** Stage 2; depends on `WP-1A`, `WP-2A`, `WP-2B`. Can run in parallel with WP-2C, WP-2D, WP-2E, WP-2G.
- **Goal:** Implement coverage matrices, `verifiedOnly` filtering, unassisted-vs-hinted speed/CV/distribution, stagnation detection, weak-spot ranking, move-count complexity per move, and capture-dependent `outcome` pass/fail retention. (Strictly single-phase; no `recognitionMs`/`execMs`, no legacy algorithm DNF.)

## Files to Read First

- `src/lib/stats/algorithm-analytics.ts`
- `src/lib/stats/algorithm-analytics.test.ts`
- `src/lib/algorithms/algorithm-notation.ts`
- `src/lib/algorithms/algorithm-verification-state.ts`
- `src/lib/training/possible-pairs.ts`

## Files to Modify

- `src/lib/stats/algorithm-analytics.ts`
- `src/lib/stats/algorithm-analytics.test.ts`

## Detailed Specification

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

## Acceptance Criteria & Verification

- Verify legacy rows without `outcome` yield `capturedOutcomeCount = 0` and `trueRetention = null` (never `100%` or `0%` fail rate).
- Verify `stalled` detection and `timePerMoveMs` calculation.
- Run `npm run test -- src/lib/stats/algorithm-analytics.test.ts`.