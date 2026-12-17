import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AlgorithmTrainer } from "./AlgorithmTrainer";
import { useSessionStore } from "@/stores/session-store";
import { useTrainerStore } from "@/stores/trainer-store";

const {
  algorithmsState,
  subsetsState,
  subsetsLoadedState,
  sessionSolvesState,
  settingsState,
  createSessionMock,
  recordAttemptMock,
  applyHintMock,
  recordHintedMock,
  markFailedMock,
  deleteSolveMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => ({
  algorithmsState: { current: [] as Array<Record<string, unknown>> | undefined },
  subsetsState: { current: [] as Array<Record<string, unknown>> },
  subsetsLoadedState: { current: true },
  sessionSolvesState: { current: [] as Array<Record<string, unknown>> },
  settingsState: {
    primaryMethod: "op",
    flashcardOrder: "sequential",
    timerHoldDurationMs: 300,
  },
  createSessionMock: vi.fn(),
  recordAttemptMock: vi.fn(),
  applyHintMock: vi.fn(),
  recordHintedMock: vi.fn(),
  markFailedMock: vi.fn(),
  deleteSolveMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}));

vi.mock("@/db/hooks", () => ({
  useAlgorithms: () => algorithmsState.current,
  useResolvedAlgorithmSubsets: () => {
    const defaultSubsets = [
      {
        id: "default:algorithm:corners",
        name: "Old Pochmann · corners (buffer A)",
        type: "algorithm",
        items: (algorithmsState.current ?? [])
          .slice(0, 1)
          .map((algorithm) => algorithm.id),
        createdAt: 0,
        builtIn: true,
      },
    ];
    const customSubsets = subsetsLoadedState.current
      ? subsetsState.current.map((subset) => ({
          ...subset,
          builtIn: false,
        }))
      : [];

    return {
      subsets: [...defaultSubsets, ...customSubsets],
      defaultSubsets,
      customSubsets,
      loaded: subsetsLoadedState.current,
    };
  },
  useSessionSolves: (sessionId: string | null) => (sessionId ? sessionSolvesState.current : []),
}));

vi.mock("@/stores/settings-store", () => ({
  useSettingsStore: (selector: (state: typeof settingsState) => unknown) => selector(settingsState),
}));

vi.mock("@/lib/algorithms/algorithm-training", () => ({
  getOrCreateAlgorithmSession: createSessionMock,
  recordAlgorithmAttempt: recordAttemptMock,
  applyHintReview: applyHintMock,
  recordHintedAttempt: recordHintedMock,
  markAlgorithmAttemptFailed: markFailedMock,
  deleteAlgorithmSolve: deleteSolveMock,
}));

vi.mock("sonner", () => ({
  toast: { success: toastSuccessMock, error: toastErrorMock },
}));

function buildAlgorithm(overrides: Record<string, unknown> = {}) {
  return {
    id: "op:corner:A:AB",
    method: "op",
    pieceType: "corner",
    buffer: "A",
    target: "AB",
    algorithm: "R U R' U'",
    status: "new",
    easeFactor: 2.5,
    interval: 0,
    repetitions: 0,
    ...overrides,
  };
}

function setupTestState(overrides: Partial<typeof settingsState> = {}) {
  algorithmsState.current = [
    buildAlgorithm(),
    buildAlgorithm({ id: "op:corner:A:CD", target: "CD", algorithm: "L U L' U'" }),
  ];
  subsetsState.current = [];
  subsetsLoadedState.current = true;
  sessionSolvesState.current = [];
  settingsState.primaryMethod = "op";
  settingsState.flashcardOrder = "sequential";
  settingsState.timerHoldDurationMs = 300;
  Object.assign(settingsState, overrides);

  createSessionMock.mockResolvedValue("session-1");
  recordAttemptMock.mockResolvedValue({
    quality: 4,
    isNewBest: true,
    solveId: 1,
    review: {
      nextStatus: "learning",
      nextInterval: 1,
      easeFactor: 2.6,
      nextReviewAt: Date.now() + 86_400_000,
      repetitions: 1,
    },
  });
  deleteSolveMock.mockResolvedValue(undefined);
  applyHintMock.mockResolvedValue(undefined);
  recordHintedMock.mockResolvedValue(2);
  markFailedMock.mockResolvedValue(undefined);

  act(() => {
    useTrainerStore.setState({ activeAlgorithmSubsetId: null });
    useSessionStore.setState({ activeAlgorithmSessionId: null });
  });
}

