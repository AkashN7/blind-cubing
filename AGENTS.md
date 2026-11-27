# BlindCubing agent guide

## What this project is

BlindCubing is a local-first Progressive Web App for learning and practicing
3BLD (blindfolded 3x3 cube solving). It includes memo-pair management and
training, algorithm reference and training, scramble practice, a solve timer,
statistics, settings, and learning pages. The supported methods are Old
Pochmann (`op`), M2 (`m2`), and 3-Style (`3style`).

The app is a single React + TypeScript + Vite project. The `@/` import alias
points to `src/`. The app stores user data in IndexedDB through Dexie and
settings in localStorage through Zustand; do not assume there is a server or
remote database.

## Start here

- `src/App.tsx`: routes and page entry points.
- `src/db/database.ts`: Dexie schema, types, and migrations.
- `src/db/seed-data.ts`: initial data and seed-version migration behavior.
- `src/data/default-letter-pair-info.json`: default memo words and 3-Style
  algorithm catalog. This is a large data file; make focused changes and avoid
  reformatting or regenerating unrelated entries.
- `src/lib/cube/speffz.ts`: canonical Speffz sticker mapping and letter pairs.
- `src/lib/algorithms/spaced-repetition.ts`: shared and memo-specific review
  scheduling.
- `src/lib/training/filters.ts`: reusable memo and algorithm filters.
- `src/pages/`: route-level UI, grouped by feature.
- `src/components/`: shared UI and dialogs.
- `src/stores/`: Zustand settings, session, and trainer state. The timer FSM
  lives with the timer feature rather than in a store.
- `src/lib/`: cube, training, CSV, timer, algorithm, and verification logic.
- `design/implementation-plan.md`: broader product/design plan. Treat it as
  context, not proof that every planned feature or assumption is current.

## Development and validation

Run from the repository root:

```bash
npm install
npm run dev
npm run test
npm run lint
npm run build
```

Use focused tests while iterating, for example:

```bash
npm run test -- src/pages/memo/MemoTrainer.test.tsx
```

Vitest uses jsdom and globals, configured in `vite.config.ts`. Tests sit next
to their implementation with `.test.ts` or `.test.tsx` names. For a code
change, run the smallest relevant test set, lint the changed files when
practical, and run the production build for changes that affect app-wide
types, routing, or bundling. The build runs `tsc -b` before Vite.

## Architecture and data rules

- Keep the app local-first and usable offline. PWA registration and caching
  are configured in `src/main.tsx` and `vite.config.ts`.
- Use Dexie live-query hooks from `src/db/hooks.ts` for reactive reads. Keep
  database writes explicit and handle/report failures using the existing UI
  notification patterns.
- When changing a Dexie schema, add a new monotonically increasing
  `version(...).stores(...)` migration in `src/db/database.ts`; do not edit
  historical migrations. IndexedDB queries such as `where`, `orderBy`, or
  index-based sorting can only use fields declared in the schema. Add or
  update migration/tests for persisted-data changes.
- Seeding is versioned and must preserve existing user data. Update
  `SEED_VERSION` and migration logic deliberately when changing seed behavior;
  never replace a user's edited rows with defaults. `resetAllUserData` is an
  explicit destructive reset flow, not a general migration tool.
- Memo-pair IDs and algorithm IDs are stable keys referenced by subsets and
  trainer state. Preserve IDs when editing records or seed data, and account
  for references when deleting records.
- `MemoPair.progress` stores independent `pair-to-word` and `word-to-pair`
  schedules and lifetime counts. Dexie v9 and backup-import normalization move
  legacy flat memo fields and review events without a `mode` into
  `pair-to-word`; preserve this when changing the schema or import format.
- Speffz uses the 24 letters A–X. `allLetterPairs()` generates 576 ordered
  pairs, but default memo seeding deliberately excludes same-letter pairs.
  Users may create custom pairs. Default algorithms are built from the
  catalog's `cornersAlgorithm` and `edgesAlgorithm` entries, plus a small
  sample of OP/M2 algorithms; do not assume the sample set is exhaustive.
- `TrainingSubset.items` stores record IDs. A missing active subset means
  “all records”; a selected subset filters by its stored IDs. Keep manager,
  editor, and trainer behavior consistent when changing subset logic.
- Built-in “all possible”, “edges”, and “corners” subsets are virtual and
  read-only. They are derived from `primaryMethod`, `cornerBuffer`, and
  `edgeBuffer`, use stable IDs so active selections survive settings changes,
  and must not be persisted, renamed, edited, or deleted. The implicit “All
  pairs”/“All algorithms” option is also treated as a default set. Pair defaults
  exclude every sticker on the buffer piece as well as same-letter pairs;
  algorithm defaults also require the primary method, matching stored buffer,
  and a target valid for that piece type. Creating a subset may start from the
  all set, any built-in subset, or a saved custom subset. A starting subset
  limits the visible rows without preselecting them; filters narrow that scope
  further before the user selects rows.
- Settings use persisted Zustand state (`blind-cubing-settings`); session and
  active trainer selection have separate stores. Check whether a value belongs
  in persistent settings, IndexedDB, or ephemeral store state before adding it.

## Training behavior that must remain consistent

- Memo and algorithm scheduling use `interval` in days; memo learning steps
  can be fractional days for minute-scale intervals. Both memo scheduling and
  shared SM-2 scheduling cap successful long-term intervals at 30 days.
  Keep `nextReviewAt` consistent with the chosen interval and test using a
  fixed timestamp.
