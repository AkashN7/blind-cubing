import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AlgorithmTrainer } from "./AlgorithmTrainer";
import { useTrainerStore } from "@/stores/trainer-store";

const {
  algorithmsState,
  subsetsState,
  sessionSolvesState,
  settingsState,
  createSessionMock,
  recordAttemptMock,
  applyHintMock,
  recordHintedMock,
  deleteSolveMock,
} = vi.hoisted(() => ({
  algorithmsState: { current: [] as Array<Record<string, unknown>> },
  subsetsState: { current: [] as Array<Record<string, unknown>> },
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
  deleteSolveMock: vi.fn(),
}));

vi.mock("@/db/hooks", () => ({
  useAlgorithms: () => algorithmsState.current,
  useSubsets: () => subsetsState.current,
  useSessionSolves: (sessionId: string | null) => (sessionId ? sessionSolvesState.current : []),
}));

vi.mock("@/stores/settings-store", () => ({
  useSettingsStore: (selector: (state: typeof settingsState) => unknown) => selector(settingsState),
}));

vi.mock("@/lib/algorithms/algorithm-training", () => ({
  createAlgorithmSession: createSessionMock,
  recordAlgorithmAttempt: recordAttemptMock,
  applyHintReview: applyHintMock,
  recordHintedAttempt: recordHintedMock,
  deleteAlgorithmSolve: deleteSolveMock,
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

let nowValue = 1000;

describe("AlgorithmTrainer", () => {
  beforeEach(() => {
    nowValue = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => nowValue);
    vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());

    algorithmsState.current = [
      buildAlgorithm(),
      buildAlgorithm({ id: "op:corner:A:CD", target: "CD", algorithm: "L U L' U'" }),
    ];
    subsetsState.current = [];
    sessionSolvesState.current = [];
    settingsState.primaryMethod = "op";
    settingsState.flashcardOrder = "sequential";
    settingsState.timerHoldDurationMs = 300;

    createSessionMock.mockResolvedValue("session-1");
    recordAttemptMock.mockResolvedValue({
      quality: 4,
      isNewBest: true,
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
    recordHintedMock.mockResolvedValue(undefined);

    act(() => useTrainerStore.setState({ activeAlgorithmSubsetId: null }));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const renderTrainer = () =>
    render(
      <MemoryRouter>
        <AlgorithmTrainer />
      </MemoryRouter>,
    );

  it("shows the target prompt and hides the algorithm until revealed", () => {
    renderTrainer();

    expect(screen.getAllByText("AB").length).toBeGreaterThan(0);
    expect(screen.queryByText("R U R' U'")).toBeNull();
    expect(screen.getByText(/Old Pochmann/)).toBeTruthy();
    expect(screen.getByText("Hold Space, then release to start.")).toBeTruthy();
  });

  it("ignores the settings method when choosing algorithms", () => {
    settingsState.primaryMethod = "3style";
    renderTrainer();

    expect(screen.getByText("2 available")).toBeTruthy();
    expect(screen.getAllByText("AB").length).toBeGreaterThan(0);
  });

  it("times a hold/release run, records it as complete, and auto-advances", async () => {
    renderTrainer();

    fireEvent.keyDown(window, { code: "Space" });
    expect(screen.getByText("Keep holding…")).toBeTruthy();

    nowValue += 300;
    fireEvent.keyUp(window, { code: "Space" });
    expect(screen.getByText("0.00s")).toBeTruthy();

    nowValue += 1234;
    fireEvent.keyDown(window, { code: "Space" });

    await waitFor(() => {
      expect(recordAttemptMock).toHaveBeenCalledWith("op:corner:A:AB", "session-1", 1234);
    });

    await waitFor(() => {
      expect(screen.getAllByText("1.23s").length).toBeGreaterThan(0);
    });
    expect(screen.getByText("New PB!")).toBeTruthy();
    expect(screen.getAllByText("CD").length).toBeGreaterThan(0);
  });

  it("cancels a run released before the hold threshold", () => {
    renderTrainer();

    fireEvent.keyDown(window, { code: "Space" });
    nowValue += 100;
    fireEvent.keyUp(window, { code: "Space" });

    expect(screen.getByText("Hold Space, then release to start.")).toBeTruthy();
    expect(recordAttemptMock).not.toHaveBeenCalled();
  });

  it("applies a hint review internally on reveal without recording an attempt", async () => {
    renderTrainer();

    fireEvent.keyDown(window, { key: "Tab" });

    await waitFor(() => expect(applyHintMock).toHaveBeenCalledWith("op:corner:A:AB"));
    expect(screen.getByText("R U R' U'")).toBeTruthy();
    expect(screen.queryByText(/DNF/i)).toBeNull();
    expect(recordAttemptMock).not.toHaveBeenCalled();
    expect(recordHintedMock).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Tab" });
    expect(applyHintMock).toHaveBeenCalledTimes(1);
  });

  it("times a revealed card, records one hinted attempt, and advances on stop", async () => {
    renderTrainer();

    fireEvent.keyDown(window, { key: "Tab" });
    await waitFor(() => expect(applyHintMock).toHaveBeenCalledTimes(1));

    fireEvent.keyDown(window, { code: "Space" });
    expect(screen.getAllByText("AB").length).toBeGreaterThan(0);
    expect(screen.queryByText("CD")).toBeNull();

    nowValue += 300;
    fireEvent.keyUp(window, { code: "Space" });
    nowValue += 1500;
    fireEvent.keyDown(window, { code: "Space" });

    await waitFor(() => {
      expect(recordHintedMock).toHaveBeenCalledWith("op:corner:A:AB", "session-1", 1500);
    });
    await waitFor(() => expect(screen.getAllByText("CD").length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.getAllByText("1.50s").length).toBeGreaterThan(0));
    expect(screen.getByText("Hint used")).toBeTruthy();
    expect(recordHintedMock).toHaveBeenCalledTimes(1);
    expect(recordAttemptMock).not.toHaveBeenCalled();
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

  it("resets with Escape without recording anything", () => {
    renderTrainer();

    fireEvent.keyDown(window, { code: "Space" });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByText("Hold Space, then release to start.")).toBeTruthy();

    fireEvent.keyDown(window, { code: "Space" });
    nowValue += 400;
    fireEvent.keyUp(window, { code: "Space" });
    nowValue += 500;
    fireEvent.keyDown(window, { key: "Escape" });

    expect(recordAttemptMock).not.toHaveBeenCalled();
    expect(screen.getByText("0.00s")).toBeTruthy();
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

  it("starts a fresh session on mount and lists attempts with details and delete", async () => {
    sessionSolvesState.current = [
      {
        id: 11,
        sessionId: "session-1",
        trainerType: "algorithm",
        algorithmId: "op:corner:A:AB",
        timestamp: Date.UTC(2026, 0, 1, 12),
        totalTimeMs: 1500,
        penalty: "none",
      },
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
    ];
    renderTrainer();

    await waitFor(() => expect(createSessionMock).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      expect(screen.getByText("2 attempts · best 1.50s")).toBeTruthy();
    });
    expect(screen.getByText("Hint")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /1\.50s/ }));
    expect(screen.getByText("Attempt · AB")).toBeTruthy();
    expect(screen.getByText("Old Pochmann · corner · buffer A")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Delete attempt/ }));
    await waitFor(() => expect(deleteSolveMock).toHaveBeenCalledWith(11));
  });
});
