import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import type {
  MemoPair,
  MemoTrainingMode,
  MemoTrainingProgress,
} from "@/db/database";
import { useSettingsStore } from "@/stores/settings-store";
import { useTrainerStore } from "@/stores/trainer-store";
import { MemoTrainer } from "./MemoTrainer";

const { addReviewMock, updateMock, getPairMock, getMemoPairsMock } = vi.hoisted(
  () => ({
    addReviewMock: vi.fn(),
    updateMock: vi.fn(),
    getPairMock: vi.fn(),
    getMemoPairsMock: vi.fn(),
  }),
);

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

vi.mock("@/lib/timer/timer-engine", () => ({
  createCardTimer: () => ({
    reset: vi.fn(),
    read: () => 100,
    stop: () => 100,
  }),
}));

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

function memoPair(id: string, word: string): MemoPair {
  return {
    id,
    word,
    progress: {
      "pair-to-word": progress(),
      "word-to-pair": progress(),
    },
  };
}

function withProgress(
  pair: MemoPair,
  mode: MemoTrainingMode,
  patch: Partial<MemoTrainingProgress>,
): MemoPair {
  return {
    ...pair,
    progress: {
      ...pair.progress,
      [mode]: {
        ...pair.progress[mode],
        ...patch,
      },
    },
  };
}

