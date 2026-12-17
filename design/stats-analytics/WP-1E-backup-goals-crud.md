# WP-1E: Backup Export/Import Round-Trip & Goals Storage/Evaluation

- **Stage / Dependencies:** Stage 1; depends on `WP-1A`. Can run in parallel with WP-1B..1D.
- **Goal:** Ensure full JSON backup export/import round-trips `scrambleAttempts`, `cubieAttempts`, `goals`, and all new optional fields cleanly; implement pure Goals CRUD & evaluation helpers.

## Files to Read First

- `src/db/database.ts`
- `src/pages/settings/SettingsPage.tsx` (lines 44–195)
- `src/lib/memo/memo-progress.ts`

## Files to Create

- `src/lib/db/backup.ts`
- `src/lib/db/backup.test.ts`
- `src/lib/stats/goals.ts`
- `src/lib/stats/goals.test.ts`

## Files to Modify

- `src/pages/settings/SettingsPage.tsx`

## Detailed Specification

1. Extract `exportLocalBackup()` and `importLocalBackup(rawJson)` into `src/lib/db/backup.ts` and call them from `SettingsPage.tsx`:
   - Export includes `memoPairs`, `algorithms`, `solves`, `sessions`, `subsets`, `memoReviews`, `scrambleAttempts`, `cubieAttempts`, `goals`, and `settings`.
   - Import handles legacy backup files that omit `scrambleAttempts`, `cubieAttempts`, or `goals` (clearing existing rows in those tables only if present in backup or resetting cleanly when `memoPairs`/`solves` are imported—document exact replace behavior: clear & bulkAdd `scrambleAttempts`/`cubieAttempts`/`goals` when present in `parsed`, and clear when missing only if full-replace backup; wait—be explicit: if `parsed.scrambleAttempts` array is provided, clear & bulkAdd; if omitted in a legacy backup, clear `db.scrambleAttempts` so partial/old backup restores don't leave stale orphaned data, OR preserve? Actually matching `memoReviews` pattern: clear `scrambleAttempts`/`cubieAttempts`/`goals` on full backup import and bulkAdd if present).
   - Validate/normalize `memoPairs` (`resetAt`), `memoReviews` (`normalizeMemoReviewEvent`), `solves`, `scrambleAttempts`, `cubieAttempts`, `goals`.

2. Create `src/lib/stats/goals.ts`:
   - CRUD helpers: `createGoal(input)`, `updateGoal(id, patch)`, `deleteGoal(id)` operating on `db.goals`.
   - Pure evaluator `evaluateGoalProgress(goal, currentMetrics)`: computes `currentValue`, `progressRatio` (0–1, handling lower-is-better for `single`, `ao5`, `ao12`, `dnfRate` vs higher-is-better for `memoRetention`, `memoCoverage`, `algCoverage`, `weeklyMinutes`), `met: boolean`, and `remainingDelta`.

## Acceptance Criteria & Verification

- Test full backup export -> reset DB -> import round-trip preserving `scrambleAttempts`, `cubieAttempts`, `goals`, `MemoPair.resetAt`, `MemoReviewEvent.elapsedMs`/`answer`, and `Solve.outcome`.
- Test `evaluateGoalProgress` for both lower-is-better and higher-is-better goal metrics.
- Run `npm run test -- src/lib/db/backup.test.ts src/lib/stats/goals.test.ts`.