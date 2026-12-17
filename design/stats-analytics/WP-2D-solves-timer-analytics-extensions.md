# WP-2D: Solves (Timer) Analytics Engine Extensions

- **Stage / Dependencies:** Stage 2; depends on `WP-1A`, `WP-2A`, `WP-2B`. Can run in parallel with WP-2C, WP-2E, WP-2F, WP-2G.
- **Goal:** Implement all non-deferred Solves analytics: percentiles (`p10`–`p99`), IQR, CV, tail loss, blow-up rate, DNF streaks & clean-round probability, `mo3`/`ao50`/`ao100` progression + PB markers, multi-phase memo/exec decomposition & correlation, sitting dynamics (gap-based), time-of-day/weekday, and PB milestones.

## Files to Read First

- `src/lib/stats/timer-analytics.ts`
- `src/lib/stats/timer-analytics.test.ts`
- `src/lib/timer/solve-stats.ts`
- `src/lib/stats/sample-size.ts`

## Files to Modify

- `src/lib/stats/timer-analytics.ts`
- `src/lib/stats/timer-analytics.test.ts`

## Detailed Specification

1. Preserve existing exports (`classifyTimerMode`, `summarizeTimerMode`, `buildTimerAttemptSeries`, `buildTimerSplitSeries`, `buildTimerDistribution`, `buildTimerActivity`, `summarizeTimerSessions`, `buildTimerSolveRows`) and extend/add:
   - `buildTimerAttemptSeries`: add `mo3Ms`, `ao50Ms`, `ao100Ms`, `rollingMedianMs`, `rollingP25Ms`, `rollingP75Ms`, and `isSinglePb`, `isAo5Pb`, `isAo12Pb` marker flags (computed **before** downsampling so PB markers are never lost!).
   - `summarizeTimerRisk(solves, mode?)`: returns `p10Ms`, `p25Ms`, `p50Ms`, `p75Ms`, `p90Ms`, `p95Ms`, `p99Ms` (each guarded by `checkSampleSize` from `sample-size.ts`), `iqrMs`, `cv`, `p90ToP50Ratio`, `blowUpThresholdMs` (`1.5 * median`), `blowUpRate`, `tailLossMs` (`mean - median`), `currentDnfFreeStreak`, `bestDnfFreeStreak`, `cleanRoundProbability` (`(1 - dnfRate) ** 3`), `maxDnfCluster`.
   - `summarizeMemoExecDecomposition(solves)` (**strictly** filters `classifyTimerMode(s) === "multi"` with valid splits): memo & exec medians/p90/IQR/CV, memo-share median & trend slope, Pearson `r` correlation between memo and exec, scatter points `{ index, solveId, timestamp, memoTimeMs, execTimeMs, dnf, penalty }`.
   - `groupTimerSittings(solves, gapMs = 45 * 60 * 1000)`: groups chronological solves into contiguous `SittingSummary[]` (`sittingIndex`, `startedAt`, `endedAt`, `solveCount`, `validCount`, `dnfCount`, `medianMs`, `bestMs`, `gapBeforeMs`).
   - `analyzeSittingDynamics(solves, gapMs)`: warm-up curve by solve index inside sitting (`1..N`, median & DNF rate at each index), fatigue slope (median change per solve after index 3), optimal sitting length summary, time since last sitting.
   - `analyzeTimerTimeOfDay(solves)`: buckets by local hour (`0..23`) and weekday (`0..6`) with `count`, `validCount`, `medianMs`, `dnfRate`, and `bestHour` guarded by `MIN_TIME_OF_DAY_N`.
   - `buildTimerMilestones(solves)`: PB history table for single, `mo3`, `ao5`, `ao12`, `ao50`, `ao100` (value, date, solves since last PB, days since last PB), plus first sub-X milestone milestones (e.g., first sub-120s, sub-90s, sub-60s, sub-45s, sub-30s).

## Acceptance Criteria & Verification

- Verify single-phase and multi-phase solves are never pooled in `summarizeMemoExecDecomposition`.
- Verify `groupTimerSittings` splits on `> 45 min` gaps and computes warm-up indices accurately.
- Verify `p99` is `null`/guarded when `n < 100` and `p10..p95` when `n < 20`.
- Run `npm run test -- src/lib/stats/timer-analytics.test.ts`.