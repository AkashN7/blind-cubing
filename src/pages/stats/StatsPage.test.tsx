import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  Algorithm,
  MemoPair,
  MemoReviewEvent,
  Session,
  Solve,
} from "@/db/database";
import type { StatsData } from "./stats-data";
import { StatsPage } from "./StatsPage";

const { liveQueryMock } = vi.hoisted(() => ({
  liveQueryMock: vi.fn(),
}));

vi.mock("dexie-react-hooks", () => ({
  useLiveQuery: () => liveQueryMock(),
}));

vi.mock("@/stores/settings-store", () => ({
  useSettingsStore: (
    selector: (state: { cornerBuffer: string; edgeBuffer: string }) => unknown,
  ) => selector({ cornerBuffer: "C", edgeBuffer: "C" }),
}));

vi.mock("./StatsCharts", () => ({
  TrainingActivityChart: () => <div data-testid="training-chart" />,
  TimerAttemptChart: () => <div data-testid="timer-attempt-chart" />,
  TimerDistributionChart: () => <div data-testid="timer-distribution-chart" />,
  TimerActivityChart: () => <div data-testid="timer-activity-chart" />,
  TimerSplitChart: () => <div data-testid="timer-split-chart" />,
  MemoActivityChart: () => <div data-testid="memo-activity-chart" />,
  MemoDueChart: () => <div data-testid="memo-due-chart" />,
  MemoStatusList: () => <div data-testid="memo-status-list" />,
  AlgorithmActivityChart: () => <div data-testid="algorithm-activity-chart" />,
}));

const now = Date.now();

const session: Session = {
  id: "session-1",
  name: "Practice session",
  trainerType: "timer",
  createdAt: now - 10 * 24 * 60 * 60 * 1000,
  lastUsedAt: now,
};

const timerSolves: Solve[] = [
  {
    id: 1,
    sessionId: session.id,
    trainerType: "timer",
    timestamp: now - 1000,
    totalTimeMs: 20_000,
    penalty: "none",
    timerMode: "single",
  },
  {
    id: 2,
    sessionId: session.id,
    trainerType: "timer",
    timestamp: now - 2000,
    totalTimeMs: 30_000,
    memoTimeMs: 12_000,
    execTimeMs: 18_000,
    penalty: "none",
    timerMode: "multi",
  },
];

const memoPairs: MemoPair[] = [
  {
    id: "AB",
    word: "Apple",
    progress: {
      "pair-to-word": {
        status: "learning",
        interval: 1,
        easeFactor: 2.5,
        repetitions: 1,
        correctCount: 2,
        incorrectCount: 1,
        lastReviewed: now - 1000,
        nextReviewAt: now - 1,
      },
      "word-to-pair": {
        status: "new",
        interval: 0,
        easeFactor: 2.5,
        repetitions: 0,
        correctCount: 0,
        incorrectCount: 0,
      },
    },
  },
  {
    id: "AC",
    word: "Acorn",
    progress: {
      "pair-to-word": {
        status: "new",
        interval: 0,
        easeFactor: 2.5,
        repetitions: 0,
        correctCount: 0,
        incorrectCount: 0,
      },
      "word-to-pair": {
        status: "new",
        interval: 0,
        easeFactor: 2.5,
        repetitions: 0,
        correctCount: 0,
        incorrectCount: 0,
      },
    },
  },
];

const memoReviews: MemoReviewEvent[] = [
  {
    id: 1,
    pairId: "AB",
    mode: "pair-to-word",
    timestamp: now - 1000,
    correct: true,
    source: "typed",
  },
];

const algorithm: Algorithm = {
  id: "alg-1",
  method: "3style",
  pieceType: "edge",
  buffer: "C",
  target: "AB",
  algorithm: "[R U R', D]",
  status: "reviewing",
  verificationStatus: "valid",
  verifiedAlgorithm: "[R U R', D]",
};

const algorithmAttempt: Solve = {
  id: 3,
  sessionId: "algorithm-session",
  trainerType: "algorithm",
  algorithmId: algorithm.id,
  timestamp: now - 3000,
  totalTimeMs: 5000,
  penalty: "none",
};

const algorithmSession: Session = {
  id: "algorithm-session",
  name: "Algorithm session",
  trainerType: "algorithm",
  createdAt: now - 10 * 24 * 60 * 60 * 1000,
  lastUsedAt: now,
};

const populatedData: StatsData = {
  timerSolves,
  algorithmAttempts: [algorithmAttempt],
  sessions: [session, algorithmSession],
  memoPairs,
  algorithms: [algorithm],
  memoReviews,
};

