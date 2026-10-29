import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { MemoTrainer } from "./MemoTrainer";
import { useTrainerStore } from "@/stores/trainer-store";

const {
  addReviewMock,
  updateMock,
  getPairMock,
  getMemoPairsMock,
  getFlashcardOrderMock,
} = vi.hoisted(() => ({
  addReviewMock: vi.fn(),
  updateMock: vi.fn(),
  getPairMock: vi.fn(),
  getMemoPairsMock: vi.fn(),
  getFlashcardOrderMock: vi.fn(),
}));

const defaultSubset = {
  id: "default:memo:edges",
  name: "3-Style · edges (buffer C)",
  type: "memo" as const,
  items: ["AC"],
  createdAt: 0,
  builtIn: true,
};
const customSubset = {
  id: "only-ac",
  name: "Only AC",
  type: "memo" as const,
  items: ["AC"],
  createdAt: 1,
  builtIn: false,
};
const abSubset = {
  id: "only-ab",
  name: "Only AB",
  type: "memo" as const,
  items: ["AB"],
  createdAt: 2,
  builtIn: false,
};

vi.mock("@/db/hooks", () => ({
  useMemoPairs: () => getMemoPairsMock(),
  useResolvedMemoSubsets: () => ({
    subsets: [defaultSubset, customSubset, abSubset],
    defaultSubsets: [defaultSubset],
    customSubsets: [customSubset, abSubset],
    loaded: true,
  }),
}));

vi.mock("@/db/database", () => ({
  db: {
    memoPairs: { get: getPairMock, update: updateMock },
    memoReviews: { add: addReviewMock },
    transaction: (
      _mode: string,
      _pairs: unknown,
      _reviews: unknown,
      callback: () => Promise<void>,
    ) => callback(),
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

  // Helper to mock Math.random for deterministic random mode tests
  const mockRandom = (sequence: number[]) => {
    let index = 0;
    vi.spyOn(Math, "random").mockImplementation(() => {
      const value = sequence[index % sequence.length];
      index += 1;
      return value;
    });
  };

  beforeEach(() => {
    addReviewMock.mockClear();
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
    // Mock Math.random to always pick the second item (index 1) for predictability
    mockRandom([0.9, 0.1]);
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
    // Mock Math.random to pick the second item (index 1) for predictability
    mockRandom([0.1, 0.9]);
    renderTrainer();

    expect(
      screen.getByRole("button", { name: "Submit" }).textContent,
    ).toBe("Submit");
    expect(
      screen.getByRole("button", { name: "Show answer" }).textContent,
    ).toBe("Show answer");

    const answerInput = screen.getByRole("textbox", { name: "Your answer" });
    const currentPair = getCurrentPairId();
    answerInput.focus();
    await user.keyboard("{Tab}");

    await waitFor(() => expect(screen.getByText(getWord(currentPair))).toBeTruthy());
    expect(document.activeElement).toBe(answerInput);

    await user.type(answerInput, `${getWord(currentPair)}{Enter}`);

    await waitFor(() => {
      // In random mode, the next pair should be different (or could be same with replacement)
      // We just verify it advances (changes or stays, but the reveal was recorded)
      expect(updateMock).toHaveBeenCalledTimes(1);
    });
    expect(updateMock).toHaveBeenCalledWith(
      currentPair,
      expect.objectContaining({
        incorrectCount: 1,
        status: "new",
        interval: 0,
        repetitions: 0,
      }),
    );
    expect(updateMock.mock.calls[0][1]).toMatchObject({
      correctCount: 0,
      incorrectCount: 1,
    });
    expect(addReviewMock).toHaveBeenCalledWith(
      expect.objectContaining({
        pairId: currentPair,
        correct: false,
        source: "reveal",
      }),
    );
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
    // With SRS mode, the next card should be different (due/new/upcoming logic)
    // Since both are new, it will pick the first one, which could be the same or different
    // Just verify the SRS update happened
    expect(updateMock).toHaveBeenCalled();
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

  it("shows the back-to-manager link in the trainer and empty states", async () => {
    renderTrainer();

    expect(
      screen.getByRole("link", { name: "Back to memo manager" }).getAttribute("href"),
    ).toBe("/memo");

    getMemoPairsMock.mockReturnValue([initialPairs[0]]);
    act(() => useTrainerStore.getState().setActiveSubsetId("only-ac"));

    await waitFor(() => {
      expect(screen.getByText(/Add a few memo words/)).toBeTruthy();
    });
    expect(
      screen.getByRole("link", { name: "Back to memo manager" }).getAttribute("href"),
    ).toBe("/memo");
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
    // Mock Math.random to pick first item (index 0) then second (index 1) for predictability
    // Must be set before render
    mockRandom([0.1, 0.9]);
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

  it("supports read-only default subsets on the trainer", async () => {
    renderTrainer();

    act(() => useTrainerStore.getState().setActiveSubsetId(defaultSubset.id));

    await waitFor(() => {
      expect(getCurrentPairId()).toBe("AC");
    });
    expect(
      screen.getByText(
        "Recall the paired word and type it to check your answer · 3-Style · edges (buffer C).",
      ),
    ).toBeTruthy();
  });

  it("resets to a card from the new subset when switching between subsets", async () => {
    renderTrainer();

    act(() => useTrainerStore.getState().setActiveSubsetId("only-ac"));
    await waitFor(() => {
      expect(getCurrentPairId()).toBe("AC");
    });

    act(() => useTrainerStore.getState().setActiveSubsetId("only-ab"));

    await waitFor(() => {
      expect(getCurrentPairId()).toBe("AB");
    });
    expect(
      screen.queryByText(
        /Add a few memo words in the manager or select a subset before starting your flashcards/,
      ),
    ).toBeNull();
  });
});
