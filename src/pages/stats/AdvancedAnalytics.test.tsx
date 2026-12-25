import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  MemoPair,
  MemoReviewEvent,
  MemoTrainingProgress,
  ScrambleAttempt,
  Solve,
} from "@/db/database";
import { formatPercent } from "@/lib/stats/format";
import type { StatsFilterState } from "@/lib/stats/global-filters";
import { simulateTimerCompetition } from "@/lib/stats/timer-analytics";
import { formatDuration } from "@/lib/timer/solve-stats";
import { GoalsPanel } from "./GoalsPanel";
import { MemoTab } from "./MemoTab";
import { TimerTab } from "./TimerTab";
import { MemoConfusionPanel } from "./memo/MemoConfusionPanel";
import { SolvesCompetitionPanel } from "./solves/SolvesCompetitionPanel";
import { SolvesComplexityPanel } from "./solves/SolvesComplexityPanel";
import type { StatsData } from "./stats-data";

vi.mock("@/stores/settings-store", () => {
  const state = {
    primaryMethod: "3style" as const,
    cornerBuffer: "C" as const,
    edgeBuffer: "C" as const,
    parityEdgeSwap: "B" as const,
  };
  return {
    useSettingsStore: (selector: (value: typeof state) => unknown) =>
      selector(state),
  };
});

const now = new Date(2026, 11, 20, 23, 0, 0).getTime();
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

let nextSolveId = 1;
let nextReviewId = 1;
let nextAttemptId = 1;

function solve(overrides: Partial<Solve> = {}): Solve {
  return {
    id: nextSolveId++,
    sessionId: "session-1",
    trainerType: "timer",
    timestamp: now - MINUTE,
    totalTimeMs: 20_000,
    penalty: "none",
    timerMode: "single",
    ...overrides,
  };
}

function progress(
  overrides: Partial<MemoTrainingProgress> = {},
): MemoTrainingProgress {
  return {
    status: "new",
    interval: 0,
    easeFactor: 2.5,
    repetitions: 0,
    correctCount: 0,
    incorrectCount: 0,
    ...overrides,
  };
}

function pair(id: string, word = "Apple"): MemoPair {
  return {
    id,
    word,
    progress: {
      "pair-to-word": progress(),
      "word-to-pair": progress(),
    },
  };
}

function review(overrides: Partial<MemoReviewEvent> = {}): MemoReviewEvent {
  return {
    id: nextReviewId++,
    pairId: "AB",
    mode: "pair-to-word",
    timestamp: now - MINUTE,
    correct: true,
    source: "typed",
    ...overrides,
  };
}

function attempt(overrides: Partial<ScrambleAttempt> = {}): ScrambleAttempt {
  return {
    id: nextAttemptId++,
    timestamp: now - MINUTE,
    scramble: "R U",
    method: "3style",
    buffers: { corner: "C", edge: "C", parityEdgeSwap: "B" },
    edgesInput: "",
    cornersInput: "",
    flipsInput: "",
    twistsInput: "",
    result: {
      edges: true,
      corners: true,
      flips: true,
      twists: true,
      parity: true,
    },
    valid: true,
    errorTypes: [],
    solutionShown: false,
    ...overrides,
  };
}

function makeData(overrides: Partial<StatsData> = {}): StatsData {
  return {
    timerSolves: [],
    algorithmAttempts: [],
    sessions: [],
    memoPairs: [],
    algorithms: [],
    memoReviews: [],
    scrambleAttempts: [],
    cubieAttempts: [],
    goals: [],
    subsets: [],
    primaryWindow: null,
    compareWindow: null,
    dataHealth: [],
    ...overrides,
  };
}

function makeFilters(
  overrides: Partial<StatsFilterState> = {},
): StatsFilterState {
  return {
    tab: "solves",
    range: "all",
    compareEnabled: false,
    compareMode: "previous",
    verifiedOnly: false,
    includePreReset: false,
    ...overrides,
  };
}

function cardByTitle(title: string): HTMLElement {
  const titleElement = screen.getByText(title);
  const card = titleElement.closest("div.rounded-xl");
  if (!(card instanceof HTMLElement)) {
    throw new Error(`Could not find card for ${title}`);
  }
  return card;
}

function metricCard(label: string): HTMLElement {
  for (const labelElement of screen.getAllByText(label)) {
    const card = labelElement.closest("div.rounded-xl");
    if (card instanceof HTMLElement && card.querySelector("div.text-2xl")) {
      return card;
    }
  }
  throw new Error(`Could not find metric card for ${label}`);
}

