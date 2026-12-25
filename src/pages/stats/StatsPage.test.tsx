import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  Algorithm,
  MemoPair,
  MemoReviewEvent,
  Session,
  Solve,
} from "@/db/database";
import type { StatsQueryData } from "@/lib/stats/queries";
import { StatsPage } from "./StatsPage";

const { useStatsDataMock } = vi.hoisted(() => ({
  useStatsDataMock: vi.fn(),
}));

vi.mock("@/lib/stats/queries", () => ({
  useStatsData: (filters: unknown) => useStatsDataMock(filters),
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

const populatedQueryData: StatsQueryData = {
  timerSolves,
  algorithmAttempts: [algorithmAttempt],
  sessions: [session, algorithmSession],
  memoPairs,
  algorithms: [algorithm],
  memoReviews,
  scrambleAttempts: [],
  cubieAttempts: [],
  subsets: [],
  goals: [],
};

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location-search">{location.search}</div>;
}

function HistoryButtons() {
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => navigate(-1)}>
        Back
      </button>
      <button type="button" onClick={() => navigate(1)}>
        Forward
      </button>
    </>
  );
}

function renderStatsPage(
  initialEntry = "/stats",
  options: { withHistory?: boolean; container?: HTMLElement } = {},
) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route
          path="/stats"
          element={
            <>
              <StatsPage />
              <LocationProbe />
              {options.withHistory && <HistoryButtons />}
            </>
          }
        />
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
    options.container ? { container: options.container } : undefined,
  );
}

function searchParam(name: string): string | null {
  return new URLSearchParams(
    screen.getByTestId("location-search").textContent ?? "",
  ).get(name);
}

function memoMetricValue(label: string): string | null {
  for (const labelElement of screen.getAllByText(label)) {
    const card = labelElement.closest("div.rounded-xl");
    const value = card?.querySelector("div.text-2xl");
    if (value) return value.textContent;
  }
  throw new Error(`Could not find metric card for ${label}`);
}

