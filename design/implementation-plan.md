# BlindCubing — Implementation Plan

## Goal Description

Build a comprehensive, local-first web application for learning and training **blindfolded Rubik's cube solving (3BLD)**. The site targets users from absolute beginners to advanced solvers, supporting all three major methods: **Old Pochmann**, **M2**, and **3-Style**. It provides an integrated suite of training tools — memo word manager, flashcard drill, algorithm reference/trainer, scramble verification engine, and a full-featured timer — all unified under a polished, accessible UI with dark mode, keyboard shortcuts, and offline capability.

---

## Decisions & Assumptions

> [!NOTE]
> **Buffer Agnosticism**: The algorithm and scramble verification systems will be designed to work with **any buffer piece** configurable in settings. The default will be the most common buffers (Corners: UBL/A, Edges: DF/U for M2, UB/A for OP, UF/C for 3-Style), but users can change this. This means algorithm data must be structured per-buffer, and the cube simulation engine must be buffer-aware.

> [!NOTE]
> **Algorithm Data & Verification Tool**: The system will allow users to import their own algorithm sets via CSV. We will seed default 3-Style algorithms and memo words from the provided `helpers/default-letter-pair-info.json` file. We will also include an **Algorithm Verification Tool** that uses commutator notation to programmatically verify if an algorithm correctly cycles the intended pieces.

> [!NOTE]
> **Branding & PWA**: The application will be named **BlindCubing**. It will be built as a Progressive Web App (PWA) with full offline support included from Phase 1.

> [!NOTE]
> **Smart Cube Support (Future)**: The Web Bluetooth API can connect to GAN/MoYu smart cubes for automatic move detection. This is a high-value future feature but adds significant complexity. The plan excludes it from the initial build but the architecture will not preclude it.

> [!NOTE]
> **Detailed Implementation Choices (from Grill-Me)**:
> - **Training**: Spaced Repetition (SRS, based on SM-2) will be built into the trainers from the start.
> - **Verifier Engine**: `cubing.js` (`cubing/alg`, `cubing/kpuzzle`) is the puzzle core; a custom Speffz/BLD letter-state layer (`src/lib/cube/letter-state.ts`, `cycle-tracer.ts`) provides buffer-aware cycle tracing and memo verification.
> - **Scrambles**: The application will use official WCA random-state scrambles via `cubing.js`.
> - **Onboarding**: The database will automatically and silently seed the 576 default pairs and algorithms on first load so it's instantly usable.
> - **UI/Theme**: We will use a neutral, modern technical aesthetic (slate/zinc grays with a subtle indigo/blue accent) to keep the focus on the data and timer.

---

## Tech Stack

| Layer | Technology | Justification |
|:---|:---|:---|
| **Framework** | React 19 + TypeScript | Best ecosystem for data tables, UI components, custom element support (`<twisty-player>`) |
| **Build Tool** | Vite 6 | Fastest HMR, lean production bundles, excellent plugin ecosystem |
| **Routing** | React Router v7 | SPA routing with optional SSG prerendering for tutorial pages |
| **State Management** | Zustand | Lightweight (~1.1kB), store-based, accessible outside React render loop (critical for timer) |
| **Local Database** | Dexie.js v4 (IndexedDB) | Reactive queries via `useLiveQuery()`, gigabyte-scale storage, structured indexes, future cloud sync path |
| **Styling** | Tailwind CSS v4 + shadcn/ui | Utility-first CSS with accessible Radix UI primitives, built-in dark mode |
| **Data Tables** | @tanstack/react-table v8 + @tanstack/react-virtual | Sorting, filtering, column visibility, virtualized scrolling for 1000+ rows |
| **Cube Engine** | cubing.js (`<twisty-player>`, `cubing/alg`) | Industry standard: 3D visualization, algorithm parsing, commutator expansion |
| **CSV Handling** | PapaParse | Auto-detect delimiters, streaming parse, zero server dependency |
| **Keyboard Shortcuts** | react-hotkeys-hook | Declarative hotkey bindings, scoped to components |
| **Notifications** | Sonner | Lightweight toast notifications |
| **Icons** | Lucide React | Consistent, lightweight SVG icon set |
| **Deployment** | Cloudflare Pages | Unlimited free bandwidth, global edge CDN, zero-config SPA routing |

### Install Commands
```bash
# Initialize project
npm create vite@latest blind-cubing -- --template react-ts

# Core UI & Styling
npm install tailwindcss @tailwindcss/vite lucide-react clsx tailwind-merge

# State & Database
npm install zustand dexie dexie-react-hooks

# Cube Engine
npm install cubing

# Data Tables & Virtualization
npm install @tanstack/react-table @tanstack/react-virtual

# Routing
npm install react-router

# Utilities
npm install papaparse react-hotkeys-hook sonner
npm install -D @types/papaparse
```

---

## Architecture Overview

