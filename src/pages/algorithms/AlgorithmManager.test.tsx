import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AlgorithmManager } from "./AlgorithmManager";

const {
  algorithms,
  subsetPut,
  subsetDelete,
  setActiveSubsetId,
  activeSubsetState,
  algorithmSolves,
  algorithmGet,
  algorithmUpdate,
  algorithmTransaction,
  deleteAlgorithmSolveMock,
  deleteAllAlgorithmSolvesMock,
  verifyStoredAlgorithmMock,
  toastSuccess,
  toastError,
} = vi.hoisted(() => {
  const algorithms = Array.from({ length: 60 }, (_, index) => ({
    id: `3style:edge:A:${String.fromCharCode(65 + Math.floor(index / 24))}${String.fromCharCode(65 + (index % 24))}:${index}`,
    method: index === 2 ? ("op" as const) : ("3style" as const),
    pieceType: "edge",
    buffer: "A",
    target: `${String.fromCharCode(65 + Math.floor(index / 24))}${String.fromCharCode(65 + (index % 24))}`,
    algorithm: "R U R' U'",
    status: "new",
    ...(index === 0 ? { bestTimeMs: 1234, lastTimeMs: 2345 } : {}),
    ...(index === 0
      ? {
          verificationStatus: "valid" as const,
          verificationMessage: "Valid 3-cycle in 6 moves.",
          verifiedAlgorithm: "R U R' U'",
        }
      : {}),
    ...(index === 1
      ? {
          verificationStatus: "invalid" as const,
          verificationMessage: "Sequence solves BA instead of AB.",
          verifiedAlgorithm: "R U R' U'",
        }
      : {}),
  }));

  return {
    algorithms,
    subsetPut: vi.fn(),
    subsetDelete: vi.fn(),
    setActiveSubsetId: vi.fn(),
    activeSubsetState: { current: null as string | null },
    algorithmSolves: [
      {
        id: 7,
        sessionId: "session-1",
        trainerType: "algorithm",
        algorithmId: "3style:edge:A:AA:0",
        timestamp: Date.UTC(2026, 0, 2),
        totalTimeMs: 1234,
        penalty: "none",
      },
    ],
    algorithmGet: vi.fn(async (id: string) =>
      algorithms.find((algorithm) => algorithm.id === id),
    ),
    algorithmUpdate: vi.fn<
      (id: string, patch: Record<string, unknown>) => Promise<number>
    >(async () => 1),
    algorithmTransaction: vi.fn<
      (
        mode: string,
        table: unknown,
        callback: () => Promise<void>,
      ) => Promise<void>
    >((...args) => args[2]()),
    verifyStoredAlgorithmMock: vi.fn(),
    deleteAlgorithmSolveMock: vi.fn(),
    deleteAllAlgorithmSolvesMock: vi.fn(),
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
  };
});

const defaultSubsets = [
  {
    id: "default:algorithm:all",
    name: "3-Style · all possible",
    type: "algorithm" as const,
    items: [algorithms[0].id, algorithms[1].id],
    createdAt: 0,
    builtIn: true,
  },
];

vi.mock("@/db/hooks", () => ({
  useAlgorithms: () => algorithms,
  useResolvedAlgorithmSubsets: () => ({
    subsets: defaultSubsets,
    defaultSubsets,
    customSubsets: [],
    loaded: true,
  }),
  useAlgorithmSolves: () => algorithmSolves,
}));

vi.mock("@/db/database", () => ({
  db: {
    algorithms: { get: algorithmGet, update: algorithmUpdate },
    transaction: algorithmTransaction,
    subsets: { put: subsetPut, delete: subsetDelete },
  },
}));

vi.mock("@/lib/algorithms/algorithm-verification", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/lib/algorithms/algorithm-verification")
    >();
  return {
    ...actual,
    verifyStoredAlgorithm: verifyStoredAlgorithmMock,
  };
});

vi.mock("@/lib/algorithms/algorithm-training", () => ({
  deleteAlgorithmSolve: deleteAlgorithmSolveMock,
  deleteAllAlgorithmSolves: deleteAllAlgorithmSolvesMock,
}));

