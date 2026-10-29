# Design Stage 6: Future Enhancement Backlog

## Purpose

This document captures the features that were intentionally deferred or left as future enhancements after the implemented phases (Phase 1 through Phase 5). These items were identified from the project implementation plan and from the current app baseline, and they represent the next layer of product maturity beyond the functional local-first trainer that is already in place.

The backlog is prioritized to help future work focus on the highest-value improvements first, especially around verification fidelity, advanced analytics, and platform capabilities.

---

## Priority Legend

- P0: Must-finish next
- P1: High value / likely next milestone
- P2: Stretch / advanced roadmap
- Partially implemented: foundational work exists but the feature is not yet complete
- Completed: the feature is implemented and no longer needs to remain in the deferred backlog

## Completed items

The following work is now implemented and should no longer be treated as future backlog items:

- Phase 5 cube-state verification engine
- Phase 5 method-specific memo cycle conversion
- Phase 5 parity / flip / twist diagnostics
- Official WCA random-state 333bf scrambles via `cubing.js` (with random-move fallback), wired into the timer and scramble trainer

---

## P0 — Must-finish next

### 1. True cube-state verification engine for Phase 5
- Phase: 5
- Status: Completed in practical app scope
- Summary: The app now uses `cubing.js` kpuzzle state plus a Speffz letter-state layer with scramble cycle tracing to support verification work, replacing the earlier raw memo-set check.
- Why this is no longer deferred: The verification engine foundation is implemented and integrated into the trainer flow.
- Required outcomes:
  - parse scramble into a virtual cube state
  - apply user memo cycles to that state
  - detect solved vs unsolved states
  - identify wrong pieces, wrong stickers, parity issues, and cycle breaks
- Acceptance criteria:
  - correct memo passes consistently
  - incorrect memo fails with actionable feedback
  - parity and cycle errors are explicitly diagnosed

### 2. Phase-5 method-specific cycle conversion (OP / M2 / 3-Style)
- Phase: 5
- Status: Completed in practical app scope
- Summary: Memo input is now parsed by method and converted into method-appropriate target groups for verification.
- Why this is no longer deferred: The app can normalize and compare memo targets by method using the verification adapter.
- Required outcomes:
  - OP cycle interpretation for target pieces
  - M2 cycle interpretation for relevant pieces
  - 3-Style letter-pair cycle handling
- Acceptance criteria:
  - each method produces the correct cycle representation for known scramble cases
  - different methods produce distinct, expected verification behavior

### 3. Full parity, flip, and twist diagnostics
- Phase: 5
- Status: Completed in practical app scope
- Summary: The verification engine now provides richer mismatch diagnostics, including parity-like, cycle, and orientation warnings.
- Why this is no longer deferred: The verification output now includes more specific mismatch reasons beyond a generic missing/extras summary.
- Required outcomes:
  - parity warning analysis
  - flip/twist classification
  - wrong-target diagnosis on a specific piece
  - cycle-break explanation
- Acceptance criteria:
  - failure reasons are specific, actionable, and method-aware
  - the output reads like a teachable verification report rather than a generic mismatch message

---

## P1 — High-value next milestone

### 4. Full solution reveal and cycle animation
- Phase: 5
- Status: Partially implemented
- Summary: The app now includes a reveal panel with a cycle trace view, but it still lacks the deeper 3D cube animation and full guided solution experience described by the roadmap.
- Why it is not fully deferred: Core teaching support is already in place; the remaining work is around richer visualization and better explanation of the full cycle path.
- Required outcomes:
  - reveal one valid complete memo for a scramble
  - optionally show the cycle with a 3D cube viewer
  - support teaching mode for users learning the approach
- Acceptance criteria:
  - users can inspect the correct memo after a failed attempt
  - an animation clearly maps the cycle to the cube state

### 5. Advanced algorithm verification tooling
- Phase: 3
- Status: Completed
- Summary: The dedicated `/algorithms/validator` page is backed by real puzzle verification: sequences are parsed with `cubing/alg`, applied to the 3x3x3 kpuzzle state through the letter-state layer, and classified against the selected buffer/target pair for 3-Style (standard, reversed, mismatched, wrong-cycle, same-piece, side-effect cases). It defaults to the user's settings buffer, can test any A–X buffer with location labels such as `C (UFR)`, normalizes bracket-less commutators/conjugations, and counts leaf moves. OP/M2 stay structural-only until those built-in placeholder algorithms are replaced.
- Why it is not fully deferred: Validation helpers and the user-facing checker are already in place, and the remaining work is expanding them into a stronger algorithm teaching tool.
- Required outcomes:
  - parse algs and evaluate their effect on target pieces
  - validate against selected buffer and piece type
  - surface incorrect algorithm behavior
