# Cube state model plan

This doc is the working reference for replacing the naive cube engine with
`cubing.js` (puzzle execution) plus a custom Speffz/BLD letter-state layer.
It records the verified technical findings, the phased task list, and the
decisions that constrain the work. Treat completed sections as historical
record; do not re-derive what is marked verified.

## Objective

Use `cubing.js` v0.66.1 as the puzzle core (`cubing/alg` for parsing,
`cubing/kpuzzle` for state execution, `randomScrambleForEvent("333bf")` for
WCA scrambles) and build a custom Speffz/BLD model layer on top. This
replaces `src/lib/cube/cube-state.ts` (naive engine; removed in Phase 2/3)
and unblocks:

- full catalog validation of the 817-row `default-letter-pair-info.json`
  (Phase 4),
- a deeper algorithm validator (Step 2).

The app remains local-first; no runtime dependency is added to the shipped
`letter-state` module beyond type-only imports.

## Key findings (verified this session)

All line references are to
`node_modules/cubing/dist/lib/cubing/chunks/twisty-dynamic-3d-HSYJR5CM.js`
unless noted.

1. Visual placement formula (`onPositionChange`, lines 742-773): for the
   piece occupying slot `i` with orientation `o`, the cubie mesh matrix is
   `pieceDefs[i].matrix * orientationRotation[o]`. Sticker `k` of that piece
   sits at local position `axesInfo[cubieStickerOrder[k]].vector` where
   `cubieStickerOrder = [U, F, R]` (line 317). The sticker's world
   direction is `R(pieceDefs[i].quaternion) * orientationRotation[o] *
   axesInfo[k]`; the face it lands on is the `axesInfo` vector parallel to
   that direction. Placement is a function of (slot, orientation) alone.

2. `pieceDefs` names are the sticker order. Corner slots
   `["UFR","URB","UBL","ULF","DRF","DFL","DLB","DBR"]`; edge slots
   `["UF","UR","UB","UL","DF","DR","DB","DL","FR","FL","BR","BL"]`.
   cubing.js uses "URB" where `speffz.ts` uses "UBR" (same piece, same
   sticker order); the two schemes map 1:1. Correction: the `speffz.ts`
   `CORNER_PIECES`/`EDGE_PIECES` letter arrays are NOT uniformly in this
   sticker order (8 mismatches: corner DRF; edges DF, DR, DB, DL, FL, BR,
   BL). They are only consumed order-insensitively by
   `otherStickersOnPiece`, so leave them unchanged; sticker letters for
   the model are matched by face instead.

3. `orientationRotation` (lines 297-316): CORNERS = rotation about axis
   `(1,1,1)` (UFR diagonal) by `-o*120deg`; EDGES = rotation about `(0,1,1)`
   (UF diagonal) by `-o*180deg`.

4. kpuzzle transformation semantics
   (`node_modules/cubing/dist/lib/cubing/chunks/chunk-LBER75W4.js`,
   ~lines 49-83): `newPieces[idx] = oldPieces[permutation[idx]]`;
   `newOrientation[idx] = (oldOrientation[permutation[idx]] +
   orientationDelta[idx]) % mod`. The 3x3x3 move definitions live in
   `chunk-IIJFVP3K.js`; consume them via `cube3x3x3.kpuzzle()` rather than
   hand-copying.

5. `three@0.170.0` is installed (a cubing.js dependency). The derivation
   script can import `Quaternion`/`Matrix4`/`Vector3` directly and replicate
   the renderer math exactly; no hand-rolled frame conversion.

6. Correction to earlier approach: do NOT derive the placement table from
   hand-derived move rotation matrices. Instead, replicate the exact
   `pieceDefs`/`orientationRotation`/`axesInfo` code from the renderer
   chunk and read off which face each sticker lands on for every (slot,
   orientation). Hand-derived move matrices remain only as a cross-check
   (apply known moves via kpuzzle, compute resulting letter permutation,
   compare against known transfer cases).

7. Model-layer design (implemented in `src/lib/cube/letter-state.ts`):
   hardcoded uniform `STICKER_TO_FACE[pieceType][o][k] = slot-name face
   index` tables (corners `[[0,1,2],[2,0,1],[1,2,0]]`, edges
   `[[0,1],[1,0]]`); `PIECE_STICKER_LETTERS[slot][k]` hardcoded in cubing
   sticker order and verified against the canonical speffz sticker data by
   face matching in tests; `LETTER_POSITION` derived from it at module
   init; queries `occupantAt(positionLetter)` and
   `letterPermutation(pieceType, orbitData)` returning `Record<SpeffzLetter,
   SpeffzLetter>` (pull-back: `permutation[letter]` = occupant now at that
   position; cycle tracing follows the permutation directly). `ORBIT_NAME`
   maps piece type to `CORNERS`/`EDGES`. No runtime cubing/three dependency
   in shipped code.

