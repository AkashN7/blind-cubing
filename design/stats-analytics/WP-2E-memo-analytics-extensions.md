# WP-2E: Memo Analytics Engine Extensions

- **Stage / Dependencies:** Stage 2; depends on `WP-1A`, `WP-2A`, `WP-2B`. Can run in parallel with WP-2C, WP-2D, WP-2F, WP-2G.
- **Goal:** Rebuild memo analytics around authoritative `memoReviews` history (filtered by `resetAt` by default, with `allHistory` toggle), strict direction separation (`pair-to-word` vs `word-to-pair`), ordered `AB ≠ BA` 24×24 matrix, recency-weighted leech scoring, and capture-dependent interval/latency/lapse/confusion selectors.

## Files to Read First

- `src/lib/stats/memo-analytics.ts`
- `src/lib/stats/memo-analytics.test.ts`
- `src/lib/memo/memo-progress.ts`
- `src/lib/cube/speffz.ts`

## Files to Modify

- `src/lib/stats/memo-analytics.ts`
- `src/lib/stats/memo-analytics.test.ts`

## Detailed Specification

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

## Acceptance Criteria & Verification

- Verify `resetAt` filtering hides pre-reset events when `includePreReset = false` and shows them when `true`.
- Verify `pair-to-word` and `word-to-pair` are never pooled in retention or latency summaries.
- Verify 24×24 matrix preserves ordered identity (`AB` distinct from `BA`).
- Run `npm run test -- src/lib/stats/memo-analytics.test.ts`.