- Acceptance criteria:
  - users can test custom algorithms against the internal state engine
  - the tool can reject invalid or mis-targeted algorithms

### 6. Advanced timer analytics and trend reporting
- Phase: 4
- Status: In progress
- Summary: The stats page now shows rolling averages, median, recent best/worst, visual solve bars, and a recent-session breakdown. Richer historical and cross-trainer analysis remains.
- Why it is not fully deferred: The core timer data model is already present; the current work is expanding it into a more actionable analytics experience.
- Required outcomes:
  - extended solve statistics
  - average trend analysis over sessions
  - richer insights for skill progression
- Acceptance criteria:
  - users can review performance over time
  - stats reflect penalties, session slices, and historical trends

### 7. Full SM-2 spaced repetition for memo and algorithm review
- Phase: 2 / 3
- Status: In progress
- Summary: The app now has a stronger review scheduler and stores review timing metadata, but it is still evolving toward a fuller SM-2 workflow across both memo and algorithm drills.
- Why it is not fully deferred: The core scheduling helper is in place and is now used in review updates, while the remaining work is broader adoption across all trainer flows and more nuanced difficulty weighting.
- Required outcomes:
  - review intervals based on difficulty and success pattern
  - weighted card repetition frequency
  - better prioritization of difficult pairs and algorithms
- Acceptance criteria:
  - difficult items show up more often over time
  - review scheduling is consistent with spaced repetition logic

### 8. Official or stronger scramble generation fidelity
- Phase: 5
- Status: Completed
- Summary: Scramble generation now uses official WCA random-state 333bf scrambles via `cubing.js` (`randomScrambleForEvent("333bf")`), with a random-move fallback that avoids consecutive same/opposite faces. Both the timer and scramble trainer load scrambles asynchronously. The trainer applies wide turns in full and normalizes by cube centers before tracing.
- Required outcomes:
  - deterministic quality checks on scramble generation
  - better random-state handling
  - stronger practice realism for BLD training
- Acceptance criteria:
  - scramble generation is stable, valid, and realistic enough for training use

---

## P2 — Stretch / long-term roadmap

### 9. Smart cube support via Web Bluetooth
- Phase: 1 (future architecture)
- Status: Deferred
- Summary: Connect to GAN / MoYu smart cubes via Web Bluetooth to automatically detect cube moves.
- Why deferred: Explicitly called out as a future feature because it adds significant complexity.
- Required outcomes:
  - smart cube pairing and connection
  - move stream capture
  - integration with the virtual cube and trainer flows
- Acceptance criteria:
  - the app can detect live moves without manual input

### 10. Cloud sync and backup path
- Phase: 1+ future
- Status: Deferred
- Summary: Add a sync layer to back up or share user data across devices.
- Why deferred: The current app is intentionally local-first and offline-first.
- Required outcomes:
  - secure sync model
  - local-first data integrity
  - conflict handling between devices
- Acceptance criteria:
  - user data can migrate or sync without data loss

### 11. Richer cube visualization and teaching UI
- Phases: 3 / 5
- Status: Deferred
- Summary: Deeper in-app cube visuals, improved teaching overlays, and richer transitions between algorithm review and verification.
- Why deferred: The project calls for a polished educational experience but the app remains a practical baseline.
- Required outcomes:
  - more explicit teaching overlays
  - better animation for algorithm review
  - clearer visual mapping from memos to cube pieces
- Acceptance criteria:
  - new users can understand cube state changes more easily

### 12. Audio, haptics, and UX polish for training flow
- Phases: 2 / 4 / 5
- Status: In progress
- Summary: A global keyboard shortcut help dialog is being added alongside existing timer and algorithm controls; audio, haptics, and broader training-flow polish remain.
- Why it is not fully deferred: The shortcut help is now implemented, while the larger feedback and polish scope remains.
- Required outcomes:
  - refined keybinding support
  - feedback for correct/incorrect attempts
  - more usable flow under practice conditions
- Acceptance criteria:
  - the training experience feels fast and clear under real use