describe("StatsPage", () => {
  beforeEach(() => {
    localStorage.clear();
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.setPointerCapture = () => {};
    Element.prototype.releasePointerCapture = () => {};
    Element.prototype.scrollIntoView = () => {};
    useStatsDataMock.mockReset();
    useStatsDataMock.mockReturnValue(populatedQueryData);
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
    renderStatsPage();

    expect(await screen.findByText("Training activity")).toBeTruthy();
    expect(screen.getByTestId("training-chart")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Solves" }));
    expect(await screen.findByText("Solve log")).toBeTruthy();
    expect(screen.getByText("Single-phase solves")).toBeTruthy();
    expect(screen.getByText("Multi-phase solves")).toBeTruthy();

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
    expect(await screen.findByText("Due forecast")).toBeTruthy();
    expect(screen.getByTestId("memo-status-list")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Algorithms" }));
    expect(await screen.findByText("Coverage matrix")).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: "Performance" }));
    expect(await screen.findByText("Algorithm performance")).toBeTruthy();
    await user.click(screen.getByRole("tab", { name: "Log" }));
    expect(await screen.findByText("Attempt log")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "View" }));

    const algorithmDialog = await screen.findByRole("dialog");
    expect(within(algorithmDialog).getByText(/Attempt · AB/)).toBeTruthy();
    expect(
      within(algorithmDialog).queryByRole("button", { name: "Delete attempt" }),
    ).toBeNull();
  });

  it("renders Scramble and Cubie empty states with trainer links", async () => {
    const user = userEvent.setup();
    renderStatsPage();

    await user.click(screen.getByRole("tab", { name: "Scramble" }));
    expect(await screen.findByText("No scramble attempts yet")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Open scramble trainer" })
        .getAttribute("href"),
    ).toBe("/scramble-trainer");

    await user.click(screen.getByRole("tab", { name: "Cubie" }));
    expect(await screen.findByText("No cubie checks yet")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Open cubie trainer" })
        .getAttribute("href"),
    ).toBe("/cubie-trainer");
  });

  it("switches memo analytics between training directions and keeps the overview combined", async () => {
    const user = userEvent.setup();
    renderStatsPage();

    await user.click(screen.getByRole("tab", { name: "Memo" }));
    expect(await screen.findByText("Due forecast")).toBeTruthy();
    expect(memoMetricValue("Due now")).toBe("1");

    await user.click(screen.getByRole("tab", { name: "Word → Pair" }));
    expect(await screen.findByText("Due forecast")).toBeTruthy();
    expect(memoMetricValue("Due now")).toBe("0");

    await user.click(screen.getByRole("tab", { name: "Overview" }));
    expect(await screen.findByText("1 of 4 pairs reviewed")).toBeTruthy();
  });

  it("filters algorithm tables with the filter builder and omits the method mix panel", async () => {
    const user = userEvent.setup();
    renderStatsPage();

    await user.click(screen.getByRole("tab", { name: "Algorithms" }));
    await user.click(screen.getByRole("tab", { name: "Performance" }));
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
    renderStatsPage();

    await user.click(screen.getByRole("tab", { name: "Algorithms" }));
    await user.click(screen.getByRole("tab", { name: "Performance" }));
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
    useStatsDataMock.mockReturnValue({
      timerSolves: [],
      algorithmAttempts: [],
      sessions: [],
      memoPairs: [memoPairs[1]],
      algorithms: [],
      memoReviews: [],
      scrambleAttempts: [],
      cubieAttempts: [],
      subsets: [],
      goals: [],
    } satisfies StatsQueryData);

    renderStatsPage();

    await user.click(screen.getByRole("tab", { name: "Solves" }));
    expect(await screen.findByText("No timer solves yet")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Memo" }));
    expect(await screen.findByText("Due forecast")).toBeTruthy();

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
      renderStatsPage("/stats", { container: mainEl });

      // Go to Solves tab
      await user.click(screen.getByRole("tab", { name: "Solves" }));
      expect(scrollToMock).toHaveBeenCalledWith({ top: 0, behavior: "instant" });

      // Check that tables do not have pagination buttons
      expect(screen.queryByRole("button", { name: /previous page/i })).toBeNull();
      expect(screen.queryByRole("button", { name: /next page/i })).toBeNull();

      // Check that entries count is displayed instead
      expect(screen.getByText("2 entries")).toBeTruthy();

      // Go to Memo tab
      await user.click(screen.getByRole("tab", { name: "Memo" }));
      expect(scrollToMock).toHaveBeenCalled();
      await user.click(screen.getByRole("tab", { name: "Log" }));
      expect(screen.getByText("1 entry")).toBeTruthy();
      expect(screen.queryByRole("button", { name: /next page/i })).toBeNull();
    } finally {
      document.body.removeChild(mainEl);
    }
  });

  it("syncs filter changes to the URL and restores state on back and forward", async () => {
    const user = userEvent.setup();
    renderStatsPage("/stats", { withHistory: true });

    expect(screen.getByTestId("location-search").textContent).toBe("");

    await user.click(screen.getByRole("combobox", { name: "Range" }));
    await user.click(screen.getByRole("option", { name: "Last 30 days" }));

    expect(searchParam("range")).toBe("30d");
    expect(
      screen.getByRole("button", { name: /Range:.*Last 30 days/ }),
    ).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => {
      expect(screen.getByTestId("location-search").textContent).toBe("");
    });
    expect(screen.queryByRole("button", { name: /Range:/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Forward" }));
    await waitFor(() => {
      expect(searchParam("range")).toBe("30d");
    });
    expect(
      screen.getByRole("button", { name: /Range:.*Last 30 days/ }),
    ).toBeTruthy();
  });

  it("changes and removes active filter chips and clears all filters", async () => {
    const user = userEvent.setup();
    renderStatsPage(
      "/stats?tab=memo&range=30d&method=3style&verifiedOnly=1",
    );

    await user.click(screen.getByRole("button", { name: /Method: 3-Style/ }));
    const methodMenu = screen.getByRole("menu", { name: "Method options" });
    await user.click(within(methodMenu).getByRole("menuitem", { name: "M2" }));

    expect(searchParam("method")).toBe("m2");
    expect(searchParam("range")).toBe("30d");
    expect(
      screen.getByRole("button", { name: /Method: M2/ }),
    ).toBeTruthy();

    await user.click(
      screen.getByRole("button", { name: "Remove Range filter" }),
    );
    expect(searchParam("range")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Clear all" }));
    expect(screen.getByTestId("location-search").textContent).toBe("?tab=memo");
    expect(screen.queryByRole("button", { name: /Method:/ })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /Verified only:/ }),
    ).toBeNull();
  });

  it("opens the filter panel and captures a custom date range", async () => {
    const user = userEvent.setup();
    renderStatsPage();

    await user.click(screen.getByRole("button", { name: "Filters" }));
    expect(screen.getByRole("combobox", { name: "Method" })).toBeTruthy();

    await user.click(screen.getByRole("combobox", { name: "Range" }));
    await user.click(screen.getByRole("option", { name: "Custom range" }));

    const startInput = screen.getByLabelText("Custom range start");
    const endInput = screen.getByLabelText("Custom range end");
    fireEvent.change(startInput, { target: { value: "2026-12-01" } });
    fireEvent.change(endInput, { target: { value: "2026-12-15" } });

    expect(searchParam("range")).toBe("custom");
    expect(searchParam("customStart")).toBe(
      String(new Date(2026, 11, 1).getTime()),
    );
    expect(searchParam("customEnd")).toBe(
      String(new Date(2026, 11, 15).getTime()),
    );
    expect(
      screen.getByRole("button", { name: /Range: 2026-12-01 – 2026-12-15/ }),
    ).toBeTruthy();

    await user.click(screen.getByRole("combobox", { name: "Method" }));
    await user.click(screen.getByRole("option", { name: "3-Style" }));
    expect(searchParam("method")).toBe("3style");
  });

  it("saves, renames, deletes, and applies saved views including the compare window", async () => {
    const user = userEvent.setup();
    renderStatsPage(
      "/stats?tab=memo&range=30d&compareEnabled=1&compareMode=custom&compareStart=1767225600000&compareEnd=1767312000000&method=3style",
    );

    await user.click(screen.getByRole("button", { name: /Saved views/ }));
    await user.click(
      screen.getByRole("menuitem", { name: /Save current view/ }),
    );
    const saveDialog = await screen.findByRole("dialog", {
      name: "Save current view",
    });
    await user.type(
      within(saveDialog).getByLabelText("View name"),
      "Weekly focus",
    );
    await user.click(within(saveDialog).getByRole("button", { name: "Save view" }));

    expect(
      screen.queryByRole("dialog", { name: "Save current view" }),
    ).toBeNull();
    const stored = JSON.parse(
      localStorage.getItem("blind-cubing-stats-views") ?? "[]",
    ) as Array<{ name: string; state: Record<string, unknown> }>;
    const savedView = stored.find((view) => view.name === "Weekly focus");
    expect(savedView?.state).toMatchObject({
      tab: "memo",
      range: "30d",
      compareEnabled: true,
      compareMode: "custom",
      compareStart: 1767225600000,
      compareEnd: 1767312000000,
      method: "3style",
    });

    await user.click(
      screen.getByRole("button", { name: "Remove Method filter" }),
    );
    expect(searchParam("method")).toBeNull();

    await user.click(screen.getByRole("button", { name: /Saved views/ }));
    await user.click(screen.getByRole("menuitem", { name: "Weekly focus" }));
    await waitFor(() => {
      expect(searchParam("method")).toBe("3style");
    });
    expect(searchParam("tab")).toBe("memo");
    expect(searchParam("range")).toBe("30d");
    expect(searchParam("compareEnabled")).toBe("1");
    expect(searchParam("compareMode")).toBe("custom");
    expect(searchParam("compareStart")).toBe("1767225600000");
    expect(searchParam("compareEnd")).toBe("1767312000000");

    await user.click(screen.getByRole("button", { name: /Saved views/ }));
    await user.click(screen.getByRole("menuitem", { name: /Manage views/ }));
    const manageDialog = await screen.findByRole("dialog", {
      name: "Manage saved views",
    });
    const renameInput = within(manageDialog).getByLabelText(
      "Rename Weekly focus",
    );
    await user.clear(renameInput);
    await user.type(renameInput, "Daily focus");
    await user.click(within(manageDialog).getByRole("button", { name: "Rename" }));
    await user.click(
      within(manageDialog).getByRole("button", { name: "Delete Daily focus" }),
    );
    expect(
      within(manageDialog).getByText("No custom saved views yet."),
    ).toBeTruthy();
    await user.click(within(manageDialog).getByRole("button", { name: "Done" }));
  });

  it("renders overview hero metrics, heatmap, insights, focus-next, due readiness, and milestones", async () => {
    const user = userEvent.setup();
    const dayMs = 24 * 60 * 60 * 1000;
    const currentSolves: Solve[] = [
      {
        id: 10,
        sessionId: session.id,
        trainerType: "timer",
        timestamp: now - 5 * dayMs,
        totalTimeMs: 18_000,
        penalty: "none",
        timerMode: "single",
      },
      {
        id: 11,
        sessionId: session.id,
        trainerType: "timer",
        timestamp: now - 6 * dayMs,
        totalTimeMs: 20_000,
        penalty: "none",
        timerMode: "single",
      },
      {
        id: 12,
        sessionId: session.id,
        trainerType: "timer",
        timestamp: now - 7 * dayMs,
        totalTimeMs: 22_000,
        penalty: "none",
        timerMode: "single",
      },
    ];
    const previousSolves: Solve[] = [
      {
        id: 20,
        sessionId: session.id,
        trainerType: "timer",
        timestamp: now - 45 * dayMs,
        totalTimeMs: 25_000,
        penalty: "none",
        timerMode: "single",
      },
      {
        id: 21,
        sessionId: session.id,
        trainerType: "timer",
        timestamp: now - 46 * dayMs,
        totalTimeMs: 27_000,
        penalty: "none",
        timerMode: "single",
      },
      {
        id: 22,
        sessionId: session.id,
        trainerType: "timer",
        timestamp: now - 47 * dayMs,
        totalTimeMs: 29_000,
        penalty: "none",
        timerMode: "single",
      },
    ];
    useStatsDataMock.mockReturnValue({
      ...populatedQueryData,
      timerSolves: [...currentSolves, ...previousSolves],
    } satisfies StatsQueryData);

    renderStatsPage("/stats?range=30d&compareEnabled=1");

    expect(await screen.findByText("Training calendar")).toBeTruthy();
    expect(screen.getAllByText("Data health")).toHaveLength(1);
    expect(screen.getByTestId("calendar-heatmap")).toBeTruthy();
    expect(screen.getAllByTestId("heatmap-day").length).toBeGreaterThanOrEqual(
      150,
    );
    expect(screen.getAllByText("Valid solves").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Median time").length).toBeGreaterThan(0);
    expect(screen.getAllByText("DNF rate").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Memo share").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Due reviews").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Practice minutes").length).toBeGreaterThan(0);
    expect(screen.getByText("What changed")).toBeTruthy();
    expect(screen.getByText("Median solve time improved")).toBeTruthy();
    expect(screen.getByText("DNF rate is unchanged")).toBeTruthy();
    expect(screen.getByText("Focus next")).toBeTruthy();
    expect(screen.getByText("Due readiness")).toBeTruthy();
    expect(screen.getByText("Milestones and streaks")).toBeTruthy();
    expect(screen.getAllByText("Active days").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Single PB").length).toBeGreaterThan(0);

    const activeDay = screen
      .getAllByTestId("heatmap-day")
      .find((element) => element.getAttribute("data-level") !== "0");
    expect(activeDay).toBeTruthy();
    const dayKey = activeDay?.getAttribute("data-day-key");
    await user.click(activeDay as HTMLButtonElement);
    expect(searchParam("dayKey")).toBe(dayKey);
    expect(screen.getByText("Day:")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Remove Day filter" }),
    ).toBeTruthy();
  });

  it("does not render overview content while data is loading", () => {
    useStatsDataMock.mockReturnValue(undefined);
    renderStatsPage();
    expect(screen.getByText("Loading statistics...")).toBeTruthy();
  });

  it("toggles Compare mode, restores from URL, and renders baseline deltas and nA vs nB across all four core tabs", async () => {
    const user = userEvent.setup();
    const dayMs = 24 * 60 * 60 * 1000;
    const compareTimerSolves: Solve[] = [
      {
        id: 101,
        sessionId: session.id,
        trainerType: "timer",
        timestamp: now - 5 * dayMs,
        totalTimeMs: 18_000,
        memoTimeMs: 7_000,
        execTimeMs: 11_000,
        penalty: "none",
        timerMode: "multi",
      },
      {
        id: 102,
        sessionId: session.id,
        trainerType: "timer",
        timestamp: now - 6 * dayMs,
        totalTimeMs: 20_000,
        memoTimeMs: 8_000,
        execTimeMs: 12_000,
        penalty: "none",
        timerMode: "multi",
      },
      {
        id: 103,
        sessionId: session.id,
        trainerType: "timer",
        timestamp: now - 40 * dayMs,
        totalTimeMs: 26_000,
        memoTimeMs: 11_000,
        execTimeMs: 15_000,
        penalty: "none",
        timerMode: "multi",
      },
    ];
    const compareMemoReviews: MemoReviewEvent[] = [
      {
        id: 201,
        pairId: "AB",
        mode: "pair-to-word",
        timestamp: now - 3 * dayMs,
        correct: true,
        source: "typed",
        elapsedMs: 1_200,
      },
      {
        id: 202,
        pairId: "AB",
        mode: "pair-to-word",
        timestamp: now - 40 * dayMs,
        correct: false,
        source: "typed",
        elapsedMs: 2_400,
      },
    ];
    const compareAlgAttempts: Solve[] = [
      {
        id: 301,
        sessionId: algorithmSession.id,
        trainerType: "algorithm",
        algorithmId: algorithm.id,
        timestamp: now - 2 * dayMs,
        totalTimeMs: 4_000,
        penalty: "none",
        hintUsed: false,
        outcome: "success",
      },
      {
        id: 302,
        sessionId: algorithmSession.id,
        trainerType: "algorithm",
        algorithmId: algorithm.id,
        timestamp: now - 40 * dayMs,
        totalTimeMs: 7_000,
        penalty: "none",
        hintUsed: true,
        outcome: "revealed",
      },
    ];

    useStatsDataMock.mockReturnValue({
      ...populatedQueryData,
      timerSolves: compareTimerSolves,
      memoReviews: compareMemoReviews,
      algorithmAttempts: compareAlgAttempts,
    } satisfies StatsQueryData);

    renderStatsPage("/stats?range=30d");

    const compareButton = screen.getByRole("button", { name: "Compare" });
    expect(compareButton.getAttribute("aria-pressed")).toBe("false");
    await user.click(compareButton);
    expect(compareButton.getAttribute("aria-pressed")).toBe("true");
    expect(searchParam("compareEnabled")).toBe("1");
    expect(
      screen.getByRole("button", { name: /Compare: Previous period/ }),
    ).toBeTruthy();

    // Overview: baseline values, duration deltas, nA vs nB, live region, and activity Table toggle
    expect(screen.getAllByText("nA=2 vs nB=1").length).toBeGreaterThan(0);
    expect(screen.getByText("vs 26.00s")).toBeTruthy();
    const whatChangedRegion = screen.getByLabelText("What changed insights");
    expect(whatChangedRegion.getAttribute("aria-live")).toBe("polite");

    const activityCard = screen
      .getByText("Training activity")
      .closest("div.rounded-xl") as HTMLElement;
    await user.click(
      within(activityCard).getByRole("button", { name: "View as table" }),
    );
    expect(
      within(activityCard).getByRole("columnheader", { name: "Baseline total" }),
    ).toBeTruthy();

    // Solves: Progression compare + Table toggle
    await user.click(screen.getByRole("tab", { name: "Solves" }));
    expect(screen.getAllByText("nA=2 vs nB=1").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("tab", { name: "Progression" }));
    expect(screen.getAllByText("vs 26.00s").length).toBeGreaterThan(0);
    const progressionCard = screen
      .getByText("Solve progression")
      .closest("div.rounded-xl") as HTMLElement;
    await user.click(
      within(progressionCard).getByRole("button", { name: "View as table" }),
    );
    expect(
      within(progressionCard).getByRole("columnheader", {
        name: "Baseline median",
      }),
    ).toBeTruthy();

    // Memo: Load compare strip + Retention compare & Table toggle
    await user.click(screen.getByRole("tab", { name: "Memo" }));
    expect(screen.getByText("Reviews in period")).toBeTruthy();
    expect(screen.getAllByText("nA=1 vs nB=1").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("tab", { name: "Retention" }));
    expect(screen.getAllByText("+100.0 pp").length).toBeGreaterThan(0);
    const retentionTrendCard = screen
      .getByText("True vs assisted retention")
      .closest("div.rounded-xl") as HTMLElement;
    await user.click(
      within(retentionTrendCard).getByRole("button", { name: "View as table" }),
    );
    expect(
      within(retentionTrendCard).getByRole("columnheader", {
        name: "Baseline typed accuracy",
      }),
    ).toBeTruthy();

    // Algorithms: Coverage compare strip + Performance compare & Table toggles
    await user.click(screen.getByRole("tab", { name: "Algorithms" }));
    expect(screen.getByText("Attempts in period")).toBeTruthy();
    expect(screen.getAllByText("-100.0 pp").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("tab", { name: "Performance" }));
    expect(screen.getAllByText("4.00s").length).toBeGreaterThan(0);
    const speedCard = screen
      .getByText("Speed distribution")
      .closest("div.rounded-xl") as HTMLElement;
    await user.click(
      within(speedCard).getByRole("button", { name: "View as table" }),
    );
    expect(
      within(speedCard).getByRole("columnheader", { name: "Range" }),
    ).toBeTruthy();
    const moveCard = screen
      .getByText("Move count vs time per move")
      .closest("div.rounded-xl") as HTMLElement;
    await user.click(
      within(moveCard).getByRole("button", { name: "View as table" }),
    );
    expect(
      within(moveCard).getByRole("columnheader", { name: "Time / move" }),
    ).toBeTruthy();

    // Removing the Compare chip turns Compare off and updates URL
    await user.click(
      screen.getByRole("button", { name: "Remove Compare filter" }),
    );
    expect(searchParam("compareEnabled")).toBeNull();
    expect(compareButton.getAttribute("aria-pressed")).toBe("false");
  });

  it("supports collection-vs-collection compare in Solves and cross-tab filter chip removal", async () => {
    const user = userEvent.setup();
    const secondSession: Session = {
      id: "session-2",
      name: "Evening session",
      trainerType: "timer",
      createdAt: now - 5 * 24 * 60 * 60 * 1000,
      lastUsedAt: now,
    };
    const primarySolves: Solve[] = [
      {
        id: 401,
        sessionId: session.id,
        trainerType: "timer",
        timestamp: now - 2_000,
        totalTimeMs: 16_000,
        penalty: "none",
        timerMode: "single",
      },
      {
        id: 402,
        sessionId: session.id,
        trainerType: "timer",
        timestamp: now - 1_000,
        totalTimeMs: 18_000,
        penalty: "none",
        timerMode: "single",
      },
    ];
    const compareCollectionSolves: Solve[] = [
      {
        id: 501,
        sessionId: secondSession.id,
        trainerType: "timer",
        timestamp: now - 3_000,
        totalTimeMs: 24_000,
        penalty: "none",
        timerMode: "single",
      },
    ];

    useStatsDataMock.mockReturnValue({
      ...populatedQueryData,
      sessions: [session, secondSession, algorithmSession],
      timerSolves: primarySolves,
      compareSessionTimerSolves: compareCollectionSolves,
    } satisfies StatsQueryData);

    renderStatsPage(
      "/stats?tab=solves&subTab=progression&range=30d&sessionId=session-1&compareEnabled=1&compareSessionId=session-2",
    );

    expect(
      screen.getByRole("button", { name: /Collection: Practice session/ }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Compare: Collection: Evening session/ }),
    ).toBeTruthy();
    expect(screen.getByText("17.00s")).toBeTruthy();
    expect(screen.getAllByText("vs 24.00s").length).toBeGreaterThan(0);
    expect(screen.getAllByText("nA=2 vs nB=1").length).toBeGreaterThan(0);

    await user.click(screen.getByRole("tab", { name: "Collections" }));
    const comparisonTable = screen.getByRole("table", {
      name: "Head-to-head collection comparison",
    });
    expect(within(comparisonTable).getByText("Practice session")).toBeTruthy();
    expect(within(comparisonTable).getByText("Evening session")).toBeTruthy();

    // Switch tabs and remove the Range chip from another tab
    await user.click(screen.getByRole("tab", { name: "Algorithms" }));
    await user.click(screen.getByRole("tab", { name: "Weak spots" }));
    const hintScatterCard = screen
      .getByText("Hint rate vs median time")
      .closest("div.rounded-xl") as HTMLElement;
    await user.click(
      within(hintScatterCard).getByRole("button", { name: "View as table" }),
    );
    expect(
      within(hintScatterCard).getByRole("columnheader", { name: "Hint rate" }),
    ).toBeTruthy();

    expect(searchParam("range")).toBe("30d");
    await user.click(screen.getByRole("button", { name: "Remove Range filter" }));
    expect(searchParam("range")).toBeNull();
    expect(searchParam("tab")).toBe("algorithms");
  });
});