```mermaid
flowchart TD
    subgraph Pages ["Pages & Routes"]
        Home["/  Home & Landing"]
        Learn["/learn  Tutorials & Guides"]
        Memo["/memo  Letter Pair Manager"]
        MemoTrain["/memo/train  Memo Flashcard Trainer"]
        Algs["/algorithms  Algorithm Reference"]
        AlgTrain["/algorithms/train  Algorithm Trainer"]
        Scramble["/scramble-trainer  Scramble Trainer"]
        Timer["/timer  Full Solve Timer"]
        Stats["/stats  Statistics Dashboard"]
        Settings["/settings  User Settings"]
    end

    subgraph Core ["Core Engine Layer"]
        CubeEngine["Cube State Engine\n(Permutation + Orientation Vectors)"]
        ScrambleGen["Scramble Generator\n(Random-state / Random-moves)"]
        Verifier["Solution Verifier\n(State Simulation + Diagnostics)"]
        CycleTracer["Cycle Tracer\n(Speffz → Letter Pairs)"]
        AlgParser["Algorithm Parser\n(cubing/alg commutator expansion)"]
    end

    subgraph State ["State & Storage"]
        Zustand["Zustand Stores\n(Settings, Timer FSM, Active Session)"]
        Dexie["Dexie.js IndexedDB\n(Solves, Memo Words, Algorithms, Sessions)"]
    end

    subgraph UI ["Shared UI Components"]
        TimerComp["Timer Component\n(rAF + performance.now)"]
        CubeViz["Cube Visualizer\n(twisty-player + 2D SVG Net)"]
        DataTable["Data Table\n(TanStack Table + Virtual)"]
        Flashcard["Flashcard Engine\n(SRS scheduling)"]
    end

    Pages --> Core
    Pages --> UI
    UI --> State
    Core --> State
    State --> Dexie
```

---

## Database Schema

```typescript
// db.ts — Dexie.js v4 Database Definition

interface MemoPair {
  id: string;              // Letter pair key, e.g. "AB", "MC"
  word: string;            // Assigned memo word
  image?: string;          // Optional image URL or emoji
  notes?: string;          // User notes
  lastReviewed?: number;   // Timestamp for SRS
  interval?: number;       // SRS interval in days
  easeFactor?: number;     // SM-2 ease factor
  correctCount: number;    // Lifetime correct answers
  incorrectCount: number;  // Lifetime incorrect answers
}

interface Algorithm {
  id: string;              // Composite key: "{method}:{pieceType}:{buffer}:{targets}"
  method: 'op' | 'm2' | '3style';
  pieceType: 'corner' | 'edge';
  buffer: string;          // Speffz letter of buffer sticker
  target: string;          // Single letter (OP/M2) or letter pair (3-Style)
  algorithm: string;       // Move notation string
  setupMoves?: string;     // Setup moves (for OP)
  notes?: string;          // User notes
  status: 'new' | 'learning' | 'reviewing' | 'mastered';
  lastReviewed?: number;
  interval?: number;
  easeFactor?: number;
  correctCount: number;
  incorrectCount: number;
}

interface Solve {
  id?: number;             // Auto-increment
  sessionId: string;       // Session grouping
  trainerType: 'memo' | 'algorithm' | 'scramble' | 'timer';
  timestamp: number;       // Unix timestamp
  totalTimeMs: number;     // Total solve time
  memoTimeMs?: number;     // Memo phase split
  execTimeMs?: number;     // Execution phase split
  scramble?: string;       // Scramble string
  penalty: 'none' | '+2' | 'DNF';
  userMemo?: string;       // User's submitted memo (for scramble trainer)
  correct?: boolean;       // For trainers: was the answer correct?
  notes?: string;
}

interface Session {
  id: string;              // UUID
  name: string;            // User-defined name
  trainerType: 'memo' | 'algorithm' | 'scramble' | 'timer';
  method?: 'op' | 'm2' | '3style';
  createdAt: number;
  lastUsedAt: number;
}

interface TrainingSubset {
  id: string;              // UUID
  name: string;            // e.g. "First 50 letter pairs", "U-layer corners"
  type: 'memo' | 'algorithm';
  items: string[];         // Array of letter pair IDs or algorithm IDs
  createdAt: number;
}

// Dexie Store Definitions
// solves:       '++id, sessionId, trainerType, timestamp, correct'
// memoPairs:    'id, lastReviewed'
// algorithms:   'id, method, pieceType, buffer, target, status, lastReviewed'
// sessions:     'id, trainerType, lastUsedAt'
// subsets:      'id, type'
```

---

## Detailed Feature Specification

### Feature 1: Letter Pair → Memo Word Manager (`/memo`)

**Purpose**: A searchable, editable table of all 576 letter pairs (A-X × A-X) with assigned memo words.

#### UI Layout
```
┌─────────────────────────────────────────────────────────┐
│  Letter Pair Manager                          [Settings]│
├─────────────────────────────────────────────────────────┤
│  🔍 Search: [________________]    [Import CSV] [Export] │
│  Filter: [All ▾]  [A-F] [G-L] [M-R] [S-X] [Custom ▾]  │
├──────┬──────────┬───────┬───────────────────────────────┤
│  LP  │  Word    │ Stats │ Actions                       │
├──────┼──────────┼───────┼───────────────────────────────┤
│  AB  │  Arab    │ 12/15 │ [✏️ Edit] [📝 Notes]          │
│  AC  │  Ace     │  8/10 │ [✏️ Edit] [📝 Notes]          │
│  AD  │  Add     │  5/5  │ [✏️ Edit] [📝 Notes]          │
│  ...                                                    │
└─────────────────────────────────────────────────────────┘
│  [Select All] [Select None]  Selected: 47               │
│  [▶ Train Selected] [Create Subset from Selection]      │
└─────────────────────────────────────────────────────────┘
```

#### Key Behaviors
- **Search**: Searches both letter pairs AND memo words simultaneously. Typing "pea" finds "PB → Peanut Butter" as well as "PE → Pea"
- **Inline Editing**: Click any word cell to edit in-place. Press Enter to save, Escape to cancel
- **Bulk Selection**: Checkboxes on each row. Shift+click for range select. Quick-select buttons for alphabetical ranges
- **CSV Import**: Upload CSV with columns `letter_pair, word` (minimum). Supports additional columns: `notes`, `image`. Shows preview dialog before applying. Options: merge (update existing, add new) or replace all
- **CSV Export**: Exports all pairs or selected subset. Includes all user customizations
- **Subset Creation**: Select rows → "Create Subset" → name it → saved for use in Memo Trainer
- **Statistics Column**: Shows correct/total from flashcard training sessions