## Vite config (Phase 0, required, already applied)

`build.target: "es2022"`; `optimizeDeps.exclude: ["cubing"]`;
`build.modulePreload: false`; `build.cssCodeSplit: false`; manualChunks
routing `preload-helper` to the `vite-preload` chunk. Reason: the scrambler
worker entry otherwise pulls the app entry chunk (DOM bootstrap) and fails
to instantiate.

## Verified cubing.js facts

- v0.66.1, MPL-2.0, ES2022; `cube3x3x3.kpuzzle()` static/cached.
- Orbits: EDGES 12/2, CORNERS 8/3, CENTERS 6/4.
- Native moves: `U y x L F R B D z M E S u l f r b d`.
- API: `algToTransformation`, `defaultPattern()`,
  `KPattern.applyAlg/applyTransformation/applyMove/isIdentical`,
  `patternData`.
- Scrambles are worker-only in the app (Node fails "no more fallbacks").
- Not TNoodle-identical (acceptable for unofficial use).
- Identities: `r == Rw == R M'`; `u == U E'`; `x == R M' L'`;
  `M == L' x' R`; `x R x' == R`; `x y x' == z`; `y == U E' D'`;
  `z == F S B'`; `(R U R' U')6` solved.

## Speffz reference (`src/lib/cube/speffz.ts`)

- CORNER_PIECES: UBL:[A,R,E], UBR:[B,N,Q], UFR:[C,J,M], UFL:[D,F,I],
  DFL:[U,L,G], DFR:[V,K,P], DBR:[W,T,O], DBL:[X,H,S].
- EDGE_PIECES: UB:[A,Q], UR:[B,M], UF:[C,I], UL:[D,E], FL:[F,L],
  DL:[G,X], BL:[H,R], FR:[J,P], DF:[K,U], BR:[N,T], DR:[O,V], DB:[S,W].
- `DEFAULT_BUFFERS["3style"]` = corner "C", edge "C" (line 133); the corner
  value was fixed from "A" to "C" in Phase 1.5.

## Catalog reference

`src/data/default-letter-pair-info.json` keyed by first letter to
`{word, edgesAlgorithm?, cornersAlgorithm?}`; 817 algorithms (440 edge /
377 corner). Known anomalies: ~29 malformed rows unparseable even with
`cubing/alg` (unbalanced brackets, `(...)2`, top-level `X : Y` conjugates,
empty strings); wrong-cycle suspects NE, OU, WD, GH, NL, MA, VD (edge) and
AI, SI, TN, NT, GH, WL (corner); S slice = {UR, UL, DR, DL}. Phase 4 is
anomaly-list-only; fixes and a strict parser are Step 2.

## User decisions (final)

