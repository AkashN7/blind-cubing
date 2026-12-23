import "fake-indexeddb/auto";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db, type Solve } from "@/db/database";
import type { StatsFilterState } from "@/lib/stats/global-filters";
import type { StatsData } from "./stats-data";
import { OverviewTab } from "./OverviewTab";

vi.mock("@/stores/settings-store", () => ({
  useSettingsStore: (
    selector: (state: {
      primaryMethod: "3style";
      cornerBuffer: "C";
      edgeBuffer: "C";
    }) => unknown,
  ) =>
    selector({
      primaryMethod: "3style",
      cornerBuffer: "C",
      edgeBuffer: "C",
    }),
}));

vi.mock("./StatsCharts", () => ({
  TrainingActivityChart: () => <div data-testid="training-chart" />,
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const now = Date.UTC(2026, 11, 19, 12);
const dayMs = 24 * 60 * 60 * 1000;

const timerSolves: Solve[] = Array.from({ length: 15 }, (_, index) => ({
  id: index + 1,
  sessionId: "session",
  trainerType: "timer",
  timestamp: now - (15 - index) * dayMs,
  totalTimeMs: 50_000 - index * 1_000,
  penalty: "none",
  timerMode: "single",
}));

const baseData: StatsData = {
  timerSolves,
  algorithmAttempts: [],
  sessions: [],
  memoPairs: [],
  algorithms: [],
  memoReviews: [],
  scrambleAttempts: [],
  cubieAttempts: [],
  goals: [],
  subsets: [],
  primaryWindow: null,
  compareWindow: null,
  dataHealth: [],
};

const overviewFilters: StatsFilterState = {
  tab: "overview",
  range: "all",
  compareEnabled: false,
  compareMode: "previous",
  verifiedOnly: false,
  includePreReset: false,
};

function renderOverview(
  data: StatsData,
  options: {
    filters?: StatsFilterState;
    onUpdateFilters?: (next: StatsFilterState) => void;
  } = {},
) {
  return render(
    <MemoryRouter>
      <OverviewTab
        data={data}
        range="all"
        now={now}
        filters={options.filters ?? overviewFilters}
        onUpdateFilters={options.onUpdateFilters}
      />
    </MemoryRouter>,
  );
}

describe("OverviewTab", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    localStorage.clear();
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.setPointerCapture = () => {};
    Element.prototype.releasePointerCapture = () => {};
    Element.prototype.scrollIntoView = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  it("filters a clicked heatmap day and switches the calendar to all-day table rows", async () => {
    const user = userEvent.setup();
    const onUpdateFilters = vi.fn();
    const { rerender } = renderOverview(baseData, {
      onUpdateFilters,
    });

    expect(screen.getByText(/uncovered 3-Style target/)).toBeTruthy();
    expect(screen.getByText(/edge \(C\): 0\//)).toBeTruthy();

    const heatmapDays = screen.getAllByTestId("heatmap-day");
    const dayKey = heatmapDays[0].getAttribute("data-day-key") ?? "";
    await user.click(heatmapDays[0]);
    expect(onUpdateFilters).toHaveBeenLastCalledWith({
      ...overviewFilters,
      dayKey,
    });

    rerender(
      <MemoryRouter>
        <OverviewTab
          data={baseData}
          range="all"
          now={now}
          filters={{ ...overviewFilters, dayKey }}
          onUpdateFilters={onUpdateFilters}
        />
      </MemoryRouter>,
    );
    const selectedDay = screen
      .getAllByTestId("heatmap-day")
      .find((element) => element.getAttribute("data-day-key") === dayKey);
    expect(selectedDay?.getAttribute("aria-pressed")).toBe("true");
    await user.click(selectedDay as HTMLButtonElement);
    expect(onUpdateFilters).toHaveBeenLastCalledWith({
      ...overviewFilters,
      dayKey: undefined,
    });

    await user.click(
      screen.getAllByRole("button", { name: "View as table" })[0],
    );
    expect(screen.getByRole("columnheader", { name: "Day" })).toBeTruthy();
    expect(
      screen.getByRole("columnheader", { name: "Algorithms" }),
    ).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Minutes" })).toBeTruthy();
    expect(screen.getAllByRole("row").length).toBeGreaterThan(150);
  });

  it("shows conditional memo share, uncaptured latency annotation, health, and training mix", async () => {
    const user = userEvent.setup();
    const multiSolve: Solve = {
      id: 20,
      sessionId: "session",
      trainerType: "timer",
      timestamp: now - 1000,
      totalTimeMs: 30_000,
      memoTimeMs: 12_000,
      execTimeMs: 18_000,
      penalty: "none",
      timerMode: "multi",
    };
    const data: StatsData = {
      ...baseData,
      timerSolves: [multiSolve],
      memoReviews: [
        {
          id: 1,
          pairId: "AB",
          mode: "pair-to-word",
          timestamp: now - 1000,
          correct: true,
          source: "typed",
        },
      ],
      dataHealth: [
        {
          severity: "warning",
          module: "memo",
          title: "Orphan memo reviews",
          detail: "One memo review has no matching pair.",
          count: 1,
        },
      ],
    };

    const { rerender } = renderOverview(data);
    expect(
      screen.getByRole("button", { name: "About Memo share" }),
    ).toBeTruthy();
    expect(
      screen.getByText(/Memo latency is not captured on 1 review/),
    ).toBeTruthy();
    expect(screen.getByText("Data health")).toBeTruthy();
    await user.click(screen.getByText("Data health"));
    expect(screen.getByText("Orphan memo reviews")).toBeTruthy();
    expect(screen.getByText("Training activity")).toBeTruthy();
    expect(screen.getByText(/Training mix over time/)).toBeTruthy();
    expect(screen.getByTestId("training-chart")).toBeTruthy();
    await user.click(
      screen.getAllByRole("button", { name: "View as table" })[1],
    );
    expect(
      screen.getByRole("columnheader", { name: "Period" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("columnheader", { name: "Algorithms" }),
    ).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Total" })).toBeTruthy();

    rerender(
      <MemoryRouter>
        <OverviewTab
          data={{ ...data, timerSolves: [] }}
          range="all"
          now={now}
          filters={overviewFilters}
        />
      </MemoryRouter>,
    );
    expect(
      screen.queryByRole("button", { name: "About Memo share" }),
    ).toBeNull();
  });

  it("filters timer breakdown and training activity by the resolved primary window", () => {
    const data: StatsData = {
      ...baseData,
      primaryWindow: {
        start: now - 10.5 * dayMs,
        end: now,
      },
    };
    renderOverview(data);
    expect(screen.getByText("10 attempts")).toBeTruthy();
  });

  it("creates, edits, archives, restores, and deletes a persisted goal", async () => {
    const user = userEvent.setup();
    renderOverview(baseData);

    await user.click(screen.getByRole("button", { name: "Add goal" }));
    let dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Title"), "Sub 36");
    await user.type(
      within(dialog).getByLabelText("Target (ms)"),
      "35000",
    );
    await user.click(within(dialog).getByRole("button", { name: "Save goal" }));

    await waitFor(async () => {
      expect(await db.goals.count()).toBe(1);
    });
    expect(await screen.findByText("Sub 36")).toBeTruthy();
    expect(screen.getByText("On track")).toBeTruthy();
    expect(screen.getByText(/At current pace:/)).toBeTruthy();
    expect(
      screen.getByRole("progressbar", { name: "Sub 36 progress" }).getAttribute(
        "aria-valuenow",
      ),
    ).toBe("97");

    await user.click(screen.getByTitle("Edit goal Sub 36"));
    dialog = await screen.findByRole("dialog");
    const targetInput = within(dialog).getByLabelText("Target (ms)");
    await user.clear(targetInput);
    await user.type(targetInput, "36000");
    await user.click(within(dialog).getByRole("button", { name: "Save goal" }));

    await waitFor(async () => {
      const goal = (await db.goals.toArray())[0];
      expect(goal.targetValue).toBe(36_000);
    });
    expect(await screen.findByText("Achieved")).toBeTruthy();
    expect(
      screen.getByRole("progressbar", { name: "Sub 36 progress" }).getAttribute(
        "aria-valuenow",
      ),
    ).toBe("100");

    await user.click(screen.getByTitle("Archive goal Sub 36"));
    await waitFor(async () => {
      const goal = (await db.goals.toArray())[0];
      expect(goal.archivedAt).toBeTypeOf("number");
    });
    await user.click(
      screen.getByRole("button", { name: "Show archived goals (1)" }),
    );
    await user.click(screen.getByTitle("Restore goal Sub 36"));
    await waitFor(async () => {
      const goal = (await db.goals.toArray())[0];
      expect(goal.archivedAt).toBeUndefined();
    });

    await user.click(screen.getByTitle("Delete goal Sub 36"));
    await waitFor(async () => {
      expect(await db.goals.count()).toBe(0);
    });
  });
});
