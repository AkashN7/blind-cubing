# WP-5C: Advanced Analytics — Complexity, Curves, Simulation

- **Stage / Dependencies:** Stage 5; depends on `WP-2G`, `WP-4A..4D`.
- **Goal:** Add advanced analytics: forgetting-curve fits for memo/algorithm SRS, Monte Carlo solve-time simulation, algorithm complexity scoring, and "what-if" projection tools.

## Files to Read First

- `src/lib/algorithms/spaced-repetition.ts` (SM-2 implementation)
- `src/lib/stats/memo-analytics.ts` (retention by interval)
- `src/lib/stats/algorithm-analytics.ts` (retention by interval)
- `src/lib/timer/solve-stats.ts` (distribution primitives)

## Files to Create

- `src/lib/stats/forgetting-curve.ts`
- `src/lib/stats/forgetting-curve.test.ts`
- `src/lib/stats/monte-carlo.ts`
- `src/lib/stats/monte-carlo.test.ts`
- `src/lib/stats/algorithm-complexity.ts`
- `src/lib/stats/algorithm-complexity.test.ts`
- `src/pages/stats/AdvancedAnalyticsTab.tsx` (optional new tab or modal)

## Files to Modify

- `src/lib/stats/memo-analytics.ts` (export retention data for curve fitting)
- `src/lib/stats/algorithm-analytics.ts` (export retention data for curve fitting)
- `src/pages/stats/StatsPage.tsx` (add Advanced Analytics if new tab)

## Detailed Specification

1. **Forgetting Curve Fits** (`forgetting-curve.ts`):
   - Input: `(intervalDays, retentionRate)[]` from `buildRetentionByInterval` (memo & algorithm).
   - Fit `R(t) = exp(-t / S)` where `S` = stability (days) using non-linear least squares (Levenberg-Marquardt or simple gradient descent).
   - Export `fitForgettingCurve(points): { stabilityDays: number; rSquared: number; predictedRetentionAt: (days: number) => number }`.
   - Add to Memo/Algorithm tabs: "Model fit: S = 14.2d, R² = 0.94" with projected retention at 30/60/90 days.

2. **Monte Carlo Solve-Time Simulation** (`monte-carlo.ts`):
   - Input: empirical solve-time distribution (from `buildTimerAttemptSeries` or `buildTimerDistribution`).
   - Fit parametric model: log-normal or shifted Weibull (method of moments on log-times).
   - Export `simulateAo5(nSims = 10000, currentBests, distributionParams): { p50: number; p90: number; p99: number; probabilitySubX: Record<number, number> }`.
   - UI: "Simulate next 100 solves" button on Solves tab → modal with percentile table and "Probability of sub-X" for X = 30, 45, 60, 90, 120s.

3. **Algorithm Complexity Scoring** (`algorithm-complexity.ts`):
   - Input: `algorithm.algorithm` string, `method`, `pieceType`.
   - Metrics: `moveCount` (HTM), `moveCountSTM`, `setupMoves`, `hasConjugate`, `hasCommutator`, `maxGripChanges`, `regripCount`.
   - Export `scoreAlgorithmComplexity(alg): { htm: number; stm: number; setup: number; conjugate: boolean; commutator: boolean; grips: number; regrips: number; composite: number }`.
   - Add `complexity` column to Algorithm Performance Table; "What if I learn 2-move setup instead of 5?" comparator.

4. **What-If Projection Tool** (UI in Advanced Analytics or modal):
   - Memo: "If I review pair AB every 3 days instead of current schedule, projected retention at 30d = X%".
   - Algorithm: "If I drill alg CK 5×/week, projected time/move at 30d = Yms".
   - Timer: "If I reduce memo time by 10% with same exec, projected ao12 = Zms".
   - Uses fitted models from above; shows confidence intervals.

## Acceptance Criteria & Verification

- Forgetting curve fit R² > 0.8 on synthetic SM-2 data; stability parameter correlates with ease factor.
- Monte Carlo `probabilitySubX` matches empirical bootstrap within 2% on held-out data.
- Algorithm complexity composite correlates with `timePerMoveMs` (Pearson r > 0.5).
- What-if projections bounded by model confidence intervals; never presented as certainty.
- Run `npm run test -- src/lib/stats/forgetting-curve.test.ts src/lib/stats/monte-carlo.test.ts src/lib/stats/algorithm-complexity.test.ts`.