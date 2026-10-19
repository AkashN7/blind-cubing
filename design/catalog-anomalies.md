# Catalog anomalies — default-letter-pair-info.json

Phase 4 output for `design/cube-state-plan.md`. Mechanical fixes were applied
on 2026-10-17 (parse slips + reversed rows), and eleven user-supplied
replacement algorithms were verified and applied on 2026-10-19; every
catalog row now verifies as a standard 3-cycle.

## Scope and method

- Scope: algorithm strings in `src/data/default-letter-pair-info.json` only
  (all rows are 3style). The OP/M2 placeholder algorithms seeded from
  `src/db/seed-data.ts` are out of scope: they are known non-solutions and
  serve as negative-control fixtures in the regression test.
- Method: each algorithm is parsed with `cubing/alg` and applied to a solved
  3x3x3 via the kpuzzle in `src/lib/cube/model.ts`. The piece permutation,
  orientations, and the buffer (C) movement chain are read through
  `src/lib/cube/letter-state.ts` and classified with
  `src/lib/cube/three-cycle.ts`.
- Convention: for pair `XY`, a correct algorithm moves the piece at the
  buffer C to X, the piece at X to Y, and the piece at Y back to C (movement
  chain C -> X -> Y -> C, i.e. `[X, Y, C]`, standard memo order). All 817
  rows follow this convention.
- Enforcement: `src/data/default-letter-pair-info.test.ts` pins the exact
  semantic anomaly map, the empty malformed set, sample known-good rows, and
  the negative controls. Fixing a row (or adding a new one) fails the test
  until the pinned lists are updated deliberately.

## Summary

- 24 first keys A–X, 552 rows, 817 algorithms (440 edge, 377 corner),
  58 word-only rows, no empty words, no same-letter rows.
- 0 parse errors.
- 0 semantic anomalies; every algorithm verifies as a standard 3-cycle.
- Current state: 817 standard.

## A. Fixed: parse errors (17) — applied 2026-10-17

All malformed strings were repaired mechanically (missing/extra brackets,
unwrapped `setup : alg` notation). Every repaired row now parses; 16 classify
as standard immediately, and DR was later corrected with a user-supplied
replacement (section C).

### Missing closing bracket (8)

| Pair | Piece type | Old string | Fixed string |
| ---- | ---------- | ---------- | ------------ |
| BN | edge | `[U : [L' E L , U]` | `[U : [L' E L , U]]` |
| BP | edge | `[U : [L E' L' , U]` | `[U : [L E' L' , U]]` |
| DL | edge | `[U' : [R E2 R' , U']` | `[U' : [R E2 R' , U']]` |
| DR | edge | `[U' : [R E2 R' , U']` | `[U' : [R E2 R' , U']]` (later corrected in section C) |
| IN | corner | `[R' F' R D U : [U2 , R' D' R]` | `[R' F' R D U : [U2 , R' D' R]]` |
| NI | corner | `[R' F' R D U : [R' D' R , U2]` | `[R' F' R D U : [R' D' R , U2]]` |
| QK | edge | `[U' : [R' F' R , S]` | `[U' : [R' F' R , S]]` |
| UQ | edge | `[U : [R' F' R , S]` | `[U : [R' F' R , S]]` |

Note: DL and DR carried the identical malformed string; the repaired string
is correct for DL, and DR received a different algorithm in section C.

### Stray extra bracket (4)

| Pair | Piece type | Old string | Fixed string |
| ---- | ---------- | ---------- | ------------ |
| EQ | corner | `[R' , F' L F]]` | `[R' , F' L F]` |
| EX | edge | `[L F' L' , S]]` | `[L F' L' , S]` |
| OX | edge | `[R F R' , S']]` | `[R F R' , S']` |
| WL | edge | `[U L' U' , M2']]` | `[U L' U' , M2']` |

### Unwrapped `setup : alg` notation (5)