---

### Feature 2: Memo Flashcard Trainer (`/memo/train`)

**Purpose**: Flashcard-style drill for memorizing letter pair → word associations.

#### UI Layout
```
┌─────────────────────────────────────────────────────────┐
│  Memo Trainer                                           │
├─────────────────────────────────────────────────────────┤
│  Subset: [All Pairs ▾]  Mode: [LP→Word | Word→LP]      │
│  Progress: ████████░░░░  32/50                          │
├─────────────────────────────────────────────────────────┤
│                                                         │
│                    ┌──────────┐                          │
│                    │          │                          │
│                    │    MC    │    ← displayed prompt    │
│                    │          │                          │
│                    └──────────┘                          │
│                                                         │
│         Answer: [________________]  [Submit]            │
│                                                         │
│         ⏱ 2.3s                      [Skip] [Hint]       │
│                                                         │
├─────────────────────────────────────────────────────────┤
│  Last: MC → McDonald's ✅    Streak: 🔥 12              │
│  Session: 32/50 correct (64%)   Best streak: 🔥 28      │
└─────────────────────────────────────────────────────────┘
```

#### Key Behaviors
- **Two Modes**: 
  - *LP → Word*: Shows letter pair, user types the memo word
  - *Word → LP*: Shows the memo word, user types the letter pair
- **Subset Selection**: Dropdown to pick from saved subsets or "All Pairs"
- **Answer Validation**: Case-insensitive. Trims whitespace. Shows correct answer on wrong attempt with a brief delay before next card
- **Timing**: Per-card timer displayed. Average response time tracked
- **Keyboard-First**: Type answer + Enter to submit. No mouse needed during drilling
- **Session Stats**: Running accuracy, streak counter, session summary at end
- **SRS Integration (Future Enhancement)**: Cards scheduled using SM-2 algorithm. Difficult pairs shown more frequently
- **Timer**: Optional session timer for timed drills

---

### Feature 3: Algorithm Reference Table (`/algorithms`)

**Purpose**: Searchable reference of all algorithms organized by method, piece type, and target.

#### UI Layout
```
┌─────────────────────────────────────────────────────────┐
│  Algorithm Reference                                    │
├─────────────────────────────────────────────────────────┤
│  Method: [Old Pochmann | M2 | 3-Style]                 │
│  Piece:  [Corners | Edges]    Buffer: [A (UBL) ▾]      │
│  🔍 Search: [________________]                          │
│  Status: [All ▾] [New] [Learning] [Reviewing] [Mastered]│
├─────────────────────────────────────────────────────────┤
│                                                         │
│  ┌─ A (UBL→UBR) ──────────────────────────────────────┐ │
│  │ Setup: (none)                                      │ │
│  │ Algorithm: R U' R' U' R U R' F' R U R' U' R' F R  │ │
│  │ Status: ⭐ Mastered    Last drilled: 2 days ago     │ │
│  │ [▶ Animate] [✏️ Edit] [📋 Copy]                    │ │
│  └────────────────────────────────────────────────────┘ │
│                                                         │
│  ┌─ C (UFR) ──────────────────────────────────────────┐ │
│  │ Setup: F2 D R2                                     │ │
│  │ Algorithm: R U' R' U' R U R' F' R U R' U' R' F R  │ │
│  │ Undo Setup: R2 D' F2                               │ │
│  │ Full: F2 D R2 [Y-Perm] R2 D' F2                   │ │
│  │ Status: 🔵 Learning    Last drilled: 5 hours ago    │ │
│  │ [▶ Animate] [✏️ Edit] [📋 Copy]                    │ │
│  └────────────────────────────────────────────────────┘ │
│  ...                                                    │
├─────────────────────────────────────────────────────────┤
│  [Select All] [Select None]  Selected: 12               │
│  [▶ Train Selected] [Create Subset] [Import CSV]        │
│  [Export CSV]                                            │
└─────────────────────────────────────────────────────────┘
```

#### Key Behaviors
- **Method Toggle**: Switches the entire algorithm set. UI adapts: OP/M2 show single-letter targets; 3-Style shows letter-pair targets
- **Piece Type Toggle**: Switch between corner and edge algorithms
- **Buffer Selector**: Dropdown reflecting the user's configured buffer (from Settings), but overridable here
- **Search**: Search by target letter(s), algorithm notation, or setup moves
- **Animate**: Clicking "Animate" opens an inline `<twisty-player>` showing the algorithm executed on a cube. For 3-Style, the cube uses BLD stickering (only buffer + targets colored)
- **Status Tracking**: Each algorithm has a learning status that updates based on training performance
- **Inline Editing**: Users can edit any algorithm's notation
- **CSV Import/Export**: Same pattern as memo words. Columns: `target, algorithm, setup_moves, notes`
- **Subset Creation**: Same selection + subset workflow as memo manager
- **Verification**: 3-Style algorithms show verified/unverified/invalid state. Seeded audited catalog rows are trusted; edits and CSV changes reset verification. OP/M2 are unsupported. Use the dedicated validator page for arbitrary buffers and bracket-less commutator input.

---

### Feature 4: Algorithm Trainer (`/algorithms/train`)

**Purpose**: Drill execution of algorithms. The site shows a target; the user executes the algorithm on their physical cube.