- Buffer correction migrates everything EXCEPT settings: fix
  `DEFAULT_BUFFERS`, rename `3style:corner:A:*` to `:C:*` including
  user-created rows, rewrite references in `algorithms.id`/`buffer`,
  `subsets.items`, `solves.algorithmId`. No persisted-settings migration
  ("fix it so a new user has the correct values but don't worry about
  existing ones").
- Fake OP/M2 seeds left exactly as-is; no OP/M2 validator semantics until
  they are replaced.
- Collision policy: if `3style:corner:C:*` exists for a target, keep it and
  leave the conflicting `:A:*` row untouched.
- No code comments unless asked.

## Phased task list

### Phase 0 — integration spike (complete)

Upgraded cubing; created `model.ts`, `wca-scramble.ts`, `model.test.ts`;
applied Vite config changes; verified via headless Edge CDP (real 333bf
scramble, `three` not bundled, PWA precache complete, worker entry clean).
All checks green: 89 tests / 21 files, lint clean, build clean.

### Phase 1 — letter-state model (complete)

- Derivation ran as a temporary vitest file (adapted from the planned
  `tmp-derive-letter-model.mjs` because Node 21 cannot import the TS
  `speffz.ts`); it replicated the renderer math (`t()`, `r`,
  `firstPiecePosition`, `orientationRotation`, `axesInfo` vectors,
  `cubieStickerOrder`, `pieceDefs`) and was deleted after use.
- Derived results: placement is uniform per orbit — corners
  `[[0,1,2],[2,0,1],[1,2,0]]`, edges `[[0,1],[1,0]]` (sticker index to
  slot-name face index). `PIECE_STICKER_LETTERS` matched by face, not by
  the `speffz.ts` array order (see key finding #2). `LETTER_POSITION`
  values emitted and cross-checked.
- Hand-derived single-move letter permutations for U, R, F, L, B (corners
  and edges) and anchors (U: A->B, R: B->T, F: D->M) were validated against
  the renderer-derived model before becoming fixtures. U/R/F/L/B together
  cover every corner and edge slot.
- `src/lib/cube/letter-state.ts` implements the model; no runtime
  cubing/three imports.
- `src/lib/cube/letter-state.test.ts` covers: sticker letters vs canonical
  speffz data (face + piece for every slot/letter), letter-position
  inversion, solved identity, hand-verified anchors, all ten
  single-move fixtures, sexy x 6 identity, and pull-back composition
  (`R U` = `P_R` o `P_U`).
- Checks: 101 tests / 22 files passed, lint clean, production build clean.

### Phase 1.5 — buffer fix + seed migration (complete)

- `DEFAULT_BUFFERS["3style"].corner` changed "A" to "C" (`speffz.ts`).
- Fresh 3style corner seeds now use `3style:corner:C:*` with buffer "C"
  (`seed-data.ts`).
- `SEED_VERSION` bumped "2" to "3"; `ensureSeedData` migrates
  `3style:corner:A:*` rows for previous seed versions "1"/"2": algorithm
  rows are renamed to `3style:corner:C:*` and tagged buffer "C", and
  `subsets.items` / `solves.algorithmId` references are rewritten.
  Collision policy: when a `3style:corner:C:<target>` row already exists,
  it is kept and the conflicting `:A:` row is left untouched.
- `AlgorithmCreateDialog` buffer select now defaults to
  `DEFAULT_BUFFERS[method][pieceType]` and resets to the method/piece-type
  default when either select changes.
- OP/M2 placeholder seeds untouched; no settings-store migration.
- Tests: `seed-data.test.ts` now runs against `fake-indexeddb` (new
  devDependency) and covers fresh seeding, version-2 rename with
  references, version-1 rename, and collision handling. Full suite: 94
  tests passed, lint clean, production build clean.

### Phase 2/3 — consumer migration + naive engine deletion (complete)

- `src/lib/cube/cycle-tracer.ts` rewritten around `letterPermutation` +
  `occupantAt`; `traceLetterCycles` returns per-buffer cycles, targets, and
  summary text (buffer-cycle targets exclude the buffer; break-in cycles
  include it).
- `src/lib/verification/verifier.ts` initially compared the parsed memo
  against traced target sets synchronously (`verifyMemoTarget`). This was
  superseded by the structured path validation in Step 4.
- `src/lib/cube/scramble-trainer.ts` builds real targets from a kpuzzle
  pattern (`buildExpectedLettersFromScramble(scramble, method)`, async); the
  fake oracle is gone.
- `src/lib/cube/cube-state.ts` (+ test) and `src/lib/cube/scramble.ts`
  (duplicate generators) deleted. `src/lib/cube/wca-scramble.ts` provides
  async `generateScramble` (WCA 333bf via `cubing.js`, random-move fallback).
- `ScrambleTrainer.tsx` and `TimerPage.tsx` load scrambles asynchronously;
  the trainer verifies synchronously against the traced target and displays
  the method's edge buffer from `DEFAULT_BUFFERS` (later replaced by
  settings-driven method and buffers; see Step 3).
- Updated `design/implementation-plan.md` (lines 26/451/703/816 and the
  deferred/next-step scramble entries) and
  `design/stage-6-future-enhancements.md` (scramble fidelity item marked
  completed; verifier item now references the letter-state engine).
- `src/pages/Home.tsx` and `src/pages/settings/SettingsPage.tsx` buffer
  display/setter usages follow `DEFAULT_BUFFERS`.
- `wca-scramble.ts` applies
  `setSearchDebug({ prioritizeEsbuildWorkaroundForWorkerInstantiation: true })`
  (lazy `cubing/search` import, once) before the first scramble. Without this,
  the default `import.meta.resolve` probe requests an unhashed
  `search-worker-entry.js`, logs a MIME console error, and only succeeds via
  the esbuild-workaround fallback.
- Production smoke test via headless Edge CDP (fresh profile): real WCA
  scrambles render on `/scramble-trainer` and `/timer`, letter tracing produces
  40-44 targets, "Fill with answer" + "Verify memo" shows the success state,
  no page exceptions, no worker MIME errors. The same flow was verified
  against the dev server (`npm run dev`).
- Checks: 110 tests / 23 files passed, lint clean, production build clean.

### Phase 4 — catalog validation (complete)

- Validated `src/data/default-letter-pair-info.json` via a temporary
  kpuzzle-based recon run; no data edits were made. Results and the review
  worklist live in `design/catalog-anomalies.md`.
- Structure: 24 first keys A–X, 552 rows, 817 algorithms (440 edge, 377
  corner), 58 word-only rows, no empty words, no same-letter rows.
- Convention confirmed: for pair `XY` a correct algorithm moves the buffer
  piece C -> X -> Y -> C (movement chain `[X, Y, C]`, standard memo order);
  786 of the 800 parseable rows followed it at recon time.
- Anomalies: 17 parse errors (8 missing closing brackets, 4 stray brackets,
  5 unwrapped `setup : alg` notations) and 14 semantic anomalies (4 reversed,
  8 wrong-cycle, 1 mismatched-cycle, 1 side-effects checks). This matches the
  suspected set: NE, OU, WD, GH edge + GH corner, NL, MA, VD, AI, KW, NT, TN,
  WL (edge parse + corner semantics).
- Permanent regression test `src/data/default-letter-pair-info.test.ts` (5
  tests) pins the structure, the exact malformed set, the exact anomaly map,
  sample known-good rows, and negative controls: the 24 OP/M2 placeholder
  algorithms from `buildDefaultAlgorithms()` must fail the 3-cycle check.
- Checks: 115 tests / 24 files passed, lint clean, production build clean.
- Mechanical fix pass applied 2026-10-17: all 17 parse slips repaired and the
  4 reversed rows inverted (commutator operands swapped, no new move grammar).
  Eleven user-supplied replacement algorithms were verified and applied on
  2026-10-19 (AI, DR, GH corner + edge, KW, MA, NL, NT, TN, WL corner, VD
  edge), bringing the state to 0 parse errors and 817/817 standard — no
  remaining anomalies. Details and updated strings:
  `design/catalog-anomalies.md`; the regression test pins were updated
  (malformed set and anomaly map both empty).

### Step 2 — validator deepening (complete)

- `src/lib/algorithms/algorithm-verifier.ts` no longer uses the syntactic
  `VALID_MOVE_PATTERN`. `verifyAlgorithmSequence` parses with `cubing/alg`
  and validates targets per method (A–X letters; 3style requires a distinct
  letter pair; OP/M2 allow one or two letters). `verifyAlgorithm` applies the
  sequence to the 3x3x3 kpuzzle — unknown moves such as `X Y Z` now fail —
  and for 3style runs `checkThreeCycle` with the configured buffer,
  reporting reversed, mismatched, wrong-cycle, same-piece, buffer-in-target,
  and side-effect cases.
- `AlgorithmManager.tsx` runs the async verifier from an effect with
  cancellation; the validator panel gained a piece-type select (3style only)
  and shows the move count plus the deep verdict. It later became a dedicated
  page with blank defaults and an arbitrary-buffer control (Step 3).
- New shared helper `src/lib/cube/three-cycle.ts` (+ tests) classifies
  no-op, same-piece, standard, reversed, mismatched-cycle, wrong-cycle, and
  side-effects; the catalog regression test now uses it, so validator and
  catalog checks share one implementation.
- OP/M2 stay structural-only (parse + move applicability) until those
  algorithms are replaced, per the standing decision.
- Checks: 132 tests / 25 files passed, lint clean, production build clean;
  headless-Edge smoke against the preview build (fresh profile) verified the
  panel: default example valid with "Clean 3-cycle", malformed input
  flagged, no console errors or exceptions.
- Remaining: none — all Phase 4 catalog anomalies are resolved (0 parse
  errors, 817/817 standard) and pinned in `default-letter-pair-info.test.ts`;
  see `design/catalog-anomalies.md`.

### Step 3 — settings-driven buffers (complete)

- `ScrambleTrainer.tsx` became fully settings-driven: `primaryMethod`,
  `cornerBuffer`, and `edgeBuffer` come from the settings store and are shown
  read-only. The target count shown at this stage was removed in Step 4.
- `buildExpectedLettersFromScramble` accepts explicit buffers and falls back to
  `DEFAULT_BUFFERS`; Step 4 extended its options with `parityEdgeSwap`.
- `verifyAlgorithm(..., buffer = DEFAULT_BUFFERS["3style"][pieceType])`
  deep-checks 3-Style against any A–X buffer and labels buffer conflicts with
  the sticker location, e.g. `C (UFR)`. OP/M2 remain structural-only.
- The validator UI starts blank, defaults its buffer to the user's settings
  buffer for the selected piece type, and shows regular, commutator, and
  combined-notation examples.
  `normalizeAlgorithmInput` wraps bracket-less `setup : alg` and `A , B`
  inputs in `[ ... ]`; the panel reports the interpreted sequence, and move
  counts use `experimentalLeafMoves()` (true leaf moves, not group nodes).
- Shared `BufferSelect` (`src/components/BufferSelect.tsx`) shows location
  labels (`C (UFR)`) and is reused by Settings, the create-algorithm dialog,
  and the validator.
- The validator now lives at `/algorithms/validator`
  (`src/pages/algorithms/AlgorithmValidator.tsx`), linked from the Algorithms
  header, the command palette, and a Home feature card. The inline card was
  removed from `AlgorithmManager.tsx`.
- Checks: 147 tests / 26 files passed, lint clean, production build clean.

### Step 4 - structured 3-Style scramble verification (complete)

- 333bf scrambles are applied in full and then normalized by center signatures
  to white-top/green-front (`normalize3x3x3Orientation` in `model.ts`). Wide
  turns are not stripped, and the algorithm validator stays normalization-free.
- `cycle-tracer.ts` returns structured paths per buffer: target letters, cycle
  summaries, buffer-entry detection, and a parity swap map. Buffer-piece
  flips/twists and buffer targets are omitted; a moved buffer piece means there
  is no buffer cycle; non-buffer cycles start at a valid break-in and include
  the closing letter.
- `scramble-trainer.ts` builds separate edge, corner, flip, twist, and parity
  sections; the default parity edge swap is `B` (UR), configurable in Settings
  with a piece-level selector that excludes the edge buffer. The page no longer
  shows a target count.
- `verifier.ts` walks each submitted section against the scrambled state,
  accepts alternate stickers and valid break-in paths, rejects buffer-entry
  cycles, and reports expected/missing/extra values per section. OP/M2 are
  unsupported placeholders.
- `ScrambleTrainer.tsx` uses separate inputs, explicit Verify, sectioned
  results, and reveal. `method-adapter.ts` and `diagnostics.ts` were removed as
  obsolete.
- Checks: 213 tests / 32 files passed, lint clean, production build clean.

## Locked UI directives (still in force)

- Algorithms trainer: no typed input; hold Space >= `timerHoldDurationMs`;
  Tab reveals; left/right arrows step one move; one hint review (SM-2
  quality 2); post-reveal Space times the same card; no DNF; Session panel
  fresh per mount; Delete recomputes best/last (excluding hintUsed); Esc
  resets timer only.
- Memo trainer: type word; Tab reveals page-wide; auto-focus; no
  "incorrect" feedback.
- Both trainers: circular chevron nav (`variant="outline" size="icon"`,
  `h-8 w-8 rounded-full`, absolute, `-translate-x/y-1/2 z-10`, aria-labels
  "Previous pair"/"Next pair") + Alt+arrow-key navigation.
- Shortcut help: split keycaps for combos, `isMacPlatform()`; Esc text
  "Reset the algorithm timer without recording".
- Subset deletion via `window.confirm`; FilterBuilder dialog always closes;
  no multiSelect; naming "Memo manager"/`AlgorithmManager`; no Popover;
  CSV format unchanged; keyboard guards ignore repeats/Ctrl/Meta; clicked
  buttons `blur()`.
- Locked files: `algorithm-notation.ts`, `platform.ts`,
  `AlgorithmTrainer.tsx`, `MemoTrainer.tsx`, `MemoManager.tsx`,
  `KeyboardShortcutHelp.tsx`, `FilterBuilder.tsx`.

## Environment notes

- Root: `C:\Users\Akash\Desktop\git\blind-cubing`; PowerShell shell; use
  `rg`/`node` (no grep/head/tail); Node v21.7.0 (EBADENGINE warnings only).
- Edge headless CDP tooling in
  `C:\Users\Akash\AppData\Local\Temp\opencode\` (`cdp-check.mjs`,
  `inspect-worker-entry.mjs`, `inspect-chunks.mjs`; Edge at
  `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`;
  `--remote-debugging-port=9222`, `--remote-allow-origins=*`,
  `node --experimental-websocket`).
- AGENTS.md: `src/lib/cube/` and `src/lib/verification/` are
  domain-sensitive; algorithm/memo-pair IDs are stable keys; seed changes
  require a `SEED_VERSION` bump and a deliberate migration that never
  overwrites user edits; no vestigial compatibility code.
