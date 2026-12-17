import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import type {
  MemoPair,
  MemoTrainingMode,
  MemoTrainingProgress,
} from "@/db/database";
import { useSettingsStore } from "@/stores/settings-store";
import { MemoManager } from "./MemoManager";

const {
  addPairMock,
  getPairMock,
  updatePairMock,
  addSubsetMock,
  updateSubsetMock,
  setActiveSubsetMock,
  deleteMemoReviewsMock,
  toastSuccessMock,
  toastErrorMock,
} =
  vi.hoisted(() => ({
    addPairMock: vi.fn(),
    getPairMock: vi.fn(),
    updatePairMock: vi.fn(),
    addSubsetMock: vi.fn(),
    updateSubsetMock: vi.fn(),
    setActiveSubsetMock: vi.fn(),
    deleteMemoReviewsMock: vi.fn(),
    toastSuccessMock: vi.fn(),
    toastErrorMock: vi.fn(),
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

const abProgress: Record<MemoTrainingMode, MemoTrainingProgress> = {
  "pair-to-word": progress({
    status: "reviewing",
    lastReviewed: 100,
    nextReviewAt: 200,
    interval: 6,
    easeFactor: 2.6,
    repetitions: 3,
    correctCount: 4,
    incorrectCount: 1,
  }),
  "word-to-pair": progress({
    status: "learning",
    lastReviewed: 50,
    nextReviewAt: 60,
    interval: 2,
    repetitions: 2,
    correctCount: 3,
    incorrectCount: 2,
  }),
};

const pairs: MemoPair[] = [
  {
    id: "AB",
    word: "Apple",
    progress: abProgress,
  },
  {
    id: "AC",
    word: "Acorn",
    progress: {
      "pair-to-word": progress(),
      "word-to-pair": progress(),
    },
  },
];
const subset = {
  id: "memo-favorites",
  name: "Favorites",
  type: "memo" as const,
  items: ["AB"],
  createdAt: 1,
};
const otherSubset = {
  id: "memo-other",
  name: "Other",
  type: "memo" as const,
  items: ["AC"],
  createdAt: 2,
};
const defaultSubsets = [
  {
    id: "default:memo:all",
    name: "3-Style · all possible",
    type: "memo" as const,
    items: ["AB", "AC"],
    createdAt: 0,
    builtIn: true,
  },
  {
    id: "default:memo:corners",
    name: "3-Style · corners (buffer C)",
    type: "memo" as const,
    items: ["AC"],
    createdAt: 0,
    builtIn: true,
  },
];
const trainerState = { activeSubsetId: "memo-favorites" as string | null };

vi.mock("@/db/hooks", () => ({
  useMemoPairs: () => pairs,
  useResolvedMemoSubsets: () => ({
    subsets: [
      ...defaultSubsets,
      { ...subset, builtIn: false },
      { ...otherSubset, builtIn: false },
    ],
    defaultSubsets,
    customSubsets: [
      { ...subset, builtIn: false },
      { ...otherSubset, builtIn: false },
    ],
    loaded: true,
  }),
}));

vi.mock("@/db/database", () => ({
  db: {
    memoPairs: {
      add: addPairMock,
      get: getPairMock,
      update: updatePairMock,
    },
    subsets: {
      add: addSubsetMock,
      update: updateSubsetMock,
      delete: vi.fn(),
      where: () => ({ equals: () => ({ toArray: async () => [subset, otherSubset] }) }),
    },
    memoReviews: {
      where: () => ({
        equals: () => ({ delete: deleteMemoReviewsMock }),
      }),
    },
    transaction: async (_mode: string, ...args: unknown[]) => {
      const callback = args.at(-1) as () => Promise<void>;
      return callback();
    },
  },
}));

vi.mock("@/stores/trainer-store", () => ({
  useTrainerStore: (selector: (state: { activeSubsetId: string | null; setActiveSubsetId: typeof setActiveSubsetMock }) => unknown) =>
    selector({
      activeSubsetId: trainerState.activeSubsetId,
      setActiveSubsetId: setActiveSubsetMock,
    }),
}));

vi.mock("@/components/CsvImportDialog", () => ({
  CsvImportDialog: () => null,
}));

vi.mock("sonner", () => ({
  toast: { success: toastSuccessMock, error: toastErrorMock },
}));

describe("MemoManager", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    trainerState.activeSubsetId = "memo-favorites";
    getPairMock.mockImplementation(async (id: string) => pairs.find((pair) => pair.id === id));
    useSettingsStore.setState({ memoTrainingMode: "pair-to-word" });
  });

  const renderManager = () =>
    render(
      <MemoryRouter>
        <MemoManager />
      </MemoryRouter>,
    );
  it("shows only active subset rows and edits membership from the full-list popup", async () => {
    const user = userEvent.setup();
    renderManager();

    expect(screen.getByText("AB")).toBeTruthy();
    expect(screen.queryByText("AC")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Edit current subset" }));
    expect(screen.getByRole("checkbox", { name: "Include AB" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Include AC" })).toBeTruthy();
    await user.click(screen.getByRole("checkbox", { name: "Include AC" }));
    await user.clear(screen.getByRole("textbox", { name: "Subset name" }));
    await user.type(screen.getByRole("textbox", { name: "Subset name" }), "Renamed favorites");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(updateSubsetMock).toHaveBeenCalledWith("memo-favorites", {
      name: "Renamed favorites",
      items: ["AB", "AC"],
    });
  });

  it("uses read-only default subsets without offering edit or delete actions", () => {
    trainerState.activeSubsetId = "default:memo:corners";
    renderManager();

    expect(screen.getAllByText("3-Style · corners (buffer C)").length).toBeGreaterThan(0);
    expect(screen.getByText("Default")).toBeTruthy();
    expect(screen.getByText("AC")).toBeTruthy();
    expect(screen.queryByText("AB")).toBeNull();

    const editButton = screen.getByRole("button", {
      name: "Edit current subset",
    }) as HTMLButtonElement;
    expect(editButton.disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Delete subset" })).toBeNull();
  });

  it("marks the all pairs set as default", () => {
    trainerState.activeSubsetId = null;
    renderManager();

    expect(screen.getByText("All pairs")).toBeTruthy();
    expect(screen.getByText("Default")).toBeTruthy();
  });

  it("matches any comma-separated first letter using filter builder", async () => {
    trainerState.activeSubsetId = null;
    const user = userEvent.setup();
    renderManager();

    await user.click(screen.getByRole("button", { name: "Add filter" }));
    await user.type(screen.getByPlaceholderText("Search filters..."), "first");
    await user.click(screen.getByRole("button", { name: /^First letter$/ }));
    await user.type(screen.getByPlaceholderText("A, X, D"), "A, B");

    expect(screen.getByText(/2 results in all pairs/)).toBeTruthy();
    expect(screen.getByText("AB")).toBeTruthy();
    expect(screen.getByText("AC")).toBeTruthy();
  });

  it("links memo pairs to CoLPI alternatives in a new tab", () => {
    renderManager();

    const link = screen.getByRole("link", {
      name: "Find alternative memo words for AB on CoLPI (opens in a new tab)",
    });
    expect(link.getAttribute("href")).toBe(
      "https://bestsiteever.net/colpi/?lp=AB",
    );
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("selects and clears only shown pairs from the popup header checkbox", async () => {
    const user = userEvent.setup();
    renderManager();

    await user.click(screen.getByRole("button", { name: "Edit current subset" }));

    // Open filter builder and add "Pair" filter
    await user.click(screen.getByRole("button", { name: "Add filter" }));
    const searchInput = screen.getByPlaceholderText("Search filters...");
    await user.type(searchInput, "pair");
    await user.click(screen.getByRole("button", { name: /^Pair$/ }));

    // Set the filter value
    const filterInput = screen.getByPlaceholderText("e.g. AB");
    await user.type(filterInput, "AC");

    const selectAllShown = screen.getByRole("checkbox", { name: "Select all shown pairs" });
    await user.click(selectAllShown);
    expect((screen.getByRole("checkbox", { name: "Include AC" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText("2 selected · 1 shown")).toBeTruthy();

    await user.click(selectAllShown);
    expect((screen.getByRole("checkbox", { name: "Include AC" }) as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText("1 selected · 1 shown")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(updateSubsetMock).toHaveBeenCalledWith("memo-favorites", {
      name: "Favorites",
      items: ["AB"],
    });
  });

  it("notifies when creating a subset with an existing name", async () => {
    const user = userEvent.setup();
    renderManager();

    await user.click(screen.getByRole("button", { name: "Create new subset" }));
    await user.type(screen.getByRole("textbox", { name: "Subset name" }), "favorites");
    await user.click(screen.getByRole("checkbox", { name: "Include AB" }));
    await user.click(screen.getByRole("button", { name: "Create subset" }));

    expect(addSubsetMock).not.toHaveBeenCalled();
    expect(toastErrorMock).toHaveBeenCalledWith('A subset named “Favorites” already exists.');
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("notifies when renaming a subset to another existing name", async () => {
    const user = userEvent.setup();
    renderManager();

    await user.click(screen.getByRole("button", { name: "Edit current subset" }));
    await user.clear(screen.getByRole("textbox", { name: "Subset name" }));
    await user.type(screen.getByRole("textbox", { name: "Subset name" }), "other");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(updateSubsetMock).not.toHaveBeenCalled();
    expect(toastErrorMock).toHaveBeenCalledWith('A subset named “Other” already exists.');
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("allows a user to create a custom double-letter pair", async () => {
    const user = userEvent.setup();
    renderManager();

    await user.click(screen.getByRole("button", { name: "Add letter pair" }));
    await user.type(screen.getByRole("textbox", { name: "New letter pair" }), "AA");
    await user.type(screen.getByRole("textbox", { name: "New pair memo word" }), "Albatross");
    await user.click(screen.getByRole("button", { name: "Add pair" }));

    expect(addPairMock).toHaveBeenCalledWith({
      id: "AA",
      word: "Albatross",
      notes: "",
      progress: {
        "pair-to-word": progress(),
        "word-to-pair": progress(),
      },
    });
    expect(toastSuccessMock).toHaveBeenCalledWith("Added letter pair AA");
  });

  it("shows progress for the selected direction", async () => {
    const user = userEvent.setup();
    renderManager();

    expect(screen.getByText("4 ✓ / 1 ✕")).toBeTruthy();
    expect(screen.getByText("reviewing")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Word → Pair" }));

    await waitFor(() => expect(screen.getByText("3 ✓ / 2 ✕")).toBeTruthy());
    expect(screen.getByText("learning")).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "Reset pair AB Word → Pair learning status and stats",
      }),
    ).toBeTruthy();
  });

  it("resets review scheduling for both directions when a memo word is changed", () => {
    renderManager();

    const wordInput = screen.getByDisplayValue("Apple");
    fireEvent.change(wordInput, { target: { value: "Apricot" } });

    expect(updatePairMock).toHaveBeenLastCalledWith("AB", {
      word: "Apricot",
      progress: {
        "pair-to-word": {
          status: "new",
          interval: 0,
          easeFactor: 2.5,
          repetitions: 0,
          correctCount: 4,
          incorrectCount: 1,
        },
        "word-to-pair": {
          status: "new",
          interval: 0,
          easeFactor: 2.5,
          repetitions: 0,
          correctCount: 3,
          incorrectCount: 2,
        },
      },
      resetAt: {
        "pair-to-word": expect.any(Number),
        "word-to-pair": expect.any(Number),
      },
    });
    expect(deleteMemoReviewsMock).not.toHaveBeenCalled();
  });

  it("resets the selected direction's learning status and stats after confirmation", async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderManager();

    await user.click(
      screen.getByRole("button", {
        name: "Reset pair AB Pair → Word learning status and stats",
      }),
    );

    expect(confirmSpy).toHaveBeenCalledWith(
      "Reset Pair → Word learning status and stats for letter pair AB? This cannot be undone.",
    );
    expect(updatePairMock).toHaveBeenCalledWith("AB", {
      progress: {
        "pair-to-word": {
          status: "new",
          interval: 0,
          easeFactor: 2.5,
          repetitions: 0,
          correctCount: 0,
          incorrectCount: 0,
        },
        "word-to-pair": abProgress["word-to-pair"],
      },
      resetAt: {
        "pair-to-word": expect.any(Number),
      },
    });
    expect(deleteMemoReviewsMock).not.toHaveBeenCalled();
    expect(toastSuccessMock).toHaveBeenCalledWith(
      "Reset Pair → Word learning status and stats for letter pair AB",
    );
    confirmSpy.mockRestore();
  });

  it("does not reset a pair when confirmation is cancelled", async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderManager();

    await user.click(
      screen.getByRole("button", {
        name: "Reset pair AB Pair → Word learning status and stats",
      }),
    );

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(updatePairMock).not.toHaveBeenCalled();
    expect(toastSuccessMock).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it("resets the Word → Pair direction without touching Pair → Word progress", async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderManager();

    await user.click(screen.getByRole("tab", { name: "Word → Pair" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", {
          name: "Reset pair AB Word → Pair learning status and stats",
        }),
      ).toBeTruthy(),
    );

    await user.click(
      screen.getByRole("button", {
        name: "Reset pair AB Word → Pair learning status and stats",
      }),
    );

    expect(confirmSpy).toHaveBeenCalledWith(
      "Reset Word → Pair learning status and stats for letter pair AB? This cannot be undone.",
    );
    expect(updatePairMock).toHaveBeenCalledWith("AB", {
      progress: {
        "pair-to-word": abProgress["pair-to-word"],
        "word-to-pair": {
          status: "new",
          interval: 0,
          easeFactor: 2.5,
          repetitions: 0,
          correctCount: 0,
          incorrectCount: 0,
        },
      },
      resetAt: {
        "word-to-pair": expect.any(Number),
      },
    });
    expect(deleteMemoReviewsMock).not.toHaveBeenCalled();
    expect(toastSuccessMock).toHaveBeenCalledWith(
      "Reset Word → Pair learning status and stats for letter pair AB",
    );
    confirmSpy.mockRestore();
  });

  it("notifies when creating a letter pair that already exists", async () => {
    const user = userEvent.setup();
    renderManager();

    await user.click(screen.getByRole("button", { name: "Add letter pair" }));
    await user.type(screen.getByRole("textbox", { name: "New letter pair" }), "AB");
    await user.click(screen.getByRole("button", { name: "Add pair" }));

    expect(addPairMock).not.toHaveBeenCalled();
    expect(toastErrorMock).toHaveBeenCalledWith("Letter pair AB already exists.");
  });
});