#### UI Layout
```
┌─────────────────────────────────────────────────────────┐
│  Algorithm Trainer                                      │
├─────────────────────────────────────────────────────────┤
│  Method: [3-Style ▾]  Piece: [Corners ▾]               │
│  Subset: [U-layer targets ▾]   ⏱ Timer: [On | Off]     │
├─────────────────────────────────────────────────────────┤
│                                                         │
│                    ┌──────────┐                          │
│                    │          │                          │
│                    │    CK    │    ← target letter pair  │
│                    │  UFR→FDR │    ← piece positions     │
│                    │          │                          │
│                    └──────────┘                          │
│                                                         │
│         ⏱ 3.42s                                         │
│                                                         │
│  ┌─ Hint ──────────────────────────────────────────────┐│
│  │ Move 1: R    Move 2: U    Move 3: ??   Move 4: ??  ││
│  │         ← →  Arrow keys to reveal/hide moves        ││
│  │ [Show All] [Hide All]                               ││
│  └─────────────────────────────────────────────────────┘│
│                                                         │
│  [✅ Got it] [❌ Missed it] [⏭ Skip]                    │
│                                                         │
├─────────────────────────────────────────────────────────┤
│  Session: 18/25 correct (72%)   Avg: 4.2s              │
└─────────────────────────────────────────────────────────┘
```

#### Key Behaviors
- **Self-Graded**: Since the user executes on a physical cube, they self-report whether they got it right. Buttons or keyboard shortcuts: `1` = correct, `2` = incorrect, `3` = skip
- **Timer**: Optional. Starts when the card appears, stops when user presses a grade button. Time saved with the attempt
- **Progressive Hint System**:
  - Algorithm moves initially hidden behind `??` placeholders
  - **Right Arrow (→)**: Reveal one more move
  - **Left Arrow (←)**: Hide one move
  - **Shift+Right**: Show all moves
  - **Shift+Left**: Hide all moves
  - Revealing a hint marks the attempt as "assisted" in statistics
- **Cube Visualization**: Optional inline `<twisty-player>` showing the algorithm animated. Can be toggled on/off
- **Subset Support**: Same as memo trainer — drill from a saved subset or all algorithms

---

### Feature 5: Scramble Trainer (`/scramble-trainer`)

**Purpose**: Given a scramble, build the complete 3BLD memo (edges, corners, flips, twists, and parity) and verify the user's sectioned answer against the simulated cube state.

#### Key Behaviors
- **Settings-driven context**: Read `primaryMethod`, `cornerBuffer`, `edgeBuffer`, and `parityEdgeSwap` from Settings. Do not add page-local method, buffer, or parity selectors.
- **Scramble generation**: Use official WCA random-state 333bf scrambles via `cubing.js` with a random-move fallback. Normalize wide turns by cube centers before tracing.
- **Structured target**: Build separate edges, corners, flips, twists, and parity from `buildExpectedLettersFromScramble`. Buffer-piece flips/twists and buffer targets are omitted; buffer-entry cycles are invalid; non-buffer cycles are start-agnostic only at a genuinely unsolved break-in sticker.
- **Sectioned input**: Enter edges, corners, flips, and twists separately. Parity is applied automatically to edge validation and is not a submitted section.
- **Verification**: 3-Style memo is verified with `verifyMemoTarget`. OP and M2 are explicit placeholders rather than fake validation.
- **Reveal**: Show or hide the full expected memo, including the parity edge swap, from the current scramble.
- **Keyboard**: Preserve form-control focus and accessible labels while supporting the reveal shortcut.

---

### Feature 6: Full Solve Timer (`/timer`)

**Purpose**: A focused, fixed-height 3BLD timer for full blindfolded solve practice, with persistent sessions, memo/execution splits, and post-solve penalty/notes details.

#### UI Layout

The page is a fixed-height split cockpit. It must not scroll as a page; only the solve history list scrolls internally. On smaller screens the history moves into a drawer while the timer, scramble, controls, and compact stats stay visible.

```
+------------------------------------------------------------------+
| Timer [3BLD] [Multi-phase]          [Session v] [Manage] [History]|
+-------------------------------------------+----------------------+
| Scramble                       [copy] [new]| Session stats        |
| R U2 F' L D2 B R2 U L' F2 D R' B2 U2 F    | Best / Mean / Ao5    |
+-------------------------------------------+ Ao12 / DNF / Solves |
|                                           | Memo avg / Exec avg  |
|                 0:00.00                   +----------------------+
|         Memo --            Exec --        | Solves               |
|         [hold progress bar]               | #  Time  Memo  Exec  |
|         Hold Space to start memo          | ... (internal scroll)|
+-------------------------------------------+                      |
| [Cancel] [New scramble]                   |                      |
| [Best] [Mean] [Ao5] [DNF] on mobile       |                      |
+-------------------------------------------+----------------------+
```

#### Timer State Machine
```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> HOLDING: Space Down / pointer down
    HOLDING --> READY: Hold reaches configured duration
    HOLDING --> IDLE: Release too early
    READY --> MEMO_TIMING: Release (split enabled)
    READY --> EXEC_TIMING: Release (single-phase)
    MEMO_TIMING --> EXEC_TIMING: Space / pointer down
    EXEC_TIMING --> STOPPED: Space / pointer down
    STOPPED --> IDLE: Reset or next attempt

    note right of HOLDING: Red indicator
    note right of READY: Green indicator
    note right of MEMO_TIMING: Timer running (memo phase)
    note right of EXEC_TIMING: Timer running (exec phase)
```