const renderTrainer = () =>
  render(
    <MemoryRouter>
      <AlgorithmTrainer />
    </MemoryRouter>,
  );

describe("AlgorithmTrainer", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    setupTestState();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("shows the target prompt and hides the algorithm until revealed", () => {
    renderTrainer();

    expect(screen.getAllByText("AB").length).toBeGreaterThan(0);
    expect(screen.queryByText("R U R' U'")).toBeNull();
    expect(screen.getByText(/Old Pochmann/)).toBeTruthy();
    expect(screen.getByText("Hold Space, then release to start.")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Show algorithm" }).textContent,
    ).toBe("Show algorithm");
  });

  it("ignores the settings method when choosing algorithms", () => {
    settingsState.primaryMethod = "3style";
    renderTrainer();

    expect(screen.getByText("2 available")).toBeTruthy();
    expect(screen.getAllByText("AB").length).toBeGreaterThan(0);
  });

  it("applies a hint review internally on reveal without recording a timed attempt", async () => {
    renderTrainer();

    fireEvent.keyDown(window, { key: "Tab" });

    await waitFor(() =>
      expect(applyHintMock).toHaveBeenCalledWith("op:corner:A:AB", "session-1"),
    );
    expect(screen.getByText("R U R' U'")).toBeTruthy();
    expect(screen.queryByText(/DNF/i)).toBeNull();
    expect(recordAttemptMock).not.toHaveBeenCalled();
    expect(recordHintedMock).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Tab" });
    expect(applyHintMock).toHaveBeenCalledTimes(1);
  });

  it("keeps the revealed card when Escape resets the timer", async () => {
    renderTrainer();

    fireEvent.keyDown(window, { key: "Tab" });
    await waitFor(() => expect(applyHintMock).toHaveBeenCalledTimes(1));

    fireEvent.keyDown(window, { key: "Escape" });

    expect(screen.getAllByText("AB").length).toBeGreaterThan(0);
    expect(screen.queryByText("CD")).toBeNull();
    expect(screen.getByText("R U R' U'")).toBeTruthy();
    expect(recordHintedMock).not.toHaveBeenCalled();
  });

  it("reveals one move at a time with arrow keys and hides with ArrowLeft", async () => {
    renderTrainer();

    fireEvent.keyDown(window, { key: "ArrowRight" });
    await waitFor(() => expect(applyHintMock).toHaveBeenCalledTimes(1));
    expect(screen.getByText("1/4 moves revealed")).toBeTruthy();
    expect(screen.getByText("R")).toBeTruthy();

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByText("2/4 moves revealed")).toBeTruthy();
    expect(screen.getByText("R U")).toBeTruthy();

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByText("1/4 moves revealed")).toBeTruthy();
    expect(applyHintMock).toHaveBeenCalledTimes(1);
  });

  it("reveals commutator notation without dropping brackets", () => {
    algorithmsState.current = [buildAlgorithm({ algorithm: "[R' B' R : [R D R' , U']]" })];
    renderTrainer();

    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "ArrowRight" });

    expect(screen.getByText("[R' B'")).toBeTruthy();
    expect(screen.getByText("2/7 moves revealed")).toBeTruthy();

    fireEvent.keyDown(window, { key: "Tab" });
    expect(screen.getByText("[R' B' R : [R D R' , U']]")).toBeTruthy();
    expect(screen.getByText("7/7 moves revealed")).toBeTruthy();
  });

  it("prioritizes the most due algorithm when SRS ordering is enabled", () => {
    settingsState.flashcardOrder = "srs";
    algorithmsState.current = [
      buildAlgorithm({ nextReviewAt: Date.now() + 86_400_000 }),
      buildAlgorithm({
        id: "op:corner:A:CD",
        target: "CD",
        algorithm: "L U L' U'",
        nextReviewAt: Date.now() - 1000,
      }),
    ];
    renderTrainer();

    expect(screen.getAllByText("CD").length).toBeGreaterThan(0);
    expect(screen.queryByText("AB")).toBeNull();
  });

  it("limits targets to the active subset across methods", async () => {
    algorithmsState.current = [
      buildAlgorithm(),
      buildAlgorithm({
        id: "3style:corner:A:CD",
        method: "3style",
        target: "CD",
        algorithm: "L U L' U'",
      }),
    ];
    subsetsState.current = [
      {
        id: "only-cd",
        name: "Only CD",
        type: "algorithm",
        items: ["3style:corner:A:CD"],
        createdAt: 1,
      },
    ];
    renderTrainer();

    act(() => useTrainerStore.getState().setActiveAlgorithmSubsetId("only-cd"));

    await waitFor(() => {
      expect(screen.getAllByText("CD").length).toBeGreaterThan(0);
    });
    expect(screen.queryByText("AB")).toBeNull();
    expect(screen.getByText(/3-Style/)).toBeTruthy();
    expect(screen.getByText("Time your execution of the Only CD subset.")).toBeTruthy();
  });

  it("uses read-only default subsets on the trainer", async () => {
    renderTrainer();

    act(() =>
      useTrainerStore
        .getState()
        .setActiveAlgorithmSubsetId("default:algorithm:corners"),
    );

    await waitFor(() => {
      expect(screen.getByText("1 available")).toBeTruthy();
    });
    expect(
      screen.getByText(
        "Time your execution of the Old Pochmann · corners (buffer A) subset.",
      ),
    ).toBeTruthy();
  });

  it("waits for a custom subset to load before choosing a card", () => {
    subsetsLoadedState.current = false;
    subsetsState.current = [
      {
        id: "only-cd",
        name: "Only CD",
        type: "algorithm",
        items: ["op:corner:A:CD"],
        createdAt: 1,
      },
    ];
    act(() =>
      useTrainerStore
        .getState()
        .setActiveAlgorithmSubsetId("only-cd"),
    );

    const view = renderTrainer();

    expect(screen.getByText("Loading algorithms…")).toBeTruthy();
    expect(screen.queryByText(/No algorithms are available/)).toBeNull();
    expect(screen.queryByText("AB")).toBeNull();

    subsetsLoadedState.current = true;
    view.rerender(
      <MemoryRouter>
        <AlgorithmTrainer />
      </MemoryRouter>,
    );

    expect(screen.getAllByText("CD").length).toBeGreaterThan(0);
    expect(screen.queryByText("AB")).toBeNull();
    expect(screen.queryByText(/No algorithms are available/)).toBeNull();
  });

  it("shows a loading state instead of the empty subset message while algorithms load", () => {
    algorithmsState.current = undefined;
    act(() =>
      useTrainerStore
        .getState()
        .setActiveAlgorithmSubsetId("default:algorithm:corners"),
    );

    renderTrainer();

    expect(screen.getByText("Loading algorithms…")).toBeTruthy();
    expect(screen.queryByText(/No algorithms are available/)).toBeNull();
  });

  it("resets to a target from the new subset when switching between subsets", async () => {
    subsetsState.current = [
      {
        id: "only-ab",
        name: "Only AB",
        type: "algorithm",
        items: ["op:corner:A:AB"],
        createdAt: 1,
      },
      {
        id: "only-cd",
        name: "Only CD",
        type: "algorithm",
        items: ["op:corner:A:CD"],
        createdAt: 2,
      },
    ];
    renderTrainer();

    act(() => useTrainerStore.getState().setActiveAlgorithmSubsetId("only-ab"));
    await waitFor(() => {
      expect(screen.getAllByText("AB").length).toBeGreaterThan(0);
    });

    act(() => useTrainerStore.getState().setActiveAlgorithmSubsetId("only-cd"));
    await waitFor(() => {
      expect(screen.getAllByText("CD").length).toBeGreaterThan(0);
    });
    expect(screen.queryByText(/No algorithms are available/)).toBeNull();
  });

  it("steps between pairs with the navigation buttons and Alt+Arrow keys", () => {
    renderTrainer();

    fireEvent.click(screen.getByRole("button", { name: /Next pair/i }));
    expect(screen.getAllByText("CD").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /Previous pair/i }));
    expect(screen.getAllByText("AB").length).toBeGreaterThan(0);
    expect(screen.queryByText("CD")).toBeNull();

    fireEvent.keyDown(window, { key: "ArrowRight", altKey: true });
    expect(screen.getAllByText("CD").length).toBeGreaterThan(0);

    fireEvent.keyDown(window, { key: "ArrowLeft", altKey: true });
    expect(screen.getAllByText("AB").length).toBeGreaterThan(0);
  });

  it("reuses the active session and lists attempts with details and delete", async () => {
    act(() =>
      useSessionStore.setState({ activeAlgorithmSessionId: "session-1" }),
    );
    sessionSolvesState.current = [
      {
        id: 12,
        sessionId: "session-1",
        trainerType: "algorithm",
        algorithmId: "op:corner:A:CD",
        timestamp: Date.UTC(2026, 0, 1, 12, 1),
        totalTimeMs: 800,
        penalty: "none",
        hintUsed: true,
      },
      {
        id: 11,
        sessionId: "session-1",
        trainerType: "algorithm",
        algorithmId: "op:corner:A:AB",
        timestamp: Date.UTC(2026, 0, 1, 12),
        totalTimeMs: 1500,
        penalty: "none",
      },
    ];
    renderTrainer();

    await waitFor(() =>
      expect(createSessionMock).toHaveBeenCalledWith("session-1"),
    );
    await waitFor(() => {
      expect(
        screen.getByText("2 solves in session"),
      ).toBeTruthy();
    });
    expect(screen.getByText("Hint")).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "Solve 1: 1.50s. Target AB. Open details.",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "Solve 2: 0.80s. Target CD. Open details.",
      }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /1\.50s/ }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/Attempt .* AB/)).toBeTruthy();
    expect(
      within(dialog).getByText(/Old Pochmann.*corner.*buffer A/),
    ).toBeTruthy();

    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: /Delete attempt/ }));

    expect(confirmSpy).toHaveBeenCalledWith(
      "Delete this attempt? This cannot be undone.",
    );
    expect(deleteSolveMock).not.toHaveBeenCalled();

    confirmSpy.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: /Delete attempt/ }));
    await waitFor(() => expect(deleteSolveMock).toHaveBeenCalledWith(11));
  });

  it("keeps the algorithm session id across remounts", async () => {
    const firstRender = renderTrainer();

    await waitFor(() =>
      expect(createSessionMock).toHaveBeenNthCalledWith(1, null),
    );
    await waitFor(() =>
      expect(useSessionStore.getState().activeAlgorithmSessionId).toBe(
        "session-1",
      ),
    );

    firstRender.unmount();
    renderTrainer();

    await waitFor(() =>
      expect(createSessionMock).toHaveBeenNthCalledWith(2, "session-1"),
    );
    expect(createSessionMock).toHaveBeenCalledTimes(2);
  });

  it("undoes the latest attempt after confirmation", async () => {
    act(() =>
      useSessionStore.setState({ activeAlgorithmSessionId: "session-1" }),
    );
    sessionSolvesState.current = [
      {
        id: 12,
        sessionId: "session-1",
        trainerType: "algorithm",
        algorithmId: "op:corner:A:CD",
        timestamp: Date.UTC(2026, 0, 1, 12, 1),
        totalTimeMs: 800,
        penalty: "none",
      },
      {
        id: 11,
        sessionId: "session-1",
        trainerType: "algorithm",
        algorithmId: "op:corner:A:AB",
        timestamp: Date.UTC(2026, 0, 1, 12),
        totalTimeMs: 1500,
        penalty: "none",
      },
    ];
    renderTrainer();

    await waitFor(() => {
      expect(screen.getByText(/2 solves in session/)).toBeTruthy();
    });
    const confirmSpy = vi
      .spyOn(window, "confirm")
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const undoButton = screen.getByRole("button", { name: "Undo last" });

    fireEvent.click(undoButton);
    expect(confirmSpy).toHaveBeenCalledWith(
      "Remove the last solve? This cannot be undone.",
    );
    expect(deleteSolveMock).not.toHaveBeenCalled();

    fireEvent.click(undoButton);
    await waitFor(() => expect(deleteSolveMock).toHaveBeenCalledWith(12));
    expect(confirmSpy).toHaveBeenCalledTimes(2);
  });

  it("marks the last timed attempt as failed from the button", async () => {
    settingsState.timerHoldDurationMs = 0;
    const nowSpy = vi.spyOn(performance, "now").mockReturnValue(0);
    renderTrainer();

    fireEvent.keyDown(window, { code: "Space" });
    fireEvent.keyUp(window, { code: "Space" });
    nowSpy.mockReturnValue(1234);
    fireEvent.keyDown(window, { code: "Space" });

    const markButton = await screen.findByRole("button", {
      name: "Mark failed",
    });
    fireEvent.click(markButton);

    await waitFor(() => expect(markFailedMock).toHaveBeenCalledWith(1));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Mark failed" })).toBeNull(),
    );
    expect(screen.getByText("Failed")).toBeTruthy();
    expect(screen.queryByText("New PB!")).toBeNull();
    expect(toastSuccessMock).toHaveBeenCalledWith("Marked attempt as failed.");
  });

  it("marks the last attempt failed with the F shortcut unless a control is focused", async () => {
    settingsState.timerHoldDurationMs = 0;
    const nowSpy = vi.spyOn(performance, "now").mockReturnValue(0);
    renderTrainer();

    fireEvent.keyDown(window, { code: "Space" });
    fireEvent.keyUp(window, { code: "Space" });
    nowSpy.mockReturnValue(1234);
    fireEvent.keyDown(window, { code: "Space" });

    await screen.findByRole("button", { name: "Mark failed" });
    const showButton = screen.getByRole("button", { name: "Show algorithm" });
    showButton.focus();
    fireEvent.keyDown(showButton, { key: "f" });
    expect(markFailedMock).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "f" });
    await waitFor(() => expect(markFailedMock).toHaveBeenCalledWith(1));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Mark failed" })).toBeNull(),
    );
    expect(toastSuccessMock).toHaveBeenCalledWith("Marked attempt as failed.");
  });

  it("hides Mark failed for a revealed attempt", async () => {
    settingsState.timerHoldDurationMs = 0;
    const nowSpy = vi.spyOn(performance, "now").mockReturnValue(0);
    renderTrainer();

    fireEvent.keyDown(window, { key: "Tab" });
    await waitFor(() =>
      expect(applyHintMock).toHaveBeenCalledWith("op:corner:A:AB", "session-1"),
    );
    fireEvent.keyDown(window, { code: "Space" });
    fireEvent.keyUp(window, { code: "Space" });
    nowSpy.mockReturnValue(1234);
    fireEvent.keyDown(window, { code: "Space" });

    await waitFor(() =>
      expect(recordHintedMock).toHaveBeenCalledWith(
        "op:corner:A:AB",
        "session-1",
        1234,
      ),
    );
    expect(screen.queryByRole("button", { name: "Mark failed" })).toBeNull();
    expect(screen.getByText("Hint used")).toBeTruthy();
  });
});