vi.mock("sonner", () => ({
  toast: { success: toastSuccess, error: toastError },
}));

vi.mock("@/stores/trainer-store", () => ({
  useTrainerStore: (
    selector: (state: {
      activeAlgorithmSubsetId: string | null;
      setActiveAlgorithmSubsetId: typeof setActiveSubsetId;
    }) => unknown,
  ) =>
    selector({
      activeAlgorithmSubsetId: activeSubsetState.current,
      setActiveAlgorithmSubsetId: setActiveSubsetId,
    }),
}));

function renderManager() {
  render(
    <MemoryRouter>
      <AlgorithmManager />
    </MemoryRouter>,
  );
}

async function addFirstLetterFilter() {
  fireEvent.click(screen.getByRole("button", { name: "Add filter" }));
  fireEvent.change(screen.getByPlaceholderText("Search filters..."), {
    target: { value: "first" },
  });
  fireEvent.click(screen.getByRole("button", { name: /^First letter$/ }));
  fireEvent.change(screen.getByPlaceholderText("A, X, D"), {
    target: { value: "A" },
  });
}

describe("AlgorithmManager", () => {
  beforeEach(() => {
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.setPointerCapture = () => {};
    Element.prototype.releasePointerCapture = () => {};
    Element.prototype.scrollIntoView = () => {};
    activeSubsetState.current = null;
    subsetPut.mockClear();
    algorithmGet.mockClear();
    algorithmUpdate.mockClear();
    algorithmTransaction.mockClear();
    verifyStoredAlgorithmMock.mockReset();
    deleteAlgorithmSolveMock.mockReset();
    deleteAllAlgorithmSolvesMock.mockReset();
    toastSuccess.mockClear();
    toastError.mockClear();
  });

  it("shows the trainer link and renders all results in one scrollable table without pagination", () => {
    renderManager();

    expect(screen.getByRole("link", { name: "Train algorithms" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Validate algorithms" }).getAttribute("href"),
    ).toBe("/algorithms/validator");
    expect(screen.getAllByRole("row")).toHaveLength(61);
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    expect(screen.queryByText(/Page \d+ of \d+/)).toBeNull();
  });

  it("uses read-only default subsets without offering edit or delete actions", () => {
    activeSubsetState.current = "default:algorithm:all";
    renderManager();

    expect(screen.getAllByText("3-Style · all possible").length).toBeGreaterThan(0);
    expect(screen.getByText("Default")).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expect(screen.getByText("2 algorithms")).toBeTruthy();

    const editButton = screen.getByRole("button", {
      name: "Edit current subset",
    }) as HTMLButtonElement;
    expect(editButton.disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Delete subset" })).toBeNull();
  });

  it("marks the all algorithms set as default", () => {
    renderManager();

    expect(screen.getByText("All algorithms")).toBeTruthy();
    expect(screen.getByText("Default")).toBeTruthy();
  });

  it("links 3-Style targets to BLDDB alternatives in a new tab", () => {
    renderManager();

    const link = screen.getByRole("link", {
      name: "Find alternative algorithms for BC on BLDDB (opens in a new tab)",
    });
    expect(link.getAttribute("href")).toBe(
      "https://v2.blddb.net/edge?position=UB-UR-UF&mode=manmade",
    );
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("does not link OP targets to BLDDB", () => {
    renderManager();

    expect(
      screen.queryByRole("link", {
        name: /Find alternative algorithms for AC on BLDDB/,
      }),
    ).toBeNull();
    expect(screen.getByText("AC")).toBeTruthy();
  });

  it("shows verification states and hides verify actions for unsupported methods", () => {
    renderManager();

    const rows = screen.getAllByRole("row");
    expect(within(rows[1]).getByText("Valid")).toBeTruthy();
    expect(within(rows[2]).getByText("Invalid")).toBeTruthy();
    expect(within(rows[3]).getByText("Unsupported")).toBeTruthy();
    expect(within(rows[4]).getByText("Unverified")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Verify algorithm AA" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Verify algorithm AC" })).toBeNull();
  });

  it("filters algorithms by target first letter using filter builder", async () => {
    renderManager();

    await screen.findByRole("button", { name: "Add filter" });
    await addFirstLetterFilter();

    const rows = screen.getAllByRole("row");
    expect(rows).toHaveLength(25);
    expect(within(rows[1]).getByText("AA")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Verify all (23)" })).toBeTruthy();
  });

  it("matches any comma-separated target first letter using filter builder", async () => {
    const user = userEvent.setup();
    renderManager();

    await screen.findByRole("button", { name: "Add filter" });
    await user.click(screen.getByRole("button", { name: "Add filter" }));
    await user.type(screen.getByPlaceholderText("Search filters..."), "first");
    await user.click(screen.getByRole("button", { name: /^First letter$/ }));
    await user.type(screen.getByPlaceholderText("A, X, D"), "A, B");

    expect(screen.getAllByRole("row")).toHaveLength(49);
    expect(screen.getByText("48 algorithms")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Verify all (47)" })).toBeTruthy();
  });

  it("filters algorithms by verification state", async () => {
    const user = userEvent.setup();
    renderManager();

    await screen.findByRole("button", { name: "Add filter" });
    await user.click(screen.getByRole("button", { name: "Add filter" }));
    await user.type(screen.getByPlaceholderText("Search filters..."), "verification");
    await user.click(screen.getByRole("button", { name: "Verification" }));
    await user.click(screen.getByRole("combobox", { name: "Verification" }));
    await user.click(screen.getByRole("option", { name: "Valid" }));

    expect(screen.getByText("1 algorithms")).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(2);
  });

  it("marks an algorithm unverified when its notation changes", async () => {
    renderManager();

    const input = screen.getByRole("textbox", { name: "Algorithm for AA" });
    fireEvent.change(input, {
      target: { value: "R U" },
    });

    expect((input as HTMLInputElement).value).toBe("R U");
    await waitFor(() => expect(algorithmUpdate).toHaveBeenCalled());
    expect(algorithmUpdate).toHaveBeenCalledWith(
      "3style:edge:A:AA:0",
      expect.objectContaining({
        algorithm: "R U",
        verificationStatus: "unverified",
      }),
    );
  });

  it("does not mark an algorithm unverified when only notes change", async () => {
    renderManager();

    const input = screen.getByRole("textbox", { name: "Notes for AA" });
    fireEvent.change(input, {
      target: { value: "Remember the setup" },
    });

    expect((input as HTMLInputElement).value).toBe("Remember the setup");
    await waitFor(() => expect(algorithmUpdate).toHaveBeenCalled());
    expect(algorithmUpdate.mock.calls[0]?.[1]).not.toHaveProperty(
      "verificationStatus",
    );
  });

  it("verifies one algorithm and reports success or the invalid reason", async () => {
    verifyStoredAlgorithmMock
      .mockResolvedValueOnce({
        result: { valid: true, issues: [], moveCount: 8 },
        patch: {
          verificationStatus: "valid",
          verificationMessage: "Valid 3-cycle in 8 moves.",
          verifiedAlgorithm: "R U R' U'",
        },
      })
      .mockResolvedValueOnce({
        result: {
          valid: false,
          issues: [{ type: "reversed-target", message: "Solves BA instead of AB." }],
          moveCount: 8,
        },
        patch: {
          verificationStatus: "invalid",
          verificationMessage: "Solves BA instead of AB.",
          verifiedAlgorithm: "R U R' U'",
        },
      });

    renderManager();

    fireEvent.click(screen.getByRole("button", { name: "Verify algorithm AA" }));
    await waitFor(() =>
      expect(algorithmUpdate).toHaveBeenCalledWith(
        "3style:edge:A:AA:0",
        expect.objectContaining({ verificationStatus: "valid" }),
      ),
    );
    expect(toastSuccess).toHaveBeenCalledWith(
      "Algorithm AA is valid.",
      expect.objectContaining({ description: "Valid 3-cycle in 8 moves." }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Verify algorithm AB" }));
    await waitFor(() =>
      expect(algorithmUpdate).toHaveBeenCalledWith(
        "3style:edge:A:AB:1",
        expect.objectContaining({ verificationStatus: "invalid" }),
      ),
    );
    expect(toastError).toHaveBeenCalledWith(
      "Algorithm AB is invalid.",
      expect.objectContaining({ description: "Solves BA instead of AB." }),
    );
  });

  it("verifies every visible 3-Style algorithm and skips unsupported rows", async () => {
    verifyStoredAlgorithmMock.mockResolvedValue({
      result: { valid: true, issues: [], moveCount: 8 },
      patch: {
        verificationStatus: "valid",
        verificationMessage: "Valid 3-cycle in 8 moves.",
        verifiedAlgorithm: "R U R' U'",
      },
    });

    renderManager();

    fireEvent.click(screen.getByRole("button", { name: "Verify all (59)" }));

    await waitFor(() => expect(algorithmUpdate).toHaveBeenCalledTimes(58));
    expect(algorithmGet).not.toHaveBeenCalled();
    expect(algorithmTransaction).toHaveBeenCalledTimes(1);
    expect(verifyStoredAlgorithmMock).toHaveBeenCalledTimes(59);
    expect(toastSuccess).toHaveBeenCalledWith("Verified 59 algorithms.");
  });

  it("limits verify all to filtered rows", async () => {
    verifyStoredAlgorithmMock.mockResolvedValue({
      result: { valid: true, issues: [], moveCount: 8 },
      patch: {
        verificationStatus: "valid",
        verificationMessage: "Valid 3-cycle in 8 moves.",
        verifiedAlgorithm: "R U R' U'",
      },
    });

    renderManager();

    await screen.findByRole("button", { name: "Add filter" });
    await addFirstLetterFilter();
    fireEvent.click(screen.getByRole("button", { name: "Verify all (23)" }));

    await waitFor(() => expect(algorithmUpdate).toHaveBeenCalledTimes(22));
    expect(algorithmTransaction).toHaveBeenCalledTimes(1);
    expect(verifyStoredAlgorithmMock).toHaveBeenCalledTimes(23);
    expect(toastSuccess).toHaveBeenCalledWith("Verified 23 algorithms.");
  });

  it("shows best and last times and opens the attempt history dialog", () => {
    renderManager();

    const historyButton = screen.getByRole("button", { name: "Show attempt history for AA" });
    expect(historyButton.textContent).toMatch(/1\.23s \/ 2\.35s/);

    fireEvent.click(historyButton);

    expect(screen.getByText("History · AA")).toBeTruthy();
    expect(screen.getByText("3-Style · edge · buffer A")).toBeTruthy();
    expect(screen.getByText("1 attempt recorded for this algorithm.")).toBeTruthy();
  });

  it("confirms before deleting an attempt from the history dialog", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderManager();

    fireEvent.click(
      screen.getByRole("button", { name: "Show attempt history for AA" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete attempt" }));

    expect(confirmSpy).toHaveBeenCalledWith(
      "Delete this attempt? This cannot be undone.",
    );
    expect(deleteAlgorithmSolveMock).not.toHaveBeenCalled();

    confirmSpy.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Delete attempt" }));

    await waitFor(() =>
      expect(deleteAlgorithmSolveMock).toHaveBeenCalledWith(7),
    );
    expect(toastSuccess).toHaveBeenCalledWith("Attempt deleted");
    confirmSpy.mockRestore();
  });

  it("confirms before deleting all attempts and resetting the algorithm's learning status", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderManager();

    fireEvent.click(
      screen.getByRole("button", { name: "Show attempt history for AA" }),
    );
    const deleteAllButton = screen.getByRole("button", { name: "Delete all" });
    fireEvent.click(deleteAllButton);

    expect(confirmSpy).toHaveBeenCalledWith(
      "Delete all 1 attempts for AA? This will reset its learning status and cannot be undone.",
    );
    expect(deleteAllAlgorithmSolvesMock).not.toHaveBeenCalled();

    confirmSpy.mockReturnValue(true);
    fireEvent.click(deleteAllButton);

    await waitFor(() =>
      expect(deleteAllAlgorithmSolvesMock).toHaveBeenCalledWith(algorithms[0].id),
    );
    expect(toastSuccess).toHaveBeenCalledWith(
      "All attempts deleted and learning status reset",
    );
    confirmSpy.mockRestore();
  });
});
