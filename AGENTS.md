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
- `src/stores/`: Zustand settings, timer, session, and trainer state.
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
- Speffz uses the 24 letters A–X. `allLetterPairs()` generates 576 ordered
  pairs, but default memo seeding deliberately excludes same-letter pairs.
  Users may create custom pairs. Default algorithms are built from the
  catalog's `cornersAlgorithm` and `edgesAlgorithm` entries, plus a small
  sample of OP/M2 algorithms; do not assume the sample set is exhaustive.
- `TrainingSubset.items` stores record IDs. A missing active subset means
  “all records”; a selected subset filters by its stored IDs. Keep manager,
  editor, and trainer behavior consistent when changing subset logic.
- Settings use persisted Zustand state (`blind-cubing-settings`); timer,
  session, and active trainer selection have separate stores. Check whether a
  value belongs in persistent settings, IndexedDB, or ephemeral store state
  before adding it.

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
- The memo manager table shows the active subset, while the create/edit
  subset dialog searches and selects from the full pair list. Its “select all”
  control applies to the currently visible filtered rows.
- Algorithm training uses the configured primary method and optional
  algorithm subset. Progressive reveal and keyboard controls should not
  interfere with typing in form controls or interacting with dialogs.
- Live IndexedDB updates can reorder or refresh trainer data. Keep the active
  training item stable by ID rather than relying only on an array index.
- Keep memo scheduling isolated from algorithm scheduling unless a behavior
  change is explicitly intended. Use and extend the spaced-repetition tests
  for schedule changes.

## UI, imports, and algorithm correctness

- Follow the existing React component patterns, Tailwind CSS v4 utilities,
  and shared Radix-based components in `src/components/ui/`. Use Lucide icons
  and Sonner toasts consistently with nearby code.
- Keep data tables searchable/filterable and usable for large algorithm lists;
  use the existing filter helpers and table patterns instead of creating
  feature-specific duplicate filtering rules.
- CSV import/export code lives in `src/lib/csv/`; preserve validation and
  user-facing error reporting when changing its formats.
- Algorithm and scramble correctness is domain-sensitive. Before changing
  move parsing, cube state, buffers, or verification, inspect the relevant
  tests in `src/lib/cube/` and `src/lib/verification/`. Preserve support for
  configured buffers and the three solving methods; do not treat a
  syntactically valid move string as proof that an algorithm solves the
  intended target.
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