| Pair | Piece type | Old string | Fixed string |
| ---- | ---------- | ---------- | ------------ |
| ES | edge | `M' : (U M' U M)2` | `[M' : (U M' U M)2]` |
| MS | edge | `M' : (U' M' U' M)2` | `[M' : (U' M' U' M)2]` |
| SE | edge | `M2' : (U' M U' M')2` | `[M2' : (U' M U' M')2]` |
| SM | edge | `M2' : (U M U M')2` | `[M2' : (U M U M')2]` |
| IA | corner | `R' D R U' R : [F , R' U R U']` | `[R' D R U' R : [F , R' U R U']]` |

## B. Fixed: reversed rows (4) — applied 2026-10-17

These were the algorithms for the swapped pair (movement C -> second ->
first). Fixed by inverting the algorithm, which swaps the commutator
operands and restores movement C -> first -> second. All four now classify
as standard.

| Pair | Piece type | Old string | Fixed string |
| ---- | ---------- | ---------- | ------------ |
| NE | edge | `[L' F' : [E , L2]]` | `[L' F' : [L2 , E]]` |
| OU | edge | `[R' F : [E , R2]]` | `[R' F : [R2 , E]]` |
| WD | edge | `[l' M' : [U L U' , M2']]` | `[l' M' : [M2' , U L U']]` |
| SI | corner | `[D R' D : [F2 , D' R D R']]` | `[D R' D : [D' R D R' , F2]]` |

Note: NE/EN and the two occurrences of each string — only the reversed row
was changed; the row already holding the correct direction was untouched
(EN edge, UO edge, DW edge, IS corner).

## C. Fixed: replacement algorithms (11) — applied 2026-10-19

User-supplied corrections applied after verifying them against the movement
convention. All eleven classify as standard (3 pieces moved, movement
C->first->second->C).

| Pair | Piece type | Old string | Fixed string | Change |
| ---- | ---------- | ---------- | ------------ | ------ |
| AI | corner | `[r D' U : [R D R' , U2]]` | `[l' D' U : [R D R' , U2]]` | wide r -> wide l' |
| DR | edge | `[U' : [R E2 R' , U']]` | `[U' : [R' E2 R , U']]` | inner commutator mirrored |
| GH | corner | `[D R' : [F' , R D' R']]` | `[D R' : [F' , R D' R' D]]` | operand extended with D |
| GH | edge | `[U S U' , L']` | `[U S' U' , L']` | S -> S' |
| KW | corner | `[U R' D' : [U' , R' D R]]` | `[U R D' : [U' , R' D R]]` | setup R' D' -> R D' |
| MA | edge | `[U M U' : [M , U2]]` | `[U M U' : [M' , U2]]` | M -> M' |
| NL | edge | `[L2' : [E , L U' L']]` | `[L' : [L' E L , U]]` | replaced algorithm |
| NT | corner | `[R' F' R D' U : [R' D R , U2]]` | `[U D R : [U2 , R D' R']]` | replaced algorithm |
| TN | corner | `[R' F' R D' U' : [R' D R , U2]]` | `[U D R : [R D' R' , U2]]` | replaced algorithm |
| WL | corner | `[D' R2 : [R' U' R , D']]` | `[D R : [U' , R D' R']]` | replaced algorithm |
| VD | edge | `R' U' R U R U R U R U' R' U'` | `R' U' R U R U R U' R' U'` | sequence shortened by two moves |

## D. Notes

- All catalog anomalies are resolved: 0 parse errors, 0 semantic anomalies,
  817/817 standard (pinned in `src/data/default-letter-pair-info.test.ts`).
- Fixes preserved algorithm IDs and targets; only the `algorithm` strings
  changed.
- Mechanical-fix notes: 16 of 17 repairs were standard immediately (DR was
  corrected later); the four inversions keep the original setup moves and
  swap commutator operands, so no new move grammar was introduced.