#### Key Behaviors
- **High-Precision Timer**: `performance.now()` for timestamps, `requestAnimationFrame` for display updates, and direct DOM mutation via refs so timing does not re-render the page every frame.
- **Hold-to-start, no inspection**: Hold Space (or the timer surface), release after the configured hold duration, then perform the solve. Timer attempts do not implement WCA inspection.
- **Multi-Phase BLD Split**: With split enabled, release starts memo; the next Space press marks the memo/execution split; the following press stops. Single-phase mode starts execution directly.
- **Scramble Generation**: A new 333bf random-state scramble is generated after each solve.
- **Solve Management**: Select any solve to open a details dialog with scramble, split times, notes, +2/DNF penalty selection, and delete confirmation. Time is displayed from the raw stored time plus penalty.
- **Session Management**: Create, rename, switch, and delete sessions. Each session has independent solves and statistics; deleting a session cascades its solves.
- **Live Statistics**: Session best, mean, ao5, ao12, DNF count/rate, and memo/execution averages update in real time. Averages use the most recent chronological attempts with WCA best/worst trimming and `DNF = Infinity`.
- **Data Semantics**: Store raw stopwatch time in `totalTimeMs` and store the penalty separately. Apply each penalty exactly once for display and statistics. The v7 migration removes a legacy +2 penalty that was baked into stored timer times.
- **Keyboard Shortcuts**:
  - `Space`: hold/start, split memo to execution, or stop
  - `Escape`: cancel the current attempt or reset a finished one
  - Keyboard controls must not fire while focus is in form controls, buttons, open dialogs, or open select menus.

---

### Feature 7: Statistics Dashboard (`/stats`)

**Purpose**: Comprehensive analytics across all training activities.

#### Sections
1. **Timer Statistics**:
   - Time trend graph (line chart)
   - Rolling averages (ao5, ao12, ao50, ao100) plotted over time
   - Memo vs. execution split analysis
   - Best singles and averages
   - DNF rate over time
   - Session comparison

2. **Memo Trainer Statistics**:
   - Accuracy rate over time
   - Hardest letter pairs (lowest accuracy)
   - Average response time per pair
   - Streak history
   - Training volume (cards reviewed per day/week)

3. **Algorithm Trainer Statistics**:
   - Mastery progress (pie chart: new/learning/reviewing/mastered)
   - Recognition speed per algorithm
   - Most-drilled algorithms
   - Algorithms needing review (SRS due)

4. **Scramble Trainer Statistics**:
   - Accuracy rate (correct scrambles / total)
   - Common error types (wrong target, missed flip, parity errors)
   - Memo speed trends
   - Edge accuracy vs. corner accuracy

---

### Feature 8: Tutorial & Learning Pages (`/learn`)

**Purpose**: Structured educational content for beginners through advanced solvers.

#### Content Pages
| Page | Content |
|:---|:---|
| `/learn` | Overview: What is 3BLD? The journey from beginner to advanced |
| `/learn/speffz` | The Speffz lettering system with interactive 3D cube showing sticker labels |
| `/learn/memo-systems` | Letter pairs, memo words, story method, memory palaces |
| `/learn/old-pochmann` | Complete OP tutorial: buffers, Y-perm, T-perm, setup moves, parity |
| `/learn/m2` | M2 method: M-slice mechanics, odd/even tracking, special cases |
| `/learn/3-style` | 3-Style introduction: commutator theory, finding algorithms |
| `/learn/edge-flips-corner-twists` | How to detect and handle orientation issues |
| `/learn/first-solve-guide` | Step-by-step walkthrough of a complete first BLD solve |

#### Key Behaviors
- **Prerendered HTML** for SEO (tutorial pages are static content)
- **Interactive Cube Embeds**: `<twisty-player>` components within tutorials to demonstrate concepts
- **Progressive Disclosure**: Each tutorial links to the relevant trainer tool (e.g., "Now practice this in the Memo Trainer →")

---

### Feature 9: Settings Page (`/settings`)

| Setting | Options | Default |
|:---|:---|:---|
| **Theme** | Light / Dark / System | System |
| **Primary Method** | Old Pochmann / M2 / 3-Style | Old Pochmann |
| **Corner Buffer** | Any Speffz letter (A-X) | A (UBL) |
| **Edge Buffer** | Any Speffz letter (A-X) | Method-dependent |
| **Timer Hold Duration** | 100ms – 1000ms slider | 300ms |
| **Timer Multi-Phase** | Enable/Disable memo-exec split | Enabled |
| **Scramble Length** | Auto (random-state) / Fixed moves | Auto |
| **Flashcard Order** | Random / Sequential / SRS-scheduled | Random |
| **Sound Effects** | Enable/Disable | Enabled |
| **Data Management** | Export All Data (JSON) / Import Data / Reset All Data | — |
| **Cube Orientation** | Color scheme selector (which color on which face) | WCA Standard |

---

### Feature 10: Global UI & Housekeeping

- **Dark Mode**: System-aware with manual override. Persisted in Zustand → localStorage
- **Responsive Design**: Mobile-first. Timer usable on phones (tap instead of spacebar). Tables scroll horizontally on small screens
- **Navigation**: Collapsible desktop sidebar with non-navigable section groups for memo and algorithm pages; mobile uses a left navigation drawer opened from the header
- **Command Palette**: `Ctrl+K` / `Cmd+K` opens a page search dialog to quickly navigate to any page or subpage
- **Keyboard Shortcut Reference**: `?` key opens a cheat sheet modal showing all available shortcuts for the current page
- **Toast Notifications**: Non-intrusive feedback for saves, imports, errors (via Sonner)
- **PWA Support**: Service worker for offline use. Install prompt on supported browsers
- **Error Boundaries**: Graceful error handling with recovery options

---

## Project Structure

```
blind-cubing/
├── public/
│   └── favicon.svg
├── src/
│   ├── main.tsx                          # Entry point
│   ├── App.tsx                           # Router setup
│   ├── index.css                         # Tailwind imports
│   │
│   ├── components/                       # Shared UI components
│   │   ├── ui/                           # shadcn/ui primitives
│   │   │   ├── button.tsx
│   │   │   ├── dialog.tsx
│   │   │   ├── input.tsx
│   │   │   ├── table.tsx
│   │   │   ├── tabs.tsx
│   │   │   ├── command.tsx               # Command palette
│   │   │   ├── switch.tsx
│   │   │   ├── slider.tsx
│   │   │   └── ...
│   │   ├── layout/
│   │   │   ├── Sidebar.tsx
│   │   │   ├── SidebarNav.tsx
│   │   │   ├── MobileNavDrawer.tsx
│   │   │   ├── Header.tsx
│   │   │   └── Layout.tsx
│   │   ├── timer/
│   │   │   ├── Timer.tsx                 # Core timer display
│   │   │   ├── TimerControls.tsx
│   │   │   └── ScrambleDisplay.tsx
│   │   ├── cube/
│   │   │   ├── TwistyViewer.tsx          # <twisty-player> wrapper
│   │   │   ├── CubeNet2D.tsx             # SVG 2D cube net
│   │   │   └── SpeffzOverlay.tsx         # Letter labels on cube faces
│   │   ├── data-table/
│   │   │   ├── DataTable.tsx             # Generic TanStack Table wrapper
│   │   │   ├── DataTableToolbar.tsx
│   │   │   ├── DataTablePagination.tsx
│   │   │   └── DataTableColumnHeader.tsx
│   │   ├── flashcard/
│   │   │   ├── FlashcardDisplay.tsx
│   │   │   ├── FlashcardInput.tsx
│   │   │   └── FlashcardStats.tsx
│   │   ├── SubsetSelector.tsx            # Reusable subset picker
│   │   ├── CsvImportDialog.tsx
│   │   └── KeyboardShortcutHelp.tsx
│   │
│   ├── pages/                            # Route pages
│   │   ├── Home.tsx
│   │   ├── memo/
│   │   │   ├── MemoManager.tsx           # /memo
│   │   │   └── MemoTrainer.tsx           # /memo/train
│   │   ├── algorithms/
│   │   │   ├── AlgorithmManager.tsx      # /algorithms
│   │   │   ├── AlgorithmTrainer.tsx      # /algorithms/train
│   │   │   └── AlgorithmValidator.tsx    # /algorithms/validator
│   │   ├── scramble/
│   │   │   └── ScrambleTrainer.tsx       # /scramble-trainer
│   │   ├── timer/
│   │   │   └── TimerPage.tsx             # /timer
│   │   ├── stats/
│   │   │   └── StatsPage.tsx             # /stats
│   │   ├── learn/
│   │   │   ├── LearnIndex.tsx
│   │   │   ├── SpeffzGuide.tsx
│   │   │   ├── OldPochmannGuide.tsx
│   │   │   ├── M2Guide.tsx
│   │   │   ├── ThreeStyleGuide.tsx
│   │   │   └── FirstSolveGuide.tsx
│   │   └── settings/
│   │       └── SettingsPage.tsx          # /settings
│   │
│   ├── lib/                              # Core logic (framework-agnostic)
│   │   ├── cube/
│   │   │   ├── model.ts                  # cubing.js kpuzzle wrapper (pattern per alg)
│   │   │   ├── letter-state.ts           # Speffz letter ↔ kpuzzle sticker/orientation model
│   │   │   ├── cycle-tracer.ts           # Buffer-aware letter cycle tracing
│   │   │   ├── wca-scramble.ts           # WCA random-state scrambles + fallback
│   │   │   ├── scramble-trainer.ts       # Scramble → expected memo targets
│   │   │   └── speffz.ts                 # Speffz letter ↔ sticker mappings
│   │   ├── verification/
│   │   │   ├── verifier.ts               # Solution verification engine
│   │   │   ├── diagnostics.ts            # Error analysis & feedback
│   │   │   └── method-adapter.ts         # OP/M2/3-Style cycle interpreters
│   │   ├── timer/
│   │   │   ├── timer-engine.ts           # performance.now() + rAF loop
│   │   │   ├── timer-state-machine.ts    # IDLE→HOLDING→READY→TIMING→STOPPED
│   │   │   └── time-formatter.ts         # Format ms to display string
│   │   ├── statistics/
│   │   │   ├── averages.ts               # ao5, ao12, ao50, ao100 calculations
│   │   │   ├── session-stats.ts          # Session aggregate calculations
│   │   │   └── charts.ts                 # Chart data preparation
│   │   ├── srs/
│   │   │   └── sm2.ts                    # SM-2 spaced repetition algorithm
│   │   ├── csv/
│   │   │   ├── import.ts                 # CSV parsing + validation
│   │   │   └── export.ts                 # CSV generation + download
│   │   └── utils.ts                      # General utilities
│   │
│   ├── stores/                           # Zustand stores
│   │   ├── settings-store.ts
│   │   ├── session-store.ts
│   │   └── trainer-store.ts
│   │
│   ├── db/                               # Dexie.js database
│   │   ├── database.ts                   # Schema & migrations
│   │   ├── seed-data.ts                  # Default memo words & algorithms
│   │   └── hooks.ts                      # Custom useLiveQuery hooks
│   │
│   ├── data/                             # Static data files
│   │   ├── default-letter-pair-info.json # Seed data for memo words and 3-style algs
│   │   ├── op-algorithms.json            # Old Pochmann algorithm set
│   │   └── m2-algorithms.json            # M2 algorithm set
│   │
│   └── hooks/                            # Custom React hooks
│       ├── use-keyboard-shortcuts.ts
│       ├── use-timer.ts
│       └── use-subset-selection.ts
│
├── index.html
├── vite.config.ts
├── tailwind.config.ts
├── tsconfig.json
├── package.json
└── README.md
```