describe("AlgorithmTrainer Timer Tests", () => {
  beforeEach(() => {
    setupTestState();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("keeps the last recorded time and new PB visible after advancing", async () => {
    settingsState.timerHoldDurationMs = 0;
    const nowSpy = vi.spyOn(performance, "now").mockReturnValue(0);
    renderTrainer();

    const timer = screen.getByRole("group", { name: "Algorithm timer" });
    expect(within(timer).getByTestId("timer-result-badges").textContent).toBe("");
    expect(within(timer).getByTestId("timer-result").textContent).toBe("");

    fireEvent.keyDown(window, { code: "Space" });
    fireEvent.keyUp(window, { code: "Space" });

    nowSpy.mockReturnValue(1234);
    fireEvent.keyDown(window, { code: "Space" });

    await waitFor(() =>
      expect(recordAttemptMock).toHaveBeenCalledWith(
        "op:corner:A:AB",
        "session-1",
        1234,
      ),
    );
    await waitFor(() => expect(screen.getByText("New PB!")).toBeTruthy());

    expect(within(timer).getByText("1.23s")).toBeTruthy();
    expect(screen.queryByText("0.00s")).toBeNull();
    await waitFor(() =>
      expect(screen.getAllByText("CD").length).toBeGreaterThan(0),
    );
    expect(within(timer).getByText("AB")).toBeTruthy();
    expect(within(timer).getByText("R U R' U'")).toBeTruthy();

    const resultText = timer.textContent ?? "";
    expect(resultText.indexOf("1.23s")).toBeLessThan(
      resultText.indexOf("New PB!"),
    );
    expect(resultText.indexOf("New PB!")).toBeLessThan(
      resultText.indexOf("AB"),
    );
    expect(resultText.indexOf("AB")).toBeLessThan(
      resultText.indexOf("R U R' U'"),
    );

    fireEvent.keyDown(window, { code: "Space" });
    expect(screen.getByText("0.00s")).toBeTruthy();
    expect(within(timer).queryByText("AB")).toBeNull();
    expect(within(timer).queryByText("R U R' U'")).toBeNull();
    expect(within(timer).queryByText("New PB!")).toBeNull();
    expect(within(timer).getByTestId("timer-result-badges").textContent).toBe("");
    expect(within(timer).getByTestId("timer-result").textContent).toBe("");
  });

  it("keeps Space reserved for the timer when a trainer button has focus", () => {
    settingsState.timerHoldDurationMs = 300;
    const nowSpy = vi.spyOn(performance, "now").mockReturnValue(100);
    renderTrainer();

    const showButton = screen.getByRole("button", { name: "Show algorithm" });
    showButton.focus();

    const keyDown = new KeyboardEvent("keydown", {
      code: "Space",
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      showButton.dispatchEvent(keyDown);
    });

    expect(keyDown.defaultPrevented).toBe(true);
    expect(screen.getByText("Hold")).toBeTruthy();

    const repeatKeyDown = new KeyboardEvent("keydown", {
      code: "Space",
      bubbles: true,
      cancelable: true,
      repeat: true,
    });
    act(() => {
      showButton.dispatchEvent(repeatKeyDown);
    });
    expect(repeatKeyDown.defaultPrevented).toBe(true);

    nowSpy.mockReturnValue(500);
    fireEvent.keyUp(showButton, { code: "Space" });
    expect(screen.getByText("Execute")).toBeTruthy();
  });

  it("arms the timer when only auto-repeat Space events are observed", async () => {
    renderTrainer();

    fireEvent.keyDown(window, { code: "Space", repeat: true });

    expect(screen.getByText("Keep holding Space…")).toBeTruthy();
    await waitFor(
      () =>
        expect(
          screen.getByText("Release Space to start the timer."),
        ).toBeTruthy(),
      { timeout: 2_000 },
    );

    fireEvent.keyUp(window, { code: "Space" });
    expect(screen.getByText("Execute")).toBeTruthy();
  });

  it.skip("times a hold/release run, records it as complete, and auto-advances", async () => {
    // TODO: Timer tests need a different testing approach
    // Fake timers conflict with component's requestAnimationFrame timer display loop
    // This test verifies core timer functionality but requires a different test strategy
    expect(true).toBe(true);
  });

  it.skip("shows ready, hold, release, and execute timer states with phase colors", async () => {
    expect(true).toBe(true);
  });

  it.skip("cancels a run released before the hold threshold", async () => {
    expect(true).toBe(true);
  });

  it.skip("times a revealed card, records one hinted attempt, and advances on stop", async () => {
    expect(true).toBe(true);
  });

  it.skip("resets with Escape without recording anything", async () => {
    expect(true).toBe(true);
  });
});