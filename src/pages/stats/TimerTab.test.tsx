import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session, Solve } from "@/db/database";
import type { StatsFilterState } from "@/lib/stats/global-filters";
import { MIN_P99_N, MIN_PERCENTILES_N, MIN_TIME_OF_DAY_N } from "@/lib/stats/sample-size";
import type { StatsData } from "./stats-data";
import { TimerTab } from "./TimerTab";

const now = new Date(2026, 11, 20, 23, 0, 0).getTime();
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

let nextSolveId = 1;

function solve(overrides: Partial<Solve> = {}): Solve {
  return {
    id: nextSolveId++,
    sessionId: "morning",
    trainerType: "timer",
    timestamp: now - 60 * MINUTE,
    totalTimeMs: 20_000,
    penalty: "none",
    timerMode: "single",
    ...overrides,
  };
}

function multiSolve(overrides: Partial<Solve> = {}): Solve {
  const memoTimeMs = overrides.memoTimeMs ?? 10_000;
  const execTimeMs = overrides.execTimeMs ?? 18_000;
  return solve({
    timerMode: "multi",
    memoTimeMs,
    execTimeMs,
    totalTimeMs: memoTimeMs + execTimeMs,
    ...overrides,
  });
}

const sessions: Session[] = [
  {
    id: "morning",
    name: "Morning",
    trainerType: "timer",
    createdAt: now - 10 * DAY,
    lastUsedAt: now,
  },
  {
    id: "evening",
    name: "Evening",
    trainerType: "timer",
    createdAt: now - 9 * DAY,
    lastUsedAt: now,
  },
  {
    id: "night",
    name: "Night",
    trainerType: "timer",
    createdAt: now - 8 * DAY,
    lastUsedAt: now,
  },
];

function makeData(
  timerSolves: Solve[],
  sessionList: Session[] = sessions,
  overrides: Partial<StatsData> = {},
): StatsData {
  return {
    timerSolves,
    algorithmAttempts: [],
    sessions: sessionList,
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
    ...overrides,
  };
}

function makeFilters(
  subTab?: string,
  overrides: Partial<StatsFilterState> = {},
): StatsFilterState {
  return {
    tab: "solves",
    ...(subTab ? { subTab } : {}),
    range: "all",
    compareEnabled: false,
    compareMode: "previous",
    verifiedOnly: false,
    includePreReset: false,
    ...overrides,
  };
}

function ControlledTimerTab({
  data,
  initialFilters = makeFilters(),
  range = "all",
  onFiltersChange,
}: {
  data: StatsData;
  initialFilters?: StatsFilterState;
  range?: StatsFilterState["range"];
  onFiltersChange?: (next: StatsFilterState) => void;
}) {
  const [filters, setFilters] = useState<StatsFilterState>(initialFilters);
  return (
    <TimerTab
      data={data}
      range={range}
      now={now}
      filters={filters}
      onUpdateFilters={(next) => {
        onFiltersChange?.(next);
        setFilters(next);
      }}
    />
  );
}

function renderTimerTab(
  data: StatsData,
  options: {
    subTab?: string;
    filters?: Partial<StatsFilterState>;
    range?: StatsFilterState["range"];
    onFiltersChange?: (next: StatsFilterState) => void;
  } = {},
) {
  return render(
    <MemoryRouter>
      <ControlledTimerTab
        data={data}
        initialFilters={makeFilters(options.subTab, options.filters)}
        range={options.range ?? "all"}
        onFiltersChange={options.onFiltersChange}
      />
    </MemoryRouter>,
  );
}

function cardByTitle(title: string): HTMLElement {
  const titleElement = screen.getByText(title);
  const card = titleElement.closest("div.rounded-xl");
  if (!(card instanceof HTMLElement)) {
    throw new Error(`Could not find card for ${title}`);
  }
  return card;
}