---

## Implementation Phases

### Phase 1: Foundation (Weeks 1–2)
**Goal**: Project scaffold, core infrastructure, and the simplest complete feature loop.

| Task | Files | Details |
|:---|:---|:---|
| Project initialization | `package.json`, `vite.config.ts`, `tsconfig.json` | Vite + React + TS + Tailwind setup |
| shadcn/ui setup | `src/components/ui/*` | Install base components (button, input, dialog, tabs, switch, etc.) |
| Layout & navigation | `src/components/layout/*`, `App.tsx` | Sidebar, header, routing, dark mode toggle |
| Dexie database | `src/db/*` | Schema definition, migrations, seed data loading |
| Zustand stores | `src/stores/*` | Settings store with dark mode, method selection, persist middleware |
| Speffz mappings | `src/lib/cube/speffz.ts` | Complete letter ↔ sticker ↔ piece mappings for edges and corners |
| Settings page | `src/pages/settings/SettingsPage.tsx` | Theme toggle, method selector, buffer config |

### Phase 2: Memo System (Weeks 3–4)
**Goal**: Complete letter pair management and flashcard training.

| Task | Files | Details |
|:---|:---|:---|
| Memo word data | `src/data/default-letter-pair-info.json`, `src/db/seed-data.ts` | Import your compiled word list, seed on first load |
| Memo Manager page | `src/pages/memo/MemoManager.tsx` | TanStack Table with search, inline edit, bulk select |
| CSV import/export | `src/lib/csv/*`, `src/components/CsvImportDialog.tsx` | PapaParse integration, preview dialog, merge/replace options |
| Subset system | `src/components/SubsetSelector.tsx`, DB updates | Create, name, manage subsets from selections |
| Memo Trainer | `src/pages/memo/MemoTrainer.tsx`, `src/components/flashcard/*` | Flashcard UI, both modes, per-card timing, session stats |
| Per-card timer | `src/lib/timer/timer-engine.ts` | Lightweight timer for flashcard response time |

### Phase 3: Algorithm System (Weeks 5–6)
**Goal**: Algorithm reference and training.

| Task | Files | Details |
|:---|:---|:---|
| Algorithm data | `src/data/default-letter-pair-info.json`, `op-algorithms.json`, `m2-algorithms.json` | Structured algorithm sets per method |
| Algorithm Reference page | `src/pages/algorithms/AlgorithmReference.tsx` | Method/piece/buffer toggles, search, status filters |
| Algorithm Verification tool | `src/lib/algorithms/algorithm-verifier.ts`, `src/pages/algorithms/AlgorithmValidator.tsx` | Standalone validator page: parse algs with `cubing/alg`, apply to kpuzzle state, confirm the target 3-cycle for any buffer (shared `src/lib/cube/three-cycle.ts`) |
| Twisty player integration | `src/components/cube/TwistyViewer.tsx` | React wrapper for `<twisty-player>` with BLD stickering |
| 2D Cube Net | `src/components/cube/CubeNet2D.tsx` | SVG component highlighting buffer + targets |
| Algorithm Trainer | `src/pages/algorithms/AlgorithmTrainer.tsx` | Target display, self-grading, hint system with arrow keys |
| Hint system | Within AlgorithmTrainer | Progressive move reveal with ← → keyboard control |

### Phase 4: Timer System (Weeks 7–8)
**Goal**: Full-featured timer with session management and statistics.

| Task | Files | Details |
|:---|:---|:---|
| Timer engine | `src/lib/timer/*` | `performance.now()` + rAF loop, state machine, multi-phase split |
| Timer runtime | `src/lib/timer/` | FSM reducer, keyboard/rAF hook, and statistics |
| Timer page | `src/pages/timer/TimerPage.tsx` | Scramble display, timer, recent solves list, live stats |
| Scramble generation | `src/lib/cube/wca-scramble.ts` | Official WCA 333bf scrambles via cubing.js with random-move fallback |
| Session management | `src/stores/session-store.ts`, DB | Create, switch, rename sessions |
| Solve management | Timer page | Penalties (+2, DNF), delete, undo, notes |
| Statistics calculations | `src/lib/statistics/*` | ao5/ao12/ao50/ao100, best, worst, mean, σ |

### Phase 5: Scramble Trainer (Weeks 9–10)
**Goal**: The flagship verification engine.

| Task | Files | Details |
|:---|:---|:---|
| Puzzle core | `src/lib/cube/model.ts` | cubing.js kpuzzle state, pattern per algorithm, center-normalized 333bf orientation |
| Letter state model | `src/lib/cube/letter-state.ts` | Speffz letters  sticker/orientation positions per orbit |
| Cycle tracer | `src/lib/cube/cycle-tracer.ts` | Trace structured edge/corner paths from any buffer, detect flips/twists/parity, build parity swap maps |
| Target builder | `src/lib/cube/scramble-trainer.ts` | Apply and normalize the scramble, build sectioned expected memo, format reveal/fill text |
| Verification engine | `src/lib/verification/verifier.ts` | Walk each submitted section against the scrambled state with alternate-sticker and break-in support |
| Scramble Trainer page | `src/pages/scramble/ScrambleTrainer.tsx` | Full UI: settings-driven context, sectioned inputs, per-section results, reveal |