function metricValue(label: string): string | null {
  return metricCard(label).querySelector("div.text-2xl")?.textContent ?? null;
}

function statValue(card: HTMLElement, label: string): string | null {
  const labelNode = within(card).getByText(label);
  const stat = labelNode.closest("div.rounded-lg");
  return stat?.querySelector("div.text-lg")?.textContent ?? null;
}

describe("advanced analytics", () => {
  beforeEach(() => {
    nextSolveId = 1;
    nextReviewId = 1;
    nextAttemptId = 1;
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.setPointerCapture = () => {};
    Element.prototype.releasePointerCapture = () => {};
    Element.prototype.scrollIntoView = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  it("analyzes scramble-adjusted solves asynchronously, skips invalid scrambles, and exposes progression data", async () => {
    const user = userEvent.setup();
    const solves = [
      ...Array.from({ length: 8 }, (_, index) =>
        solve({
          id: index + 1,
          timestamp: now - (20 - index) * MINUTE,
          totalTimeMs: 24_000,
          scramble: "R U",
        }),
      ),
      solve({
        id: 9,
        timestamp: now - 5 * MINUTE,
        scramble: "Z",
        totalTimeMs: 10_000,
      }),
    ];

    const { container } = render(<SolvesComplexityPanel solves={solves} />);

    expect(screen.getByText("Analyzing scrambles...")).toBeTruthy();
    const progressBar = screen.getByRole("progressbar", {
      name: "Analyzing scramble complexity",
    });
    expect(progressBar.getAttribute("aria-valuenow")).toBe("0");
    expect(progressBar.getAttribute("aria-valuemax")).toBe("9");

    await waitFor(() => {
      expect(screen.queryByText("Analyzing scrambles...")).toBeNull();
    });

    expect(screen.getByText("Scramble-adjusted solves")).toBeTruthy();
    const lightBucket = container.querySelector(
      '[data-complexity-bucket="light"]',
    );
    if (!(lightBucket instanceof HTMLElement)) {
      throw new Error("Light complexity bucket missing");
    }
    expect(within(lightBucket).getByText("Light")).toBeTruthy();
    expect(within(lightBucket).getByText("2.00s")).toBeTruthy();
    expect(within(lightBucket).getByText(/n=8/)).toBeTruthy();
    expect(within(lightBucket).getByText("DNF rate 0.0%")).toBeTruthy();
    expect(
      screen.getByText(
        "1 scramble was skipped because the scramble could not be analyzed.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Time per target progression")).toBeTruthy();
    expect(
      screen.getByRole("img", {
        name: "Time per target progression by scramble complexity",
      }),
    ).toBeTruthy();

    const progressionCard = cardByTitle("Time per target progression");
    await user.click(
      within(progressionCard).getByRole("button", {
        name: "View as table",
      }),
    );
    expect(
      within(progressionCard).getByRole("columnheader", {
        name: "Time per target",
      }),
    ).toBeTruthy();
    expect(within(progressionCard).getByText("#1")).toBeTruthy();
    expect(within(progressionCard).getAllByText("2.00s")).toHaveLength(8);
  });

  it("aborts in-flight scramble analysis on unmount and handles missing scrambles", async () => {
    const solves = Array.from({ length: 12 }, () =>
      solve({ scramble: "R U" }),
    );
    const { unmount } = render(<SolvesComplexityPanel solves={solves} />);
    expect(
      screen.getByRole("progressbar", {
        name: "Analyzing scramble complexity",
      }),
    ).toBeTruthy();

    expect(() => unmount()).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 20));

    render(<SolvesComplexityPanel solves={[solve()]} />);
    expect(
      screen.getByText(
        "No timer solves with captured scrambles in this range.",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("progressbar", {
        name: "Analyzing scramble complexity",
      }),
    ).toBeNull();
  });

  it("shows Scramble Trainer correlation on shared practice days", async () => {
    const solves = [
      solve({
        id: 1,
        timestamp: now - 2 * DAY,
        totalTimeMs: 12_000,
        scramble: "R U",
      }),
      solve({
        id: 2,
        timestamp: now - DAY,
        totalTimeMs: 24_000,
        scramble: "R U",
      }),
      solve({
        id: 3,
        timestamp: now,
        totalTimeMs: 36_000,
        scramble: "R U",
      }),
    ];
    const attempts = [
      attempt({ id: 1, timestamp: now - 2 * DAY, valid: false }),
      attempt({ id: 2, timestamp: now - DAY, valid: true }),
      attempt({ id: 3, timestamp: now - DAY, valid: false }),
      attempt({ id: 4, timestamp: now, valid: true }),
      attempt({ id: 5, timestamp: now, valid: true }),
    ];

    render(
      <SolvesComplexityPanel solves={solves} scrambleAttempts={attempts} />,
    );

    await waitFor(() => {
      expect(screen.queryByText("Analyzing scrambles...")).toBeNull();
    });

    expect(screen.getByText("Scramble Trainer correlation")).toBeTruthy();
    expect(metricValue("Timer time per target")).toBe("2.00s");
    expect(metricValue("Scramble Trainer accuracy")).toBe("60.0%");
    expect(metricValue("Timer–scramble correlation")).toBe(
      "Pearson r +1.00",
    );
    expect(screen.getByText("Across 3 shared practice days")).toBeTruthy();
    expect(
      screen.getByText(
        "3 of 5 scramble trainer attempts valid",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText("Daily timer pace vs scramble accuracy"),
    ).toBeTruthy();
  });

  it("renders rolling competition metrics, charts, tables, and seeded simulation outcomes", async () => {
    const user = userEvent.setup();
    const solves = [
      solve({ id: 1, timestamp: now - 4 * MINUTE, totalTimeMs: 10_000 }),
      solve({ id: 2, timestamp: now - 3 * MINUTE, totalTimeMs: 20_000 }),
      solve({ id: 3, timestamp: now - 2 * MINUTE, totalTimeMs: 30_000 }),
      solve({
        id: 4,
        timestamp: now - MINUTE,
        totalTimeMs: 5_000,
        penalty: "DNF",
      }),
    ];
    const simulation = simulateTimerCompetition(solves);

    render(<SolvesCompetitionPanel solves={solves} />);

    expect(metricValue("Rolling bo3")).toBe("20.00s");
    expect(metricValue("Rolling mo3")).toBe("--");
    expect(metricValue("Simulated success rate")).toBe(
      formatPercent(simulation.successRate, 1),
    );
    expect(metricValue("Simulated clean rate")).toBe(
      formatPercent(simulation.cleanRate, 1),
    );
    expect(
      screen.getByRole("img", {
        name: "Rolling bo3 and mo3 competition series",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("img", {
        name: "Clean-round probability trend over a rolling window",
      }),
    ).toBeTruthy();

    const simulationCard = cardByTitle("Competition simulation");
    expect(statValue(simulationCard, "Input DNF rate")).toBe("25.0%");
    expect(
      within(simulationCard).getByText("1 DNF of 4 solves"),
    ).toBeTruthy();
    expect(statValue(simulationCard, "Mean best time")).toBe(
      formatDuration(simulation.meanBestMs ?? 0),
    );
    expect(statValue(simulationCard, "Median best time")).toBe(
      formatDuration(simulation.bestTimePercentiles.p50Ms ?? 0),
    );
    expect(statValue(simulationCard, "p10 best time")).toBe(
      formatDuration(simulation.bestTimePercentiles.p10Ms ?? 0),
    );
    expect(statValue(simulationCard, "p90 best time")).toBe(
      formatDuration(simulation.bestTimePercentiles.p90Ms ?? 0),
    );

    const rollingCard = cardByTitle("Rolling bo3 & mo3");
    await user.click(
      within(rollingCard).getByRole("button", { name: "View as table" }),
    );
    expect(
      within(rollingCard).getByRole("columnheader", { name: "Rolling bo3" }),
    ).toBeTruthy();
    expect(
      within(rollingCard).getByRole("columnheader", { name: "Rolling mo3" }),
    ).toBeTruthy();
    expect(within(rollingCard).getAllByRole("row")).toHaveLength(5);
    expect(within(rollingCard).getByText("#4")).toBeTruthy();

    const cleanCard = cardByTitle("Clean-round probability trend");
    await user.click(
      within(cleanCard).getByRole("button", { name: "View as table" }),
    );
    expect(
      within(cleanCard).getByRole("columnheader", {
        name: "Rolling DNF rate (20)",
      }),
    ).toBeTruthy();
    expect(
      within(cleanCard).getByRole("columnheader", {
        name: "Clean-round probability",
      }),
    ).toBeTruthy();
    expect(within(cleanCard).getAllByRole("row")).toHaveLength(5);
    const lastCleanRow = within(cleanCard).getByText("#4").closest("tr");
    expect(lastCleanRow?.textContent).toContain("25.0%");
    expect(lastCleanRow?.textContent).toContain("42.2%");
  });

  it("renders competition empty states and placeholder metrics without solves", () => {
    render(<SolvesCompetitionPanel solves={[]} />);

    for (const label of [
      "Rolling bo3",
      "Rolling mo3",
      "Simulated success rate",
      "Simulated clean rate",
    ]) {
      expect(metricValue(label)).toBe("--");
    }
    expect(screen.getAllByText("No solves in this mode and range.")).toHaveLength(
      2,
    );

    const simulationCard = cardByTitle("Competition simulation");
    expect(statValue(simulationCard, "Input DNF rate")).toBe("--");
    expect(
      within(simulationCard).getByText("No solves in this mode and range"),
    ).toBeTruthy();
  });

  it("shows retention curve confidence intervals, half-life, late penalty, and typed answer confusion in the memo retention tab", async () => {
    const user = userEvent.setup();
    const events: MemoReviewEvent[] = [];
    for (let index = 0; index < 30; index += 1) {
      const incorrect = index >= 27;
      events.push(
        review({
          id: events.length + 1,
          timestamp: now - (events.length + 1) * MINUTE,
          correct: !incorrect,
          intervalBefore: 3,
          scheduledIntervalDays: 3,
          ...(incorrect
            ? { wordSnapshot: "Apple", answer: "Aple" }
            : {}),
        }),
      );
    }
    for (let index = 0; index < 30; index += 1) {
      events.push(
        review({
          id: events.length + 1,
          timestamp: now - (events.length + 1) * MINUTE,
          correct: index < 15,
          intervalBefore: 14,
          scheduledIntervalDays: 14,
        }),
      );
    }
    for (let index = 0; index < 10; index += 1) {
      events.push(
        review({
          id: events.length + 1,
          timestamp: now - (events.length + 1) * MINUTE,
          correct: index < 2,
          intervalBefore: 21,
          scheduledIntervalDays: 14,
        }),
      );
    }
    const data = makeData({
      memoPairs: [pair("AB", "Apple")],
      memoReviews: events,
    });

    render(
      <MemoryRouter>
        <MemoTab
          data={data}
          range="all"
          now={now}
          filters={makeFilters({
            tab: "memo",
            subTab: "retention",
          })}
          onUpdateFilters={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("img", { name: "Memo accuracy by review interval" }),
    ).toBeTruthy();

    const insightsCard = cardByTitle("Retention curve insights");
    expect(statValue(insightsCard, "Memory half-life")).toBe("13.0 d");
    expect(statValue(insightsCard, "Late-review penalty")).toBe("+50.0 pp");
    expect(statValue(insightsCard, "On-time accuracy")).toBe("70.0%");
    expect(statValue(insightsCard, "Late accuracy")).toBe("20.0%");
    expect(
      within(insightsCard).getByText("60 on-time scheduled reviews"),
    ).toBeTruthy();
    expect(
      within(insightsCard).getByText("10 late scheduled reviews"),
    ).toBeTruthy();
    expect(
      within(insightsCard).getByText(
        "60 on-time vs 10 late scheduled reviews",
      ),
    ).toBeTruthy();

    await user.click(
      within(insightsCard).getByRole("button", { name: "View as table" }),
    );
    expect(within(insightsCard).getAllByRole("row")).toHaveLength(3);
    expect(
      within(insightsCard).getByRole("columnheader", {
        name: "Interval bucket",
      }),
    ).toBeTruthy();
    expect(
      within(insightsCard).getByRole("columnheader", { name: "95% CI" }),
    ).toBeTruthy();
    const oneToSixRow = within(insightsCard)
      .getByText("1–6 days")
      .closest("tr");
    if (!(oneToSixRow instanceof HTMLElement)) {
      throw new Error("Retention curve row missing");
    }
    expect(within(oneToSixRow).getByText("3 d")).toBeTruthy();
    expect(within(oneToSixRow).getByText("30")).toBeTruthy();
    expect(within(oneToSixRow).getByText("90.0%")).toBeTruthy();
    expect(within(oneToSixRow).getByText(/%–/)).toBeTruthy();

    const confusionCard = cardByTitle("Typed answer confusion");
    const confusionTable = within(confusionCard).getByRole("table");
    const confusionRow = within(confusionTable)
      .getByText("Aple")
      .closest("tr");
    if (!(confusionRow instanceof HTMLElement)) {
      throw new Error("Confusion row missing");
    }
    expect(within(confusionRow).getByText("Apple")).toBeTruthy();
    expect(within(confusionRow).getByText("3")).toBeTruthy();
    expect(within(confusionRow).getByText("100.0%")).toBeTruthy();
    expect(within(confusionRow).getByText("Pair → Word")).toBeTruthy();
    expect(
      within(confusionCard).getByText(
        /Captured answers: 3 of 26 incorrect typed reviews/,
      ),
    ).toBeTruthy();
    expect(within(confusionCard).getByText(/\(23 missing\)/)).toBeTruthy();
    expect(
      within(confusionCard).getByText("Not captured on older reviews"),
    ).toBeTruthy();
  });

  it("guards missing typed answers and correct-only confusion data without fabricating rows", () => {
    const pairs = [pair("AB", "Apple")];
    const missingEvents = [
      review({ id: 1, timestamp: now - 2000, correct: false }),
      review({ id: 2, timestamp: now - 1000, correct: false }),
    ];
    const { rerender } = render(
      <MemoConfusionPanel
        events={missingEvents}
        pairs={pairs}
        direction="pair-to-word"
      />,
    );

    const card = cardByTitle("Typed answer confusion");
    expect(within(card).getByText("Collecting data")).toBeTruthy();
    expect(
      within(card).getByText("No captured expected/answer pairs yet."),
    ).toBeTruthy();
    expect(
      within(card).getByText(
        /Captured answers: 0 of 2 incorrect typed reviews/,
      ),
    ).toBeTruthy();
    expect(within(card).getByText(/\(2 missing\)/)).toBeTruthy();
    expect(
      within(card).getByText("Not captured on older reviews"),
    ).toBeTruthy();
    expect(within(card).queryByRole("table")).toBeNull();

    rerender(
      <MemoConfusionPanel
        events={[review({ id: 3, timestamp: now - 500, correct: true })]}
        pairs={pairs}
        direction="pair-to-word"
      />,
    );
    expect(
      screen.getByText("No incorrect typed reviews in this range."),
    ).toBeTruthy();
    expect(screen.queryByText(/Captured answers:/)).toBeNull();
  });

  it("shows scramble-adjusted and competition analytics alongside the existing risk view", async () => {
    const solves = Array.from({ length: 20 }, (_, index) =>
      solve({
        id: index + 1,
        timestamp: now - (20 - index) * MINUTE,
        totalTimeMs: 20_000 + index * 100,
        scramble: "R U",
      }),
    );
    const data = makeData({
      timerSolves: solves,
      scrambleAttempts: [
        attempt({ id: 1, timestamp: now - MINUTE, valid: true }),
        attempt({ id: 2, timestamp: now - 2 * MINUTE, valid: false }),
      ],
    });

    render(
      <MemoryRouter>
        <TimerTab
          data={data}
          range="all"
          now={now}
          filters={makeFilters({ tab: "solves", subTab: "risk" })}
          onUpdateFilters={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText("Percentile spread")).toBeTruthy();
    expect(screen.getByText("Time distribution")).toBeTruthy();
    expect(screen.getByText("DNF rate trend")).toBeTruthy();
    expect(screen.getByText("DNF rate")).toBeTruthy();
    expect(screen.getByText("Scramble-adjusted solves")).toBeTruthy();
    await screen.findByText("Time per target progression");
    expect(
      screen.getByRole("img", {
        name: "Time per target progression by scramble complexity",
      }),
    ).toBeTruthy();
    expect(screen.getByText("Scramble Trainer correlation")).toBeTruthy();
    expect(screen.getByText("Rolling bo3 & mo3")).toBeTruthy();
    expect(screen.getByText("Clean-round probability trend")).toBeTruthy();
    expect(screen.getByText("Competition simulation")).toBeTruthy();
    expect(screen.queryByText("Not enough data yet")).toBeNull();
  });

  it("renders goal projection ranges at the current pace in GoalsPanel", () => {
    const timerSolves = Array.from({ length: 15 }, (_, index) =>
      solve({
        id: index + 1,
        timestamp: now - (15 - index) * DAY,
        totalTimeMs: 80_000 - index * 1000,
      }),
    );
    const data = makeData({
      timerSolves,
      goals: [
        {
          id: "goal-1",
          title: "Sub 60",
          metric: "single",
          targetValue: 60_000,
          createdAt: now - 30 * DAY,
        },
      ],
    });

    render(
      <MemoryRouter>
        <GoalsPanel data={data} now={now} />
      </MemoryRouter>,
    );

    expect(screen.getByText("Sub 60")).toBeTruthy();
    expect(screen.getByText("On track")).toBeTruthy();
    const projection = screen.getByText(/At current pace:/);
    expect(projection.textContent).toBe(
      "At current pace: 4.5–9 days (median 6).",
    );
  });
});