function metricCard(label: string): HTMLElement {
  for (const labelElement of screen.getAllByText(label)) {
    const card = labelElement.closest("div.rounded-xl");
    if (card instanceof HTMLElement && card.querySelector("div.text-2xl")) {
      return card;
    }
  }
  throw new Error(`Could not find metric card for ${label}`);
}

function expectMetricValue(label: string, value: string) {
  const valueNode = metricCard(label).querySelector("div.text-2xl");
  expect(valueNode?.textContent).toBe(value);
}

function makeValidSolves(count: number, startIndex = 0): Solve[] {
  return Array.from({ length: count }, (_, index) =>
    solve({
      id: nextSolveId++,
      timestamp: now - (count - (startIndex + index)) * MINUTE,
      totalTimeMs: 12_000 + index * 400,
    }),
  );
}

describe("TimerTab", () => {
  beforeEach(() => {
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

  it("defaults to Log, exposes all six views, syncs filters.subTab, and toggles chart tables", async () => {
    const user = userEvent.setup();
    const onFiltersChange = vi.fn();
    const data = makeData([
      solve({ id: 1, timestamp: now - 3 * MINUTE, totalTimeMs: 18_000 }),
      multiSolve({ id: 2, timestamp: now - 2 * MINUTE }),
    ]);

    renderTimerTab(data, { onFiltersChange });

    expect(screen.getByRole("tab", { name: "Log" }).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(screen.getByText("Solve log")).toBeTruthy();
    for (const label of [
      "Log",
      "Progression",
      "Risk & consistency",
      "Memo vs execution",
      "Sittings",
      "Collections",
    ]) {
      expect(screen.getByRole("tab", { name: label })).toBeTruthy();
    }

    await user.click(screen.getByRole("tab", { name: "Progression" }));
    expect(onFiltersChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ subTab: "progression" }),
    );
    expect(
      screen.getByRole("tab", { name: "Progression" }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByText("Solve progression")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "View as table" }));
    expect(screen.getByRole("columnheader", { name: "Rolling median" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "ao5" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "View as chart" })).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Risk & consistency" }));
    expect(onFiltersChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ subTab: "risk" }),
    );
    expect(screen.getByText("Percentile spread")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Memo vs execution" }));
    expect(onFiltersChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ subTab: "memo-execution" }),
    );
    expect(screen.getByText("Memo vs execution scatter")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Sittings" }));
    expect(onFiltersChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ subTab: "sittings" }),
    );
    expect(screen.getByText("Warm-up curve")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Collections" }));
    expect(onFiltersChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ subTab: "collections" }),
    );
    expect(screen.getByText("Collection summary")).toBeTruthy();
  });

  it("isolates single-phase and multi-phase solves in the mode toggle and split charts", async () => {
    const user = userEvent.setup();
    const data = makeData([
      solve({ id: 1, timestamp: now - 4 * MINUTE, totalTimeMs: 16_000 }),
      multiSolve({ id: 2, timestamp: now - 3 * MINUTE }),
    ]);

    renderTimerTab(data, { subTab: "log" });

    expectMetricValue("Single-phase solves", "1");
    expectMetricValue("Multi-phase solves", "1");
    expect(screen.getByText("2 entries")).toBeTruthy();
    expect(
      screen.getByRole("tab", { name: "All (times only)" }).getAttribute("aria-selected"),
    ).toBe("true");

    await user.click(screen.getByRole("tab", { name: "Single-phase" }));
    expectMetricValue("Single-phase solves", "1");
    expectMetricValue("Multi-phase solves", "0");
    expect(screen.getByText("1 entry")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Memo vs execution" }));
    expect(
      screen.getByText(/Single-phase solves are never pooled into split charts/),
    ).toBeTruthy();
    expect(screen.queryByText("Captured splits")).toBeNull();
    expect(screen.getByRole("link", { name: "Open timer" }).getAttribute("href")).toBe(
      "/timer",
    );

    await user.click(screen.getByRole("tab", { name: "All (times only)" }));
    expect(screen.getByText("Memo vs execution scatter")).toBeTruthy();
    expectMetricValue("Captured splits", "1");

    await user.click(screen.getByRole("tab", { name: "Multi-phase" }));
    expectMetricValue("Captured splits", "1");
  });

  it("renders Log coverage, virtualizes large logs, exports CSV, and opens read-only solve details", async () => {
    const user = userEvent.setup();
    const solves = Array.from({ length: 60 }, (_, index) => {
      if (index < 30) {
        return solve({
          id: index + 1,
          timestamp: now - (60 - index) * MINUTE,
          totalTimeMs: 15_000 + index * 200,
        });
      }
      const isMissingSplit = index % 3 === 0;
      return solve({
        id: index + 1,
        timestamp: now - (60 - index) * MINUTE,
        timerMode: "multi",
        totalTimeMs: 28_000 + index * 100,
        ...(isMissingSplit
          ? {}
          : { memoTimeMs: 10_000 + index * 10, execTimeMs: 18_000 }),
        penalty: index === 45 ? "DNF" : "none",
      });
    });
    const data = makeData(solves);

    const originalOffsetHeight = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "offsetHeight",
    );
    const originalOffsetWidth = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "offsetWidth",
    );
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get: () => 400,
    });
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
      configurable: true,
      get: () => 800,
    });

    const createObjectURL = vi.fn(() => "blob:timer-log");
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    try {
      const { container } = renderTimerTab(data, { subTab: "log" });

      expectMetricValue("Single-phase solves", "30");
      expectMetricValue("Multi-phase solves", "30");
      expectMetricValue("Missing splits", "10");
      expectMetricValue("DNF rate", "1.7%");
      expect(screen.getByText("60 entries")).toBeTruthy();

      const renderedRows = container.querySelectorAll(
        "tbody tr[data-row-index]",
      ).length;
      expect(renderedRows).toBeGreaterThan(0);
      expect(renderedRows).toBeLessThan(60);

      await user.click(screen.getByRole("button", { name: "Export CSV" }));
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      const anchor = clickSpy.mock.instances[0] as unknown as HTMLAnchorElement;
      expect(anchor.download).toBe("timer-solve-log.csv");

      await user.click(screen.getAllByRole("button", { name: "View" })[0]);
      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByText("Solve details")).toBeTruthy();
      expect(within(dialog).getByText(/Read-only/)).toBeTruthy();
      expect(within(dialog).queryByRole("button", { name: "Delete" })).toBeNull();
      await user.click(
        within(dialog).getAllByRole("button", { name: "Close" })[0],
      );
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      clickSpy.mockRestore();
      if (originalOffsetHeight) {
        Object.defineProperty(
          HTMLElement.prototype,
          "offsetHeight",
          originalOffsetHeight,
        );
      } else {
        Reflect.deleteProperty(HTMLElement.prototype, "offsetHeight");
      }
      if (originalOffsetWidth) {
        Object.defineProperty(
          HTMLElement.prototype,
          "offsetWidth",
          originalOffsetWidth,
        );
      } else {
        Reflect.deleteProperty(HTMLElement.prototype, "offsetWidth");
      }
    }
  });

  it("renders Progression with rolling average toggles, table data, and PB milestones", async () => {
    const user = userEvent.setup();
    const solves = Array.from({ length: 15 }, (_, index) =>
      solve({
        id: index + 1,
        timestamp: now - (15 - index) * MINUTE,
        totalTimeMs: 60_000 - index * 2_000,
      }),
    );
    renderTimerTab(makeData(solves), { subTab: "progression" });

    expect(
      screen.getByRole("img", { name: /Solve progression with rolling median/ }),
    ).toBeTruthy();
    for (const name of ["mo3", "ao5", "ao12"]) {
      expect(
        screen.getByRole("button", { name }).getAttribute("aria-pressed"),
      ).toBe("true");
    }
    for (const name of ["ao50", "ao100"]) {
      expect(
        screen.getByRole("button", { name }).getAttribute("aria-pressed"),
      ).toBe("false");
    }

    await user.click(screen.getByRole("button", { name: "ao50" }));
    expect(
      screen.getByRole("button", { name: "ao50" }).getAttribute("aria-pressed"),
    ).toBe("true");

    await user.click(screen.getByRole("button", { name: "View as table" }));
    expect(screen.getByRole("columnheader", { name: "Rolling median" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "mo3" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "ao50" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "ao100" })).toBeTruthy();

    expect(screen.getByText("PB & milestone summary")).toBeTruthy();
    const pbTable = screen.getByRole("table", {
      name: "Personal best summary by milestone",
    });
    expect(within(pbTable).getByText("Single")).toBeTruthy();
    expect(within(pbTable).getByText("ao5")).toBeTruthy();
    expect(within(pbTable).getByText("ao12")).toBeTruthy();
    expect(screen.getByText("Sub-60s")).toBeTruthy();
  });

  it("guards Risk percentiles at MIN_PERCENTILES_N and p99 at MIN_P99_N", () => {
    const smallData = makeData([
      ...makeValidSolves(10),
      solve({ timestamp: now - MINUTE, penalty: "DNF" }),
    ]);
    const { unmount } = renderTimerTab(smallData, { subTab: "risk" });

    expect(screen.getByText("Not enough data yet")).toBeTruthy();
    expect(
      screen.getByText(
        `Need ≥ ${MIN_PERCENTILES_N} samples (currently 10).`,
      ),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open timer" }).getAttribute("href")).toBe(
      "/timer",
    );
    unmount();

    const guardedData = makeData(makeValidSolves(MIN_PERCENTILES_N));
    const { unmount: unmountGuarded } = renderTimerTab(guardedData, {
      subTab: "risk",
    });

    expect(screen.queryByText("Not enough data yet")).toBeNull();
    expect(screen.getByText("Percentile spread")).toBeTruthy();
    expect(screen.getByText("Time distribution")).toBeTruthy();
    expect(screen.getByText("DNF rate trend")).toBeTruthy();
    expect(screen.getByText(`Needs n ≥ ${MIN_P99_N}`)).toBeTruthy();
    for (const label of [
      "IQR",
      "CV",
      "p90 / p50",
      "Blow-up rate",
      "Tail loss",
      "Current DNF-free streak",
      "Best DNF-free streak",
      "Clean-round probability",
      "Max DNF cluster",
    ]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    unmountGuarded();

    renderTimerTab(makeData(makeValidSolves(MIN_P99_N)), { subTab: "risk" });
    expect(screen.queryByText(`Needs n ≥ ${MIN_P99_N}`)).toBeNull();
  });

  it("keeps Memo vs execution strictly multi-phase with DNF scatter encoding and correlation", async () => {
    const user = userEvent.setup();
    const splits = [
      multiSolve({
        id: 1,
        timestamp: now - 5 * MINUTE,
        memoTimeMs: 9_000,
        execTimeMs: 17_000,
      }),
      multiSolve({
        id: 2,
        timestamp: now - 4 * MINUTE,
        memoTimeMs: 12_000,
        execTimeMs: 21_000,
      }),
      multiSolve({
        id: 3,
        timestamp: now - 3 * MINUTE,
        memoTimeMs: 14_000,
        execTimeMs: 24_000,
      }),
      multiSolve({
        id: 4,
        timestamp: now - 2 * MINUTE,
        memoTimeMs: 11_000,
        execTimeMs: 19_000,
        penalty: "DNF",
      }),
    ];
    const data = makeData([
      solve({ id: 10, timestamp: now - 10 * MINUTE, totalTimeMs: 15_000 }),
      solve({ id: 11, timestamp: now - 9 * MINUTE, totalTimeMs: 16_000 }),
      ...splits,
    ]);

    renderTimerTab(data, { subTab: "memo-execution" });

    expectMetricValue("Captured splits", "4");
    expectMetricValue("Memo median", "11.50s");
    expectMetricValue("Execution median", "20.00s");
    expect(
      screen.getByText(/^Pearson r [+-]\d\.\d{2}$/),
    ).toBeTruthy();
    expect(
      screen.getAllByText("Needs ≥ 20 captured splits").length,
    ).toBeGreaterThanOrEqual(2);

    const scatterCard = cardByTitle("Memo vs execution scatter");
    expect(
      within(scatterCard).getByRole("img", {
        name: /DNF splits use diamond markers labelled DNF/,
      }),
    ).toBeTruthy();
    await user.click(
      within(scatterCard).getByRole("button", { name: "View as table" }),
    );
    const scatterTable = within(scatterCard).getByRole("table");
    expect(within(scatterTable).getByText("DNF")).toBeTruthy();
    expect(within(scatterTable).getByText("Result")).toBeTruthy();
  });

  it("renders Sittings analytics and sets or clears hour and weekday filters from chart bars", async () => {
    const user = userEvent.setup();
    const onFiltersChange = vi.fn();
    const firstSittingStart = new Date(2026, 11, 20, 14, 0, 0).getTime();
    const secondSittingStart = new Date(2026, 11, 20, 16, 0, 0).getTime();
    const firstSitting = Array.from({ length: 22 }, (_, index) =>
      solve({
        id: 100 + index,
        timestamp: firstSittingStart + index * MINUTE,
        totalTimeMs: 12_000 + index * 300,
      }),
    );
    const secondSitting = Array.from({ length: 2 }, (_, index) =>
      solve({
        id: 200 + index,
        timestamp: secondSittingStart + index * MINUTE,
        totalTimeMs: 20_000 + index * 250,
      }),
    );

    renderTimerTab(makeData([...firstSitting, ...secondSitting]), {
      subTab: "sittings",
      onFiltersChange,
    });

    expectMetricValue("Sittings", "2");
    expectMetricValue("Best sitting length", "22 solves");
    expectMetricValue("Fatigue slope", "+0.30s / solve");
    expectMetricValue("Best hour", "14:00");
    expectMetricValue("Gap since last sitting", "6h 59m");
    expect(
      screen.getByRole("img", { name: /Warm-up curve showing median time/ }),
    ).toBeTruthy();
    expect(
      screen.getAllByRole("button", { name: "View as table" }),
    ).toHaveLength(3);

    const hourBar = screen.getByRole("button", { name: "14:00" });
    expect(hourBar.getAttribute("aria-pressed")).toBe("false");
    await user.click(hourBar);
    expect(onFiltersChange.mock.calls.at(-1)?.[0].hour).toBe(14);
    expect(hourBar.getAttribute("aria-pressed")).toBe("true");
    await user.click(hourBar);
    expect(onFiltersChange.mock.calls.at(-1)?.[0].hour).toBeUndefined();
    expect(hourBar.getAttribute("aria-pressed")).toBe("false");

    const weekdayLabels = [
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ];
    const weekdayIndex = new Date(firstSittingStart).getDay();
    const weekdayBar = screen.getByRole("button", {
      name: weekdayLabels[weekdayIndex],
    });
    await user.click(weekdayBar);
    expect(onFiltersChange.mock.calls.at(-1)?.[0].weekday).toBe(weekdayIndex);
    expect(weekdayBar.getAttribute("aria-pressed")).toBe("true");
    await user.click(weekdayBar);
    expect(onFiltersChange.mock.calls.at(-1)?.[0].weekday).toBeUndefined();
  });

  it("guards best hour with MIN_TIME_OF_DAY_N", () => {
    const solves = Array.from({ length: MIN_TIME_OF_DAY_N - 10 }, (_, index) =>
      solve({
        id: 300 + index,
        timestamp: new Date(2026, 11, 20, 10, index).getTime(),
        totalTimeMs: 15_000 + index * 100,
      }),
    );
    renderTimerTab(makeData(solves), { subTab: "sittings" });

    expectMetricValue("Best hour", "--");
    expect(
      within(metricCard("Best hour")).getByText(
        `Needs ≥ ${MIN_TIME_OF_DAY_N} valid solves in an hour`,
      ),
    ).toBeTruthy();
  });

  it("renders collection summaries with p90 guards and head-to-head comparison selection", async () => {
    const user = userEvent.setup();
    const morningSolves = Array.from({ length: 22 }, (_, index) =>
      solve({
        id: 400 + index,
        sessionId: "morning",
        timestamp: now - 60 * MINUTE - index * MINUTE,
        totalTimeMs: 15_000 + index * 100,
      }),
    );
    const nightSolves = Array.from({ length: 5 }, (_, index) =>
      solve({
        id: 500 + index,
        sessionId: "night",
        timestamp: now - 120 * MINUTE - index * MINUTE,
        totalTimeMs: 18_000 + index * 100,
      }),
    );
    const eveningSolves = Array.from({ length: 3 }, (_, index) =>
      solve({
        id: 600 + index,
        sessionId: "evening",
        timestamp: now - 180 * MINUTE - index * MINUTE,
        totalTimeMs: 21_000 + index * 100,
      }),
    );

    renderTimerTab(
      makeData([...morningSolves, ...nightSolves, ...eveningSolves]),
      { subTab: "collections" },
    );

    const summaryCard = cardByTitle("Collection summary");
    for (const header of [
      "Collection",
      "Solves",
      "Median",
      "p90",
      "Ao5",
      "Ao12",
      "DNF rate",
      "Memo share",
    ]) {
      expect(
        within(summaryCard).getByRole("button", { name: header }),
      ).toBeTruthy();
    }

    const eveningRow = within(summaryCard)
      .getByText("Evening")
      .closest("tr");
    expect(eveningRow).toBeTruthy();
    const eveningCells = within(eveningRow as HTMLElement).getAllByRole("cell");
    expect(eveningCells[3]?.textContent).toBe("--");
    expect(
      screen.getByText(/p90 needs ≥ 20 valid solves per collection/),
    ).toBeTruthy();

    const comparisonTable = screen.getByRole("table", {
      name: "Head-to-head collection comparison",
    });
    expect(within(comparisonTable).getByText("Morning")).toBeTruthy();
    expect(within(comparisonTable).getByText("Night")).toBeTruthy();
    expect(within(comparisonTable).getByText("+17")).toBeTruthy();

    await user.click(screen.getByRole("combobox", { name: "Collection B" }));
    await user.click(screen.getByRole("option", { name: "Evening" }));
    expect(within(comparisonTable).getByText("Evening")).toBeTruthy();
    expect(within(comparisonTable).getByText("+19")).toBeTruthy();
  });

  it("links empty collections and empty solve states back to the timer", () => {
    const { unmount } = renderTimerTab(
      makeData(
        [solve({ id: 1, sessionId: "morning", timestamp: now - MINUTE })],
        [sessions[0]],
      ),
      { subTab: "collections" },
    );
    expect(
      screen.getByText(
        "Record timer solves in at least two collections to compare them.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open timer" }).getAttribute("href")).toBe(
      "/timer",
    );
    unmount();

    renderTimerTab(makeData([]));
    expect(screen.getByText("No timer solves yet")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open timer" }).getAttribute("href")).toBe(
      "/timer",
    );
  });

  it("filters the shell window by range and shows the Log empty state when no solves fall inside it", () => {
    const oldSolve = solve({
      id: 1,
      timestamp: now - 10 * DAY,
      totalTimeMs: 18_000,
    });
    renderTimerTab(makeData([oldSolve]), {
      subTab: "log",
      range: "7d",
    });

    expect(screen.getByText("No solves in this range")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open timer" }).getAttribute("href")).toBe(
      "/timer",
    );
  });
});
