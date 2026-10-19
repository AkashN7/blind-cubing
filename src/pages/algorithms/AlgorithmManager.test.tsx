import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AlgorithmManager } from "./AlgorithmManager";

const { algorithms, subsetPut, subsetDelete, setActiveSubsetId, algorithmSolves } = vi.hoisted(() => ({
  algorithms: Array.from({ length: 60 }, (_, index) => ({
    id: `3style:edge:A:${String.fromCharCode(65 + Math.floor(index / 24))}${String.fromCharCode(65 + (index % 24))}:${index}`,
    method: "3style",
    pieceType: "edge",
    buffer: "A",
    target: `${String.fromCharCode(65 + Math.floor(index / 24))}${String.fromCharCode(65 + (index % 24))}`,
    algorithm: "R U R' U'",
    status: "new",
    ...(index === 0 ? { bestTimeMs: 1234, lastTimeMs: 2345 } : {}),
  })),
  subsetPut: vi.fn(),
  subsetDelete: vi.fn(),
  setActiveSubsetId: vi.fn(),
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
}));

vi.mock("@/db/hooks", () => ({
  useAlgorithms: () => algorithms,
  useSubsets: () => [],
  useAlgorithmSolves: () => algorithmSolves,
}));

vi.mock("@/db/database", () => ({
  db: { subsets: { put: subsetPut, delete: subsetDelete } },
}));

vi.mock("@/stores/trainer-store", () => ({
  useTrainerStore: (selector: (state: { activeAlgorithmSubsetId: null; setActiveAlgorithmSubsetId: typeof setActiveSubsetId }) => unknown) =>
    selector({ activeAlgorithmSubsetId: null, setActiveAlgorithmSubsetId: setActiveSubsetId }),
}));

describe("AlgorithmManager", () => {
  beforeEach(() => {
    subsetPut.mockClear();
  });

  it("shows the trainer link and renders all results in one scrollable table without pagination", () => {
    render(
      <MemoryRouter>
        <AlgorithmManager />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "Train algorithms" })).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(61);
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    expect(screen.queryByText(/Page \d+ of \d+/)).toBeNull();
  });

  it("filters algorithms by target first letter using filter builder", async () => {
    render(
      <MemoryRouter>
        <AlgorithmManager />
      </MemoryRouter>,
    );

    // Open the filter builder dialog
    await screen.findByRole("button", { name: "Add filter" });
    fireEvent.click(screen.getByRole("button", { name: "Add filter" }));

    // Search for the target first letter filter
    const searchInput = screen.getByPlaceholderText("Search filters...");
    fireEvent.change(searchInput, { target: { value: "first" } });

    // Click the "First letter" filter (algorithm uses targetFirstLetter with label "First letter")
    const filterButton = screen.getByRole("button", { name: /^First letter$/ });
    fireEvent.click(filterButton);

    // Find the filter chip and set its value
    const filterInput = screen.getByPlaceholderText("A–X");
    fireEvent.change(filterInput, { target: { value: "A" } });

    const rows = screen.getAllByRole("row");
    expect(rows).toHaveLength(25);
    expect(within(rows[1]).getByText("AA")).toBeTruthy();
  });

  it("shows best and last times and opens the attempt history dialog", () => {
    render(
      <MemoryRouter>
        <AlgorithmManager />
      </MemoryRouter>,
    );

    const historyButton = screen.getByRole("button", { name: "Show attempt history for AA" });
    expect(historyButton.textContent).toMatch(/1\.23s \/ 2\.35s/);

    fireEvent.click(historyButton);

    expect(screen.getByText("History · AA")).toBeTruthy();
    expect(screen.getByText("3-Style · edge · buffer A")).toBeTruthy();
    expect(screen.getByText("1 attempt recorded for this algorithm.")).toBeTruthy();
  });

  it("runs the deep 3-style verification for the default example", async () => {
    render(
      <MemoryRouter>
        <AlgorithmManager />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Sequence looks valid")).toBeTruthy();
    expect(screen.getByText(/Clean 3-cycle/)).toBeTruthy();
  });

  it("reports issues for malformed validator input", async () => {
    render(
      <MemoryRouter>
        <AlgorithmManager />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText("Sequence"), {
      target: { value: "X Y Z" },
    });

    expect(await screen.findByText("Issues found")).toBeTruthy();
    expect(screen.getByText(/Invalid move/)).toBeTruthy();
  });
});