### 13. Deep stats dashboard and historical performance views
- Phase: 4+
- Status: In progress
- Summary: The stats page now includes rolling windows, trend bars, and recent timer-session summaries. Full historical charting and cross-trainer progress are still future work.
- Why it is not fully deferred: The main foundation is already in place; the missing work is the richer dashboarding and longer-term comparisons the roadmap envisions.
- Required outcomes:
  - chart-based performance views
  - historical session summaries
  - cross-trainer progress tracking
- Acceptance criteria:
  - users can inspect long-term trend data and improvement over time

### 14. Wider onboarding and educational content
- Phase: 1+
- Status: Deferred
- Summary: Expand the tutorial system and beginner guidance beyond the basics of the current app.
- Why deferred: The app has onboarding and seed data, but the full learning path is still not comprehensive.
- Required outcomes:
  - beginner tutorials
  - method explainers
  - guided practice paths
- Acceptance criteria:
  - a new user can follow a structured path from basic memo concepts to advanced blindfold practice

---

## Phase-by-phase deferred summary

### Phase 1 deferred items
- smart cube support
- cloud sync path
- deeper onboarding support

### Phase 2 deferred items
- full SM-2 spaced repetition
- richer memo analytics
- trainer polish and advanced UX workflow

### Phase 3 deferred items
- cube animation for algorithm review
- richer algorithm validation/editing flows

### Phase 4 deferred items
- advanced timer analytics
- deeper csTimer-like features
- richer historical session insights

### Phase 5 remaining deferred items
- solution reveal and cycle animation
- stronger scramble fidelity and verification test coverage
- broader educational visualizations for the verification process

---

## Recommended execution order (updated based on current codebase analysis)

### Immediate (P0 — blocks clean CI / low effort)
1. Complete Home page quick-start guide content

### High-value next milestone (P1 — core training quality)
3. Add 3D cube animation for scramble solution reveal (integrate `twisty-player` in ScrambleTrainer solution panel)
4. Expand SM-2 review queue UI (due cards view, dedicated review sessions) — data model exists in `spaced-repetition.ts`

### Medium-term polish (P2 — analytics & content)
5. Add Recharts for historical trend charts (only if CSS bars become limiting; `StatsPage` uses CSS bars currently)
6. Write tutorial content for `/learn` pages (Speffz, OP, M2, 3-Style, first solve guide) — currently `ComingSoonPage`
7. Add audio/haptics for timer and trainers (start/stop sounds, correct/incorrect feedback)
8. Implement cross-trainer statistics (memo/algorithm/scramble trainer analytics in `StatsPage`)

### Long-term / stretch (P3 — platform features)
9. Smart cube support via Web Bluetooth (GAN/MoYu) — architecture doesn't preclude
10. Cloud sync and backup layer — local-first by design
11. Richer cube visualization: BLD stickering, 2D net with highlighted targets, teaching overlays

## Phase 6 implementation-plan tracking

This section records progress against the Phase 6 checklist in `design/implementation-plan.md`. Tutorial writing is intentionally excluded from implementation until its educational content can be authored manually.

| Phase 6 task | Status | Progress / remaining work |
|---|---|---|
| Statistics dashboard | In progress | Existing dashboard extended with solve trends and recent timer-session summaries; richer historical and cross-trainer analysis remains. |
| Chart library | Implemented without dependency | Simple CSS-based trend bars are used; no chart package was added. Add a charting dependency only if later views require it. |
| Tutorial pages | Deferred by request | Content is to be written manually; existing learning pages are not being expanded in this pass. |
| Home/landing page | In progress | Replaced stale “trainers land in later phases” copy and added a statistics link; a fuller quick-start guide remains. |
| Command palette | Implemented | Ctrl/⌘+K and the Search button open a palette that searches routes, algorithms, and memo pairs with arrow/Enter navigation. Component tests and production-browser smoke check pass. |
| PWA setup | In progress | Existing service-worker registration and generated precache are retained; install prompt and online/offline status UI added. Production preview reloaded `/stats` successfully with network disabled. Actual install-prompt availability is browser-dependent and remains to be checked on an install-eligible browser. |
| Keyboard shortcut cheat sheet | Implemented | `?` and the visible Shortcuts button open the help dialog; it documents the command palette, timer, and algorithm-trainer shortcuts. Timer and algorithm handlers avoid editable controls/dialogs. Component tests and a production-browser smoke check pass. |
| Final testing & polish | In progress | Full tests (132 passing across 25 files), production build, and full `npm run lint` pass. Cross-browser testing remains. |

This ordered work complements the earlier product backlog: it closes practical Phase 6 integration gaps while preserving the remaining advanced trainer features and long-term platform work above.