- Memo trainer behavior is intentional: a wrong answer stays on the same
  pair; revealing the answer counts as an incorrect review and resets its
  schedule to New/due now; after revealing, a correct typed answer advances
  without an additional correct/incorrect count. The revealed answer stays
  visible after a wrong attempt. Enter submits; Tab reveals the answer.
- The selected memo direction is persisted in `memoTrainingMode` and shared by
  the trainer and manager. Changing it starts a fresh training session.
  `word-to-pair` excludes pairs without a memo word and compares letter-pair
  answers case-insensitively. Editing a memo word resets both schedules while
  preserving counts. The manager's per-pair reset clears the selected
  direction's schedule and counts after confirmation.
- The memo manager table shows the active subset, while the create/edit
  subset dialog searches and selects from the full pair list. Its “select all”
  control applies to the currently visible filtered rows.
- Text filters in the memo/algorithm managers, their subset editors, and the
  stats tables split comma-separated input and match any value; separate
  filters still combine with AND. Select filters stay single-valued, empty
  tokens are ignored, and single-letter filters compare whole tokens to one
  letter.
- Algorithm training uses the configured primary method and optional
  algorithm subset. Progressive reveal and keyboard controls should not
  interfere with typing in form controls or interacting with dialogs.
  Deleting all attempts from an algorithm's history resets its learning status
  and stored best/last times.
- Live IndexedDB updates can reorder or refresh trainer data. Keep the active
  training item stable by ID rather than relying only on an array index.
- Keep memo scheduling isolated from algorithm scheduling unless a behavior
  change is explicitly intended. Use and extend the spaced-repetition tests
  for schedule changes.
- Timer solves store the raw stopwatch time in `totalTimeMs`; `penalty` is
  stored separately and applied exactly once for display and statistics.
  Legacy v7 `+2` timer rows had the penalty baked into the time; the migration
  removes it. Do not bake penalties into newly recorded solves.
- Timer statistics use the most recent N chronological attempts with WCA
  best/worst trimming and `DNF = Infinity`. Timer attempts have no WCA
  inspection: the configured hold duration only arms the start.
- The timer FSM and rAF display live in `src/lib/timer/`; keep Space/Escape
  from hijacking form controls, buttons, open dialogs, or open select menus.
  The timer page must remain fixed-height with only history internals scrolling.

## UI, imports, and algorithm correctness

- Follow the existing React component patterns, Tailwind CSS v4 utilities,
  and shared Radix-based components in `src/components/ui/`. Use Lucide icons
  and Sonner toasts consistently with nearby code.
- Keep data tables searchable/filterable and usable for large algorithm lists;
  use the existing filter helpers and table patterns instead of creating
  feature-specific duplicate filtering rules.
- CSV import/export code lives in `src/lib/csv/`; preserve validation and
  user-facing error reporting when changing its formats.
- Algorithm verification status is 3-Style-only; OP/M2 are unsupported. Seeded
  3-Style rows matching the audited catalog are trusted valid, while algorithm
  edits and changed CSV rows reset to unverified. Keep the exact verified
  algorithm text so stale results cannot show as valid.
- Algorithm and scramble correctness is domain-sensitive. Before changing
  move parsing, cube state, buffers, or verification, inspect the relevant
  tests in `src/lib/cube/` and `src/lib/verification/`. Preserve support for
  configured buffers and the three solving methods; do not treat a
  syntactically valid move string as proof that an algorithm solves the
  intended target.
- The scramble trainer is fully settings-driven: read `primaryMethod`,
  `cornerBuffer`, `edgeBuffer`, and `parityEdgeSwap` from the settings store;
  do not add page-local method/buffer/parity selectors. Verify only 3-Style;
  OP/M2 are explicit placeholders. Pass buffers and parity swap explicitly to
  `buildExpectedLettersFromScramble`. Targets are structured memo paths with
  separate edges, corners, flips, twists, and parity, and
  `verifyMemoTarget(submission, method, target)` checks the submitted edges,
  corners, flips, and twists against the cube state; parity is applied
  automatically to edge validation and is not a submitted section. 333bf wide
  turns must be normalized by cube centers before tracing; do not strip
  suffixes or normalize inside the algorithm validator.
  Buffer-piece flips/twists and buffer targets are omitted, buffer-entry
  cycles are invalid, and non-buffer cycles are start-agnostic only at a
  genuinely unsolved break-in sticker.
- The 3-Style validator page (`/algorithms/validator`) may test any buffer via
  the shared `BufferSelect` (labels use `formatStickerLabel`, e.g. `C (UFR)`)
  and accepts bracket-less commutators/conjugations through
  `normalizeAlgorithmInput`. Keep validator hints, leaf-move counts, and
  buffer-aware tests aligned with these behaviors.
- Keep keyboard controls accessible: avoid hijacking keys while focus is in
  inputs, textareas, selects, buttons, editable content, or dialogs. Preserve
  visible labels and accessible names for interactive controls.

## Change workflow

1. Read the implementation and adjacent tests before editing; use current
   source as the authority when it differs from older design notes.
2. Make the smallest complete change that preserves existing data and behavior.
3. Update directly related tests and documentation when behavior or data
   formats change.
4. Run focused tests and relevant lint/build checks. Review `git diff` and
   `git diff --check`; do not revert unrelated user changes.