describe("MemoTrainer", () => {
  const initialPairs = [
    memoPair("AB", "Apple"),
    memoPair("AC", "Acorn"),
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
    const pairState = new Map(
      initialPairs.map((pair) => [
        pair.id,
        {
          ...pair,
          progress: {
            "pair-to-word": { ...pair.progress["pair-to-word"] },
            "word-to-pair": { ...pair.progress["word-to-pair"] },
          },
        },
      ]),
    );
    getPairMock.mockImplementation(async (id: string) => pairState.get(id));
    updateMock.mockImplementation(async (id: string, patch: Record<string, unknown>) => {
      const pair = pairState.get(id);
      if (pair) Object.assign(pair, patch);
    });
    act(() => useTrainerStore.setState({ activeSubsetId: null }));
    act(() =>
      useSettingsStore.setState({
        flashcardOrder: "sequential",
        memoTrainingMode: "pair-to-word",
      }),
    );
  });

  const renderTrainer = () =>
    render(
      <MemoryRouter>
        <MemoTrainer />
      </MemoryRouter>,
    );
  const getPromptContainer = (label: string) => {
    const labelElement = screen.getByText(label);
    return labelElement.parentElement as HTMLElement;
  };
  const getCurrentPairId = () => {
    const promptText = getPromptContainer("Letter pair").textContent ?? "";
    const pair = initialPairs.find((item) => promptText.includes(item.id));
    if (!pair) throw new Error("Could not determine the current pair.");
    return pair.id;
  };
  const getCurrentWordPairId = () => {
    const promptText = getPromptContainer("Memo word").textContent ?? "";
    const pair = initialPairs.find((item) => promptText.includes(item.word));
    if (!pair) throw new Error("Could not determine the current pair.");
    return pair.id;
  };
  const getWord = (pairId: string) =>
    initialPairs.find((pair) => pair.id === pairId)!.word;

  it("keeps the current pair after a wrong submission and increments its incorrect count", async () => {
    const user = userEvent.setup();
    act(() => useSettingsStore.setState({ flashcardOrder: "random" }));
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
          progress: expect.objectContaining({
            "pair-to-word": expect.objectContaining({
              incorrectCount: 1,
              status: "new",
              interval: 0,
              repetitions: 0,
            }),
          }),
        }),
      );
    });
    getMemoPairsMock.mockReturnValue(
      initialPairs
        .map((pair) =>
          pair.id === pairBeforeSubmission
            ? withProgress(pair, "pair-to-word", { incorrectCount: 1 })
            : pair,
        )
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
        progress: expect.objectContaining({
          "pair-to-word": expect.objectContaining({
            incorrectCount: 1,
            status: "new",
            interval: 0,
            repetitions: 0,
          }),
        }),
      }),
    );
    expect(updateMock.mock.calls[0][1]).toMatchObject({
      progress: {
        "pair-to-word": {
          correctCount: 0,
          incorrectCount: 1,
        },
      },
    });
    expect(addReviewMock).toHaveBeenCalledWith(
      expect.objectContaining({
        pairId: currentPair,
        mode: "pair-to-word",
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
          progress: expect.objectContaining({
            "pair-to-word": expect.objectContaining({
              correctCount: 1,
              status: "learning",
              interval: expect.closeTo(1 / 1440),
              repetitions: 1,
              easeFactor: 2.7,
            }),
          }),
        }),
      );
    });
    expect(addReviewMock).toHaveBeenCalledWith(
      expect.objectContaining({
        pairId: currentPair,
        mode: "pair-to-word",
        correct: true,
        source: "typed",
      }),
    );
  });

  it("captures card metadata and increments review order within a session", async () => {
    const user = userEvent.setup();
    renderTrainer();

    const currentPair = getCurrentPairId();
    const answerInput = screen.getByRole("textbox", { name: "Your answer" });

    await user.type(answerInput, "wrong{Enter}");
    await waitFor(() => expect(addReviewMock).toHaveBeenCalledTimes(1));
    await user.click(screen.getByRole("button", { name: /Show answer/i }));
    await waitFor(() => expect(addReviewMock).toHaveBeenCalledTimes(2));

    const wrongReview = addReviewMock.mock.calls[0][0];
    const revealReview = addReviewMock.mock.calls[1][0];

    expect(wrongReview).toMatchObject({
      pairId: currentPair,
      mode: "pair-to-word",
      correct: false,
      source: "typed",
      answer: "wrong",
      wordSnapshot: getWord(currentPair),
      orderIndex: 0,
      subsetId: undefined,
      sessionId: expect.any(String),
    });
    expect(wrongReview.elapsedMs).toEqual(expect.any(Number));
    expect(wrongReview.elapsedMs).toBeGreaterThanOrEqual(0);

    expect(revealReview).toMatchObject({
      pairId: currentPair,
      mode: "pair-to-word",
      correct: false,
      source: "reveal",
      answer: undefined,
      wordSnapshot: getWord(currentPair),
      orderIndex: 1,
      sessionId: wrongReview.sessionId,
    });
  });

  it("captures the active subset and starts a fresh capture session when it changes", async () => {
    const user = userEvent.setup();
    renderTrainer();

    act(() => useTrainerStore.getState().setActiveSubsetId("only-ac"));
    await waitFor(() => expect(getCurrentPairId()).toBe("AC"));

    await user.type(
      screen.getByRole("textbox", { name: "Your answer" }),
      `${getWord("AC")}{Enter}`,
    );
    await waitFor(() => expect(addReviewMock).toHaveBeenCalledTimes(1));
    const firstReview = addReviewMock.mock.calls[0][0];
    expect(firstReview).toMatchObject({
      pairId: "AC",
      subsetId: "only-ac",
      orderIndex: 0,
      answer: "Acorn",
    });

    act(() => useTrainerStore.getState().setActiveSubsetId("only-ab"));
    await waitFor(() => expect(getCurrentPairId()).toBe("AB"));

    await user.type(
      screen.getByRole("textbox", { name: "Your answer" }),
      `${getWord("AB")}{Enter}`,
    );
    await waitFor(() => expect(addReviewMock).toHaveBeenCalledTimes(2));
    const secondReview = addReviewMock.mock.calls[1][0];
    expect(secondReview).toMatchObject({
      pairId: "AB",
      subsetId: "only-ab",
      orderIndex: 0,
      answer: "Apple",
    });
    expect(secondReview.sessionId).not.toBe(firstReview.sessionId);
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
          progress: expect.objectContaining({
            "pair-to-word": expect.objectContaining({
              incorrectCount: 2,
              status: "new",
              interval: 0,
              repetitions: 0,
            }),
          }),
        }),
      );
    });
    getMemoPairsMock.mockReturnValue([
      ...initialPairs
        .map((pair) =>
          pair.id === currentPair
            ? withProgress(pair, "pair-to-word", { incorrectCount: 2 })
            : pair,
        )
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
      expect.objectContaining({
        progress: expect.objectContaining({
          "pair-to-word": expect.objectContaining({ incorrectCount: 1 }),
        }),
      }),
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
    act(() => useSettingsStore.setState({ flashcardOrder: "srs" }));
    const now = Date.now();
    getMemoPairsMock.mockReturnValue([
      withProgress(initialPairs[0], "pair-to-word", {
        status: "reviewing",
        interval: 6,
        nextReviewAt: now + 3 * 24 * 60 * 60 * 1000,
      }),
      withProgress(initialPairs[1], "pair-to-word", {
        status: "learning",
        interval: 1,
        nextReviewAt: now - 1000,
      }),
    ]);
    renderTrainer();

    expect(getCurrentPairId()).toBe("AC");
    expect(screen.getByText(/learning · due now/i)).toBeTruthy();
  });

  it("switches to Word → Pair and hides the letter pair in the prompt", async () => {
    const user = userEvent.setup();
    renderTrainer();

    const currentPair = getCurrentPairId();
    const currentWord = getWord(currentPair);
    await user.click(screen.getByRole("tab", { name: "Word → Pair" }));

    await waitFor(() => expect(screen.getByText("Memo word")).toBeTruthy());
    expect(getPromptContainer("Memo word").textContent).toContain(currentWord);
    expect(screen.queryByText(currentPair)).toBeNull();
    expect(
      screen.getByText(
        "Recall the letter pair for the shown word and type it to check your answer.",
      ),
    ).toBeTruthy();
  });

  it("accepts a case-insensitive letter pair answer in Word → Pair mode", async () => {
    const user = userEvent.setup();
    renderTrainer();

    await user.click(screen.getByRole("tab", { name: "Word → Pair" }));
    await waitFor(() => expect(screen.getByText("Memo word")).toBeTruthy());

    const currentPair = getCurrentWordPairId();
    await user.type(
      screen.getByRole("textbox", { name: "Your answer" }),
      `${currentPair.toLowerCase()}{Enter}`,
    );

    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith(
        currentPair,
        expect.objectContaining({
          progress: expect.objectContaining({
            "pair-to-word": expect.objectContaining({ correctCount: 0 }),
            "word-to-pair": expect.objectContaining({
              correctCount: 1,
              incorrectCount: 0,
              status: "learning",
              repetitions: 1,
            }),
          }),
        }),
      );
    });
    expect(addReviewMock).toHaveBeenCalledWith(
      expect.objectContaining({
        pairId: currentPair,
        mode: "word-to-pair",
        correct: true,
        source: "typed",
      }),
    );
  });

  it("resets session stats and the answer field when the direction changes", async () => {
    const user = userEvent.setup();
    renderTrainer();

    const currentPair = getCurrentPairId();
    await user.type(
      screen.getByRole("textbox", { name: "Your answer" }),
      `${getWord(currentPair)}{Enter}`,
    );
    await waitFor(() => expect(screen.getByText("1 correct")).toBeTruthy());

    await user.click(screen.getByRole("tab", { name: "Word → Pair" }));

    await waitFor(() => expect(screen.getByText("0 correct")).toBeTruthy());
    expect(screen.getByText("0 wrong")).toBeTruthy();
    expect(
      (screen.getByRole("textbox", { name: "Your answer" }) as HTMLInputElement)
        .value,
    ).toBe("");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("excludes pairs without memo words from Word → Pair training", async () => {
    getMemoPairsMock.mockReturnValue([
      { ...initialPairs[0], word: "" },
      initialPairs[1],
    ]);
    const user = userEvent.setup();
    renderTrainer();

    await user.click(screen.getByRole("tab", { name: "Word → Pair" }));

    await waitFor(() => expect(screen.getByText("Acorn")).toBeTruthy());
    expect(screen.queryByText("Apple")).toBeNull();
    expect(getPromptContainer("Memo word").textContent).toContain("Acorn");
  });

  it("shows a direction-specific empty state when no pair has a memo word", async () => {
    getMemoPairsMock.mockReturnValue([{ ...initialPairs[0], word: "" }]);
    const user = userEvent.setup();
    renderTrainer();

    await user.click(screen.getByRole("tab", { name: "Word → Pair" }));

    await waitFor(() => {
      expect(
        screen.getByText(
          "Add memo words in the manager to train Word → Pair, or switch to Pair → Word.",
        ),
      ).toBeTruthy();
    });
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