### Phase 6: Statistics & Polish (Weeks 11–12)
**Goal**: Statistics dashboard, tutorials, and final polish.

| Task | Files | Details | Status |
|:---|:---|:---|:---|
| Statistics dashboard | `src/pages/stats/StatsPage.tsx` | Rolling averages, median, trends, session breakdown, CSS trend bars | ✅ Core implemented; cross-trainer analytics pending |
| Chart library | — | Line charts, pie charts, bar charts | ⏭️ Deferred — CSS bars used; add Recharts only if needed |
| Tutorial pages | `src/pages/learn/*` | Educational content with interactive cube embeds | ⏭️ Deferred by request — `ComingSoonPage` placeholder; content to be authored manually |
| Home/landing page | `src/pages/Home.tsx` | Overview, quick-start guide, feature highlights | 🔄 In progress — stale copy replaced; fuller quick-start guide needed |
| Command palette | `src/components/layout/CommandPalette.tsx` | Ctrl+K page search across all pages and subpages | ✅ Implemented |
| PWA setup | `vite.config.ts`, `src/components/layout/PwaControls.tsx` | Service worker, offline support, install prompt | 🔄 In progress — SW + manifest done; install prompt + offline UI added |
| Keyboard shortcut cheat sheet | `src/components/layout/KeyboardShortcutHelp.tsx` | `?` key opens modal | ✅ Implemented |
| Final testing & polish | — | Cross-browser testing, mobile responsiveness, edge cases | 🔄 In progress — tests pass, build passes; lint blocked by `button.tsx` |

---

## Verification Plan

### Automated Tests
```bash
# Unit tests for core logic (cube engine, verifier, statistics)
npm run test

# Type checking
npx tsc --noEmit

# Lint
npm run lint

# Build verification
npm run build
```

**Key test areas:**
- **Cube state engine**: Apply known scrambles, verify resulting state matches expected permutations
- **Cycle tracer**: Test with known scrambles where the expected memo is documented
- **Verification engine**: Test with correct memos (should pass), incorrect memos (should fail with correct diagnostics), edge cases (parity, flips, twists)
- **Statistics**: ao5/ao12 calculations with known data sets, edge cases (DNFs, +2 penalties)
- **Timer formatting**: Edge cases around time display formatting

### Manual Verification
- **Timer precision**: Compare times against a known reference (phone stopwatch)
- **Keyboard shortcuts**: Test all shortcuts on Windows/Mac, verify no conflicts with browser shortcuts
- **Dark mode**: Verify all components render correctly in both themes
- **CSV round-trip**: Export → import → verify data integrity
- **Mobile responsiveness**: Test on various screen sizes
- **Offline mode**: Disconnect network, verify all features work from cache
- **Scramble verification accuracy**: Test with 20+ manually-traced scrambles to confirm the engine gives correct pass/fail results and accurate diagnostics

---

## Current Implementation Status Summary (as of Phase 6 kickoff)

### ✅ Fully Implemented (Phases 1–5 Complete)

| Phase | Features Delivered |
|-------|-------------------|
| **1: Foundation** | Project scaffold, Dexie v4 schema (v4), Zustand stores, Speffz mappings, Settings page, Layout/Nav, Dark mode |
| **2: Memo System** | Letter Pair Manager (search, inline edit, CSV I/O, subsets), Memo Trainer (both modes, SRS, Tab=reveal/incorrect, session stats) |
| **3: Algorithm System** | Algorithm Reference (method/piece/buffer toggles, search, status, CSV, subsets, **verification status + row/batch verification, dedicated validator page with arbitrary 3-Style buffer and bracket-less commutators**), Algorithm Trainer (progressive hints ←/→, self-grade, SM-2 SRS) |
| **4: Timer System** | WCA-style timer (hold→ready→memo→exec), multi-phase split, session mgmt, penalties (+2/DNF), undo, live stats (ao5/12/50/100, best, σ) |
| **5: Scramble Trainer** | Scramble generation, settings-driven method/buffers/parity swap, center-normalized 333bf tracing, sectioned 3-Style memo verification with alternate paths, sectioned reveal; OP/M2 placeholder |

### 🔶 Partially Implemented / In Progress (Phase 6)

| Area | Status | Remaining Work |
|------|--------|----------------|
| Statistics Dashboard | Core done | Cross-trainer analytics, historical charts (Recharts optional) |
| Home Page | Stale copy replaced | Fuller quick-start guide |
| PWA | SW + manifest + offline UI | Install prompt browser eligibility check |
| Lint | Clean | — |
| Tutorials | Placeholder only | Content authoring for `/learn` pages |

### ❌ Deferred to Future (P2/P3 in backlog)

- 3D cube animation for solution reveal (`twisty-player` integration)
- SM-2 review queue UI (due cards, review sessions)
- Audio/haptics for timer & trainers
- Smart cube (Web Bluetooth), Cloud sync, Richer cube visualizations

### Test / Build / Lint Status

```bash
npm run test      # ✅ 25 test files, 132 tests passing
npm run build     # ✅ Production build succeeds (tsc + Vite, PWA precache 29 entries)
npm run lint      # ✅ Clean
```

### Next Recommended Steps (Priority Order)

1. **3D solution animation** in ScrambleTrainer (integrate `twisty-player`)
2. **Complete Home page** quick-start guide
3. **SM-2 review queue UI** (due cards view, dedicated review sessions)
