import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { MemoTrainer } from "./MemoTrainer";
import { useTrainerStore } from "@/stores/trainer-store";

const { updateMock, getPairMock, getMemoPairsMock, getFlashcardOrderMock } = vi.hoisted(() => ({
  updateMock: vi.fn(),
  getPairMock: vi.fn(),
  getMemoPairsMock: vi.fn(),
  getFlashcardOrderMock: vi.fn(),
}));

vi.mock("@/db/hooks", () => ({
  useMemoPairs: () => getMemoPairsMock(),
  useSubsets: () => [
    {
      id: "only-ac",
      name: "Only AC",
      type: "memo",
      items: ["AC"],
      createdAt: 1,
    },
  ],
}));

vi.mock("@/db/database", () => ({
  db: {
    memoPairs: { get: getPairMock, update: updateMock },
  },
}));

vi.mock("@/stores/settings-store", () => ({
  useSettingsStore: (selector: (state: { flashcardOrder: string }) => unknown) =>
    selector({ flashcardOrder: getFlashcardOrderMock() }),
}));

vi.mock("@/lib/timer/timer-engine", () => ({
  createCardTimer: () => ({
    reset: vi.fn(),
    read: () => 100,
    stop: () => 100,
  }),
}));

describe("MemoTrainer", () => {
  const initialPairs = [
    { id: "AB", word: "Apple", status: "new" as const, correctCount: 0, incorrectCount: 0 },
    { id: "AC", word: "Acorn", status: "new" as const, correctCount: 0, incorrectCount: 0 },
  ];

  beforeEach(() => {
    updateMock.mockClear();
    getMemoPairsMock.mockReturnValue(initialPairs);
    getFlashcardOrderMock.mockReturnValue("sequential");
    const pairState = new Map(initialPairs.map((pair) => [pair.id, { ...pair }]));
    getPairMock.mockImplementation(async (id: string) => pairState.get(id));
    updateMock.mockImplementation(async (id: string, patch: Record<string, unknown>) => {
      const pair = pairState.get(id);
      if (pair) Object.assign(pair, patch);
    });
    act(() => useTrainerStore.setState({ activeSubsetId: null }));
  });

  const renderTrainer = () =>
    render(
      <MemoryRouter>
        <MemoTrainer />
      </MemoryRouter>,
    );
  const getCurrentPairId = () => {
    const promptText = screen.getByText("Prompt").parentElement?.textContent ?? "";
    return ["AB", "AC"].find((id) => promptText.includes(id))!;
  };
  const getWord = (pairId: string) => initialPairs.find((pair) => pair.id === pairId)!.word;

  it("keeps the current pair after a wrong submission and increments its incorrect count", async () => {
    const user = userEvent.setup();
    getFlashcardOrderMock.mockReturnValue("random");
    const { rerender } = renderTrainer();
    const pairBeforeSubmission = getCurrentPairId();

    await user.type(screen.getByRole("textbox", { name: "Your answer" }), "wrong");
    await user.click(screen.getByRole("button", { name: /Submit/i }));

    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith(
        pairBeforeSubmission,
        expect.objectContaining({
          incorrectCount: 1,
          status: "new",
          interval: 0,
          repetitions: 0,
        }),
      );
    });
    getMemoPairsMock.mockReturnValue(
      initialPairs
        .map((pair) => ({
          ...pair,
          incorrectCount: pair.id === pairBeforeSubmission ? 1 : pair.incorrectCount,
        }))
        .reverse(),
    );
    rerender(
      <MemoryRouter>
        <MemoTrainer />
      </MemoryRouter>,
    );

    expect(getCurrentPairId()).toBe(pairBeforeSubmission);
    expect(screen.getByRole("status").textContent).toMatch(/try again/i);
    expect(screen.getByText("1 wrong")).toBeTruthy();
  });

  it("reveals on Tab and advances on a correct submission without scoring the learning attempt", async () => {
    const user = userEvent.setup();
    renderTrainer();

    const answerInput = screen.getByRole("textbox", { name: "Your answer" });
    const currentPair = getCurrentPairId();
    const nextPair = currentPair === "AB" ? "AC" : "AB";
    answerInput.focus();
    await user.keyboard("{Tab}");

    await waitFor(() => expect(screen.getByText(getWord(currentPair))).toBeTruthy());
    expect(document.activeElement).toBe(answerInput);

    await user.type(answerInput, `${getWord(currentPair)}{Enter}`);

    await waitFor(() => {
      expect(getCurrentPairId()).toBe(nextPair);
    });
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(updateMock).toHaveBeenCalledWith(
      currentPair,
      expect.objectContaining({
        incorrectCount: 1,
        status: "new",
        interval: 0,
        repetitions: 0,
      }),
    );
    expect(updateMock.mock.calls[0][1]).not.toHaveProperty("correctCount");
    expect(screen.getByText("0 correct")).toBeTruthy();
    expect(screen.getByText("1 wrong")).toBeTruthy();
  });

  it("records a correct answer in the SRS schedule and advances", async () => {
    const user = userEvent.setup();
    renderTrainer();

    const currentPair = getCurrentPairId();
    await user.type(
      screen.getByRole("textbox", { name: "Your answer" }),
      `${getWord(currentPair)}{Enter}`,
    );

    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith(
        currentPair,
        expect.objectContaining({
          correctCount: 1,
          status: "learning",
          interval: expect.closeTo(1 / 1440),
          repetitions: 1,
          easeFactor: 2.7,
        }),
      );
    });
    expect(getCurrentPairId()).not.toBe(currentPair);
  });

  it("stays on the same pair and counts a wrong submission after revealing the answer", async () => {
    const user = userEvent.setup();
    const { rerender } = renderTrainer();

    const answerInput = screen.getByRole("textbox", { name: "Your answer" });
    const currentPair = getCurrentPairId();
    const currentWord = getWord(currentPair);
    await user.click(screen.getByRole("button", { name: /Show answer/i }));
    await waitFor(() => expect(screen.getByText(currentWord)).toBeTruthy());
    await user.type(answerInput, `wrong{Enter}`);

    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith(
        currentPair,
        expect.objectContaining({
          incorrectCount: 2,
          status: "new",
          interval: 0,
          repetitions: 0,
        }),
      );
    });
    getMemoPairsMock.mockReturnValue([
      ...initialPairs
        .map((pair) => ({
          ...pair,
          incorrectCount: pair.id === currentPair ? 2 : pair.incorrectCount,
        }))
        .reverse(),
    ]);
    rerender(
      <MemoryRouter>
        <MemoTrainer />
      </MemoryRouter>,
    );

    expect(getCurrentPairId()).toBe(currentPair);
    expect(screen.getByText(currentWord)).toBeTruthy();
    expect(screen.getByText("0 correct")).toBeTruthy();
    expect(screen.getByText("2 wrong")).toBeTruthy();
  });

  it("counts a reveal once even if Show answer is activated repeatedly", async () => {
    const user = userEvent.setup();
    renderTrainer();

    const showAnswer = screen.getByRole("button", { name: /Show answer/i });
    await user.click(showAnswer);
    await waitFor(() => expect(screen.getByText(/1 wrong/)).toBeTruthy());
    await user.click(showAnswer);

    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText("1 wrong")).toBeTruthy();
  });

  it("exposes only submit and show-answer action buttons", () => {
    renderTrainer();

    expect(screen.getByRole("button", { name: /Submit/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Show answer/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Skip|Again|Correct|Check/i })).toBeNull();
  });

  it("auto-focuses the answer input on load", () => {
    renderTrainer();

    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Your answer" }));
  });

  it("reveals the hint when Tab is pressed outside the input", async () => {
    renderTrainer();
    const currentPair = getCurrentPairId();

    fireEvent.keyDown(document.body, { key: "Tab" });

    await waitFor(() => expect(screen.getByText(getWord(currentPair))).toBeTruthy());
    expect(updateMock).toHaveBeenCalledWith(
      currentPair,
      expect.objectContaining({ incorrectCount: 1 }),
    );
  });

  it("steps between pairs with navigation buttons and Alt+Arrow keys", () => {
    renderTrainer();

    fireEvent.click(screen.getByRole("button", { name: /Next pair/i }));
    expect(getCurrentPairId()).toBe("AC");

    fireEvent.click(screen.getByRole("button", { name: /Previous pair/i }));
    expect(getCurrentPairId()).toBe("AB");

    fireEvent.keyDown(window, { key: "ArrowRight", altKey: true });
    expect(getCurrentPairId()).toBe("AC");

    fireEvent.keyDown(window, { key: "ArrowLeft", altKey: true });
    expect(getCurrentPairId()).toBe("AB");
  });

  it("prioritizes the next due card when SRS ordering is enabled", () => {
    getFlashcardOrderMock.mockReturnValue("srs");
    const now = Date.now();
    getMemoPairsMock.mockReturnValue([
      {
        ...initialPairs[0],
        status: "reviewing",
        interval: 6,
        nextReviewAt: now + 3 * 24 * 60 * 60 * 1000,
      },
      {
        ...initialPairs[1],
        status: "learning",
        interval: 1,
        nextReviewAt: now - 1000,
      },
    ]);
    renderTrainer();

    expect(getCurrentPairId()).toBe("AC");
    expect(screen.getByText(/learning · due now/i)).toBeTruthy();
  });

  it("lets the user select a subset on the trainer and limits cards to its pairs", async () => {
    renderTrainer();

    expect(screen.getByRole("combobox", { name: "Select memo training subset" })).toBeTruthy();
    act(() => useTrainerStore.getState().setActiveSubsetId("only-ac"));

    await waitFor(() => {
      expect(getCurrentPairId()).toBe("AC");
    });
    expect(screen.getByText("Recall the paired word and type it to check your answer · Only AC.")).toBeTruthy();
  });
});