describe("StatsPage", () => {
  beforeEach(() => {
    liveQueryMock.mockReset();
    liveQueryMock.mockReturnValue(populatedData);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  it("navigates all sections and opens read-only solve details", async () => {
    const user = userEvent.setup();
    render(<StatsPage />);

    expect(await screen.findByText("Training activity")).toBeTruthy();
    expect(screen.getByTestId("training-chart")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Timer" }));
    expect(await screen.findByText("Attempt progression")).toBeTruthy();
    expect(screen.getByText("Single-phase (1)")).toBeTruthy();
    expect(screen.getByText("Memo / execution (1)")).toBeTruthy();

    await user.click(screen.getAllByRole("button", { name: "View" })[0]);
    const timerDialog = await screen.findByRole("dialog");
    expect(within(timerDialog).getByText(/Read-only/)).toBeTruthy();
    expect(
      within(timerDialog).queryByRole("button", { name: "Delete" }),
    ).toBeNull();
    await user.click(
      within(timerDialog).getAllByRole("button", { name: "Close" })[0],
    );

    await user.click(screen.getByRole("tab", { name: "Memo" }));
    expect(await screen.findByText("Pair performance")).toBeTruthy();
    expect(screen.getAllByText("Apple").length).toBeGreaterThan(0);

    await user.click(screen.getByRole("tab", { name: "Algorithms" }));
    expect(await screen.findByText("Algorithm performance")).toBeTruthy();
    expect(screen.getByText("Recent attempts")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "View" }));

    const algorithmDialog = await screen.findByRole("dialog");
    expect(within(algorithmDialog).getByText(/Attempt · AB/)).toBeTruthy();
    expect(
      within(algorithmDialog).queryByRole("button", { name: "Delete attempt" }),
    ).toBeNull();
  });

  it("switches memo analytics between training directions and keeps the overview combined", async () => {
    const user = userEvent.setup();
    render(<StatsPage />);

    await user.click(screen.getByRole("tab", { name: "Memo" }));
    expect(await screen.findByText("Pair performance")).toBeTruthy();
    expect(
      screen.getByText(
        "Pair → Word review counts, accuracy, and scheduled review status.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("2 correct · 1 missed")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Word → Pair" }));
    expect(
      await screen.findByText(
        "Word → Pair review counts, accuracy, and scheduled review status.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("0 correct · 0 missed")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Overview" }));
    expect(await screen.findByText("1 of 4 pairs reviewed")).toBeTruthy();
  });

  it("filters algorithm tables with the filter builder and omits the method mix panel", async () => {
    const user = userEvent.setup();
    render(<StatsPage />);

    await user.click(screen.getByRole("tab", { name: "Algorithms" }));
    expect(await screen.findByText("Algorithm performance")).toBeTruthy();
    expect(screen.queryByText("Method mix")).toBeNull();

    await user.click(screen.getAllByRole("button", { name: "Add filter" })[0]);
    const dialog = await screen.findByRole("dialog");
    await user.type(
      within(dialog).getByPlaceholderText("Search filters..."),
      "target",
    );
    await user.click(within(dialog).getByRole("button", { name: "Target" }));

    await user.type(screen.getByPlaceholderText("e.g. AB"), "ZZ");
    expect(screen.getByText("No algorithms match these filters.")).toBeTruthy();
  });

  it("matches any comma-separated stats target filter", async () => {
    const user = userEvent.setup();
    render(<StatsPage />);

    await user.click(screen.getByRole("tab", { name: "Algorithms" }));
    expect(await screen.findByText("Algorithm performance")).toBeTruthy();

    await user.click(screen.getAllByRole("button", { name: "Add filter" })[0]);
    const dialog = await screen.findByRole("dialog");
    await user.type(
      within(dialog).getByPlaceholderText("Search filters..."),
      "target",
    );
    await user.click(within(dialog).getByRole("button", { name: "Target" }));

    await user.type(screen.getByPlaceholderText("e.g. AB"), "AB, ZZ");
    expect(screen.queryByText("No algorithms match these filters.")).toBeNull();
    expect(screen.getAllByText("AB").length).toBeGreaterThan(0);
  });

  it("shows empty training states across sections", async () => {
    const user = userEvent.setup();
    liveQueryMock.mockReturnValue({
      timerSolves: [],
      algorithmAttempts: [],
      sessions: [],
      memoPairs: [memoPairs[1]],
      algorithms: [],
      memoReviews: [],
    } satisfies StatsData);

    render(<StatsPage />);

    await user.click(screen.getByRole("tab", { name: "Timer" }));
    expect(await screen.findByText("No timer solves yet")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Memo" }));
    expect(await screen.findByText("Pair performance")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Algorithms" }));
    expect(await screen.findByText("No algorithm data yet")).toBeTruthy();
  });

  it("renders scrollable tables without pagination controls and resets scroll on tab change", async () => {
    const user = userEvent.setup();
    const scrollToMock = vi.fn();
    const mainEl = document.createElement("main");
    mainEl.scrollTo = scrollToMock;
    document.body.appendChild(mainEl);

    try {
      render(<StatsPage />, { container: mainEl });

      // Go to Timer tab
      await user.click(screen.getByRole("tab", { name: "Timer" }));
      expect(scrollToMock).toHaveBeenCalledWith({ top: 0, behavior: "instant" });

      // Check that tables do not have pagination buttons
      expect(screen.queryByRole("button", { name: /previous page/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /next page/i })).toBeNull();

      // Check that entries count is displayed instead
      expect(screen.getAllByText("1 entry").length).toBe(2);

      // Go to Memo tab
      await user.click(screen.getByRole("tab", { name: "Memo" }));
      expect(scrollToMock).toHaveBeenCalled();
      expect(screen.getByText("2 entries")).toBeTruthy();
      expect(screen.queryByRole("button", { name: /next page/i })).toBeNull();
    } finally {
      document.body.removeChild(mainEl);
    }
  });
});
