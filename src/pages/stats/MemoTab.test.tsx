import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  MemoPair,
  MemoReviewEvent,
  MemoTrainingMode,
  MemoTrainingProgress,
} from "@/db/database";
import type { StatsFilterState } from "@/lib/stats/global-filters";
import { MIN_RETENTION_BUCKET_N } from "@/lib/stats/sample-size";
import type { StatsData } from "./stats-data";
import { MemoTab } from "./MemoTab";

vi.mock("@/stores/settings-store", () => ({
  useSettingsStore: (
    selector: (state: { cornerBuffer: "C"; edgeBuffer: "C" }) => unknown,
  ) => selector({ cornerBuffer: "C", edgeBuffer: "C" }),
}));

const now = new Date(2026, 11, 20, 23, 0, 0).getTime();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

let nextReviewId = 1;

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

function pair(
  id: string,
  options: {
    word?: string;
    pairToWord?: Partial<MemoTrainingProgress>;
    wordToPair?: Partial<MemoTrainingProgress>;
    resetAt?: Partial<Record<MemoTrainingMode, number>>;
  } = {},
): MemoPair {
  const result: MemoPair = {
    id,
    word: options.word ?? `Word ${id}`,
    progress: {
      "pair-to-word": progress(options.pairToWord),
      "word-to-pair": progress(options.wordToPair),
    },
  };
  if (options.resetAt) {
    result.resetAt = options.resetAt;
  }
  return result;
}

function review(overrides: Partial<MemoReviewEvent> = {}): MemoReviewEvent {
  return {
    id: nextReviewId++,
    pairId: "AB",
    mode: "pair-to-word",
    timestamp: now - MINUTE,
    correct: true,
    source: "typed",
    ...overrides,
  };
}

function makeData(overrides: Partial<StatsData> = {}): StatsData {
  return {
    timerSolves: [],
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
    ...overrides,
  };
}

function makeFilters(
  overrides: Partial<StatsFilterState> = {},
): StatsFilterState {
  return {
    tab: "memo",
    range: "all",
    compareEnabled: false,
    compareMode: "previous",
    verifiedOnly: false,
    includePreReset: false,
    ...overrides,
  };
}

function ControlledMemoTab({
  data,
  initialFilters = makeFilters(),
  range = initialFilters.range,
  onFiltersChange,
}: {
  data: StatsData;
  initialFilters?: StatsFilterState;
  range?: StatsFilterState["range"];
  onFiltersChange?: (next: StatsFilterState) => void;
}) {
  const [filters, setFilters] = useState<StatsFilterState>(initialFilters);
  return (
    <MemoryRouter>
      <MemoTab
        data={data}
        range={range}
        now={now}
        filters={filters}
        onUpdateFilters={(next) => {
          setFilters(next);
          onFiltersChange?.(next);
        }}
      />
    </MemoryRouter>
  );
}

function renderUncontrolledMemoTab(
  data: StatsData,
  range: StatsFilterState["range"] = "all",
) {
  return render(
    <MemoryRouter>
      <MemoTab data={data} range={range} now={now} />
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

function metricValue(label: string): string | null {
  return metricCard(label).querySelector("div.text-2xl")?.textContent ?? null;
}

function loadStatValue(card: HTMLElement, label: string): string | null {
  const labelNode = within(card).getByText(label);
  const stat = labelNode.closest("div.rounded-lg");
  return stat?.querySelector("div.text-lg")?.textContent ?? null;
}

function sectionByTitle(title: string): HTMLElement {
  const heading = screen.getByText(title);
  const section = heading.closest("section");
  if (!(section instanceof HTMLElement)) {
    throw new Error(`Could not find section for ${title}`);
  }
  return section;
}

function expectNoZeroCaptureValues(card: HTMLElement) {
  expect(card.textContent ?? "").not.toMatch(
    /\b0(?:\.0+)?\s*(?:ms|s|%)/,
  );
}

function makeLoadData(): StatsData {
  const pairs = [
    pair("AB", {
      word: "Apple",
      pairToWord: {
        status: "learning",
        correctCount: 2,
        incorrectCount: 1,
        nextReviewAt: now - 2 * DAY,
      },
      wordToPair: {
        status: "reviewing",
        correctCount: 1,
        incorrectCount: 0,
        nextReviewAt: now - 12 * HOUR,
      },
    }),
    pair("AC", {
      word: "Acorn",
      pairToWord: {
        status: "reviewing",
        correctCount: 1,
        incorrectCount: 1,
        nextReviewAt: now - 8 * DAY,
      },
      wordToPair: {
        status: "new",
        nextReviewAt: now + 2 * DAY,
      },
    }),
    pair("AD", {
      word: "",
      pairToWord: {
        status: "new",
        nextReviewAt: now - HOUR,
      },
    }),
  ];
  const reviews = Array.from({ length: 14 }, (_, index) =>
    review({
      id: index + 1,
      pairId: "AB",
      timestamp: now - index * DAY - MINUTE,
      correct: true,
    }),
  );
  return makeData({ memoPairs: pairs, memoReviews: reviews });
}

describe("MemoTab", () => {
  beforeEach(() => {
    nextReviewId = 1;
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

  it("defaults to Load, exposes five sub-tabs, syncs filters.subTab, and switches direction locally", async () => {
    const user = userEvent.setup();
    const onFiltersChange = vi.fn();
    const data = makeLoadData();

    render(<ControlledMemoTab data={data} onFiltersChange={onFiltersChange} />);

    expect(
      screen
        .getByRole("tab", { name: "Pair → Word" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(
      screen.getByRole("tab", { name: "Word → Pair" }).getAttribute(
        "aria-selected",
      ),
    ).toBe("false");

    for (const label of [
      "Load",
      "Retention",
      "Pair map",
      "Directions & weak spots",
      "Log",
    ]) {
      expect(screen.getByRole("tab", { name: label })).toBeTruthy();
    }
    expect(
      screen.getByRole("tab", { name: "Load" }).getAttribute("aria-selected"),
    ).toBe("true");

    expect(screen.getByText("Since reset")).toBeTruthy();
    expect(screen.getByText("All history")).toBeTruthy();
    const historySwitch = screen.getByRole("switch", {
      name: /include pre-reset history/i,
    });
    expect(historySwitch.getAttribute("data-state")).toBe("unchecked");

    expect(screen.getByText("Due forecast")).toBeTruthy();
    expect(screen.getByText("Overdue age")).toBeTruthy();
    expect(screen.getByText("Backlog vs capacity")).toBeTruthy();
    expect(screen.getByText("New vs review mix")).toBeTruthy();
    expect(screen.getByText("Pair coverage")).toBeTruthy();
    expect(
      screen.getByText(
        /Buffer-aware coverage using C corner \/ C edge buffers/,
      ),
    ).toBeTruthy();
    expect(metricValue("Due now")).toBe("3");
    expect(metricValue("Overdue")).toBe("3");
    expect(metricValue("Backlog")).toBe("3");
    expect(metricValue("Never reviewed")).toBe("1");

    for (const label of ["<1 day", "1–3 days", "3–7 days", "7+ days"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    const backlogCard = cardByTitle("Backlog vs capacity");
    expect(loadStatValue(backlogCard, "Backlog")).toBe("3");
    expect(loadStatValue(backlogCard, "Recent daily throughput")).toBe("1.00");
    expect(loadStatValue(backlogCard, "Weekly capacity")).toBe("7.0");
    expect(loadStatValue(backlogCard, "Days to clear")).toBe("3.0");

    const mixCard = cardByTitle("New vs review mix");
    for (const label of ["New", "Learning", "Reviewing", "Mastered"]) {
      expect(within(mixCard).getByText(label)).toBeTruthy();
    }

    expect(
      screen.getByRole("img", {
        name: "Memo due forecast for the next 14 days",
      }),
    ).toBeTruthy();
    const horizonGroup = screen.getByRole("group", {
      name: "Forecast horizon",
    });
    expect(
      within(horizonGroup)
        .getByRole("button", { name: "14d" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    await user.click(
      within(horizonGroup).getByRole("button", { name: "7d" }),
    );
    expect(
      within(horizonGroup)
        .getByRole("button", { name: "7d" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByText(/7-day horizon/)).toBeTruthy();
    expect(
      screen.getByRole("img", {
        name: "Memo due forecast for the next 7 days",
      }),
    ).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Word → Pair" }));
    expect(onFiltersChange).not.toHaveBeenCalled();
    expect(metricValue("Due now")).toBe("1");
    expect(metricValue("Overdue")).toBe("1");
    expect(metricValue("Backlog")).toBe("2");

    await user.click(screen.getByRole("tab", { name: "Pair → Word" }));
    expect(onFiltersChange).not.toHaveBeenCalled();
    expect(metricValue("Due now")).toBe("3");

    await user.click(screen.getByRole("tab", { name: "Retention" }));
    expect(onFiltersChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ subTab: "retention" }),
    );
    expect(screen.getByText("True vs assisted retention")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Pair map" }));
    expect(onFiltersChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ subTab: "pair-map" }),
    );
    expect(screen.getByText("Memo pair map")).toBeTruthy();

    await user.click(
      screen.getByRole("tab", { name: "Directions & weak spots" }),
    );
    expect(onFiltersChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ subTab: "directions" }),
    );
    expect(screen.getByText("Direction asymmetry")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Log" }));
    expect(onFiltersChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ subTab: "log" }),
    );
    expect(screen.getByText("Memo review log")).toBeTruthy();

    await user.click(
      screen.getByRole("switch", {
        name: /include pre-reset history/i,
      }),
    );
    expect(onFiltersChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ includePreReset: true, subTab: "log" }),
    );
    expect(
      screen
        .getByRole("switch", { name: /include pre-reset history/i })
        .getAttribute("data-state"),
    ).toBe("checked");
  });

  it("initializes direction from filters.memoMode without writing memoMode", async () => {
    const user = userEvent.setup();
    const onFiltersChange = vi.fn();
    const data = makeLoadData();

    render(
      <ControlledMemoTab
        data={data}
        initialFilters={makeFilters({ memoMode: "word-to-pair" })}
        onFiltersChange={onFiltersChange}
      />,
    );

    expect(
      screen
        .getByRole("tab", { name: "Word → Pair" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(metricValue("Due now")).toBe("1");

    await user.click(screen.getByRole("tab", { name: "Pair → Word" }));
    expect(onFiltersChange).not.toHaveBeenCalled();
    expect(metricValue("Due now")).toBe("3");
  });

  it("isolates directions, respects reset epochs, and toggles history in controlled and local modes", async () => {
    const user = userEvent.setup();
    const onFiltersChange = vi.fn();
    const data = makeData({
      memoPairs: [
        pair("AB", {
          word: "Apple",
          resetAt: { "pair-to-word": now - 5 * DAY },
          pairToWord: {
            status: "learning",
            correctCount: 1,
            incorrectCount: 1,
            nextReviewAt: now + 2 * DAY,
          },
          wordToPair: {
            status: "learning",
            correctCount: 0,
            incorrectCount: 1,
            nextReviewAt: now + DAY,
          },
        }),
      ],
      memoReviews: [
        review({
          id: 1,
          pairId: "AB",
          mode: "pair-to-word",
          timestamp: now - 10 * DAY,
          correct: false,
          source: "typed",
          elapsedMs: 1000,
          intervalBefore: 0,
        }),
        review({
          id: 2,
          pairId: "AB",
          mode: "pair-to-word",
          timestamp: now - 2 * DAY,
          correct: true,
          source: "typed",
          elapsedMs: 2000,
          intervalBefore: 1,
          scheduledIntervalDays: 1,
        }),
        review({
          id: 3,
          pairId: "AB",
          mode: "pair-to-word",
          timestamp: now - DAY,
          correct: false,
          source: "reveal",
          elapsedMs: 3000,
          intervalBefore: 2,
        }),
        review({
          id: 4,
          pairId: "AB",
          mode: "word-to-pair",
          timestamp: now - DAY,
          correct: false,
          source: "typed",
          elapsedMs: 4000,
          intervalBefore: 0,
        }),
      ],
    });

    const controlled = render(
      <ControlledMemoTab
        data={data}
        initialFilters={makeFilters({ subTab: "retention", range: "30d" })}
        onFiltersChange={onFiltersChange}
      />,
    );

    expect(metricValue("Typed-only accuracy")).toBe("100.0%");
    expect(metricValue("All-review accuracy")).toBe("50.0%");
    expect(metricValue("Reveal rate")).toBe("50.0%");
    expect(
      within(metricCard("Typed-only accuracy")).getByText("n=1"),
    ).toBeTruthy();
    expect(screen.getByText("1 of 1 typed reviews correct")).toBeTruthy();
    expect(screen.getByText("1 of 2 reviews correct")).toBeTruthy();
    expect(screen.getByText("1 reveals in this range")).toBeTruthy();

    const historySwitch = screen.getByRole("switch", {
      name: /include pre-reset history/i,
    });
    expect(historySwitch.getAttribute("data-state")).toBe("unchecked");
    await user.click(historySwitch);
    expect(onFiltersChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        subTab: "retention",
        includePreReset: true,
      }),
    );
    expect(metricValue("Typed-only accuracy")).toBe("50.0%");
    expect(metricValue("All-review accuracy")).toBe("33.3%");
    expect(metricValue("Reveal rate")).toBe("33.3%");
    expect(
      within(metricCard("Typed-only accuracy")).getByText("n=2"),
    ).toBeTruthy();
    expect(screen.getByText("1 of 2 typed reviews correct")).toBeTruthy();
    expect(screen.getByText("1 of 3 reviews correct")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Word → Pair" }));
    expect(metricValue("Typed-only accuracy")).toBe("0.0%");
    expect(metricValue("All-review accuracy")).toBe("0.0%");
    expect(metricValue("Reveal rate")).toBe("0.0%");
    expect(
      within(metricCard("Typed-only accuracy")).getByText("n=1"),
    ).toBeTruthy();
    expect(screen.getByText("0 of 1 typed reviews correct")).toBeTruthy();
    controlled.unmount();

    const uncontrolled = renderUncontrolledMemoTab(data, "30d");
    await user.click(screen.getByRole("tab", { name: "Retention" }));
    expect(metricValue("Typed-only accuracy")).toBe("100.0%");
    await user.click(
      screen.getByRole("switch", { name: /include pre-reset history/i }),
    );
    expect(
      screen
        .getByRole("switch", { name: /include pre-reset history/i })
        .getAttribute("data-state"),
    ).toBe("checked");
    expect(metricValue("Typed-only accuracy")).toBe("50.0%");
    await user.click(screen.getByRole("tab", { name: "Word → Pair" }));
    expect(metricValue("Typed-only accuracy")).toBe("0.0%");
    uncontrolled.unmount();
  });

  it("guards capture-dependent retention cards and never renders legacy nulls as 0ms or 0%", async () => {
    const user = userEvent.setup();
    const data = makeData({
      memoPairs: [
        pair("AB", {
          pairToWord: {
            status: "learning",
            correctCount: 1,
            incorrectCount: 2,
            nextReviewAt: now + DAY,
          },
        }),
      ],
      memoReviews: [
        review({
          id: 1,
          timestamp: now - DAY,
          correct: true,
          source: "typed",
          elapsedMs: 1500,
          intervalBefore: 1,
          scheduledIntervalDays: 1,
        }),
        review({
          id: 2,
          timestamp: now - 2 * DAY,
          correct: false,
          source: "typed",
        }),
        review({
          id: 3,
          timestamp: now - 3 * DAY,
          correct: false,
          source: "typed",
        }),
      ],
    });

    render(
      <ControlledMemoTab
        data={data}
        initialFilters={makeFilters({ subTab: "retention" })}
      />,
    );

    const intervalCard = cardByTitle("Interval retention");
    expect(within(intervalCard).getByText("Collecting data")).toBeTruthy();
    expect(
      within(intervalCard).getByText("Not captured on older reviews"),
    ).toBeTruthy();
    expectNoZeroCaptureValues(intervalCard);

    const matureCard = cardByTitle("Mature retention");
    expect(within(matureCard).getByText("Collecting data")).toBeTruthy();
    expect(
      within(matureCard).getByText("Not captured on older reviews"),
    ).toBeTruthy();
    expectNoZeroCaptureValues(matureCard);

    const lapsesCard = cardByTitle("Lapses & adherence");
    expect(within(lapsesCard).getByText("Collecting data")).toBeTruthy();
    expect(
      within(lapsesCard).getByText("Not captured on older reviews"),
    ).toBeTruthy();
    expect(
      within(lapsesCard).getByText(
        new RegExp(`Need ≥ ${MIN_RETENTION_BUCKET_N} captured reviews`),
      ),
    ).toBeTruthy();
    expectNoZeroCaptureValues(lapsesCard);

    const latencyCard = cardByTitle("Recall latency & efficiency");
    expect(within(latencyCard).getByText("Collecting data")).toBeTruthy();
    expect(
      within(latencyCard).getByText("Not captured on older reviews"),
    ).toBeTruthy();
    expect(
      within(latencyCard).getByText(
        `Need ≥ ${MIN_RETENTION_BUCKET_N} captured reviews (n=1)`,
      ),
    ).toBeTruthy();
    expect(within(latencyCard).getAllByText("--")).toHaveLength(3);
    expectNoZeroCaptureValues(latencyCard);

    const fatigueCard = cardByTitle("Sitting fatigue");
    expect(within(fatigueCard).getByText("Collecting data")).toBeTruthy();
    expect(
      within(fatigueCard).getByText("Not captured on older reviews"),
    ).toBeTruthy();
    expectNoZeroCaptureValues(fatigueCard);

    const oneToSixBucket = document.querySelector(
      '[data-bucket="1-6d"]',
    ) as HTMLElement | null;
    expect(oneToSixBucket).not.toBeNull();
    expect(
      within(oneToSixBucket as HTMLElement).getByText("Collecting data"),
    ).toBeTruthy();
    expect(
      within(oneToSixBucket as HTMLElement).getByText(
        `Need ≥ ${MIN_RETENTION_BUCKET_N} captured reviews (n=1).`,
      ),
    ).toBeTruthy();
    const matureBucket = document.querySelector(
      '[data-bucket="21d+"]',
    ) as HTMLElement | null;
    expect(matureBucket).not.toBeNull();
    expect(
      within(matureBucket as HTMLElement).getByText("Collecting data"),
    ).toBeTruthy();
    expect(
      within(matureBucket as HTMLElement).getByText(
        `Need ≥ ${MIN_RETENTION_BUCKET_N} captured reviews (n=0).`,
      ),
    ).toBeTruthy();
    expect((matureBucket as HTMLElement).textContent).not.toContain("%");

    await user.click(screen.getByRole("tab", { name: "Log" }));
    const logTable = screen.getByRole("table");
    expect(within(logTable).getAllByText("Not captured").length).toBeGreaterThan(
      0,
    );
  });

  it("shows mature retention and latency once captured samples meet the retention threshold", () => {
    const data = makeData({
      memoPairs: [
        pair("AB", {
          pairToWord: {
            status: "reviewing",
            correctCount: 30,
            incorrectCount: 0,
            nextReviewAt: now + DAY,
          },
        }),
      ],
      memoReviews: Array.from({ length: MIN_RETENTION_BUCKET_N }, (_, index) =>
        review({
          id: index + 1,
          timestamp: now - index * HOUR,
          correct: true,
          source: "typed",
          elapsedMs: 1000,
          intervalBefore: 21,
          scheduledIntervalDays: 21,
        }),
      ),
    });

    render(
      <ControlledMemoTab
        data={data}
        initialFilters={makeFilters({ subTab: "retention" })}
      />,
    );

    const intervalCard = cardByTitle("Interval retention");
    expect(within(intervalCard).queryByText("Collecting data")).toBeNull();
    expect(
      within(intervalCard).queryByText("Not captured on older reviews"),
    ).toBeNull();
    expect(
      screen.getByRole("img", { name: "Memo accuracy by review interval" }),
    ).toBeTruthy();
    const matureBucket = document.querySelector(
      '[data-bucket="21d+"]',
    ) as HTMLElement;
    expect(within(matureBucket).getByText("100.0%")).toBeTruthy();
    expect(
      within(matureBucket).getByText(/30 of 30 correct/),
    ).toBeTruthy();

    const matureCard = cardByTitle("Mature retention");
    expect(within(matureCard).getByText("100.0%")).toBeTruthy();
    expect(
      within(matureCard).getByText(
        /30 of 30 mature-interval reviews correct/,
      ),
    ).toBeTruthy();
    expect(within(matureCard).queryByText("Collecting data")).toBeNull();
    expect(
      within(matureCard).queryByText("Not captured on older reviews"),
    ).toBeNull();

    const latencyCard = cardByTitle("Recall latency & efficiency");
    expect(within(latencyCard).queryByText("Collecting data")).toBeNull();
    expect(
      within(latencyCard).queryByText("Not captured on older reviews"),
    ).toBeNull();
    expect(within(latencyCard).getAllByText("1.00s").length).toBe(2);
    expect(within(latencyCard).getByText("60.00 / min")).toBeTruthy();
    expectNoZeroCaptureValues(latencyCard);
  });

  it("renders an ordered pair map with metrics, tooltip, table view, and filters Log by ordered pair", async () => {
    const user = userEvent.setup();
    const onFiltersChange = vi.fn();
    const data = makeData({
      memoPairs: [
        pair("AB", {
          word: "Apple",
          pairToWord: {
            status: "learning",
            correctCount: 1,
            incorrectCount: 1,
            nextReviewAt: now - HOUR,
          },
          wordToPair: { status: "new" },
        }),
        pair("BA", {
          word: "Banana",
          pairToWord: {
            status: "reviewing",
            correctCount: 0,
            incorrectCount: 1,
            nextReviewAt: now + DAY,
          },
          wordToPair: { status: "new" },
        }),
      ],
      memoReviews: [
        review({
          id: 1,
          pairId: "AB",
          mode: "pair-to-word",
          timestamp: now - 30 * MINUTE,
          correct: true,
          source: "typed",
          elapsedMs: 1000,
          wordSnapshot: "Apple",
          answer: "Apple",
        }),
        review({
          id: 2,
          pairId: "AB",
          mode: "pair-to-word",
          timestamp: now - 20 * MINUTE,
          correct: false,
          source: "typed",
          elapsedMs: 3000,
          wordSnapshot: "Apple",
          answer: "Aple",
        }),
        review({
          id: 3,
          pairId: "AB",
          mode: "pair-to-word",
          timestamp: now - 10 * MINUTE,
          correct: false,
          source: "reveal",
          elapsedMs: 500,
          wordSnapshot: "Apple",
        }),
        review({
          id: 4,
          pairId: "BA",
          mode: "pair-to-word",
          timestamp: now - 5 * MINUTE,
          correct: false,
          source: "typed",
          elapsedMs: 4000,
          wordSnapshot: "Banana",
          answer: "Nana",
        }),
        review({
          id: 5,
          pairId: "AB",
          mode: "word-to-pair",
          timestamp: now - MINUTE,
          correct: true,
          source: "typed",
          elapsedMs: 500,
          wordSnapshot: "Apple",
          answer: "AB",
        }),
      ],
    });

    const { container } = render(
      <ControlledMemoTab
        data={data}
        initialFilters={makeFilters({ subTab: "pair-map" })}
        onFiltersChange={onFiltersChange}
      />,
    );

    expect(container.querySelectorAll("[data-pair-id]")).toHaveLength(576);
    expect(
      within(
        screen.getByRole("list", { name: "First letter (rows)" }),
      ).getAllByRole("listitem"),
    ).toHaveLength(24);
    expect(
      within(
        screen.getByRole("list", { name: "Second letter (columns)" }),
      ).getAllByRole("listitem"),
    ).toHaveLength(24);

    const abCell = screen.getByRole("button", {
      name: /^AB memo pair/,
    });
    const aaCell = screen.getByRole("button", {
      name: /^AA N\/A same-letter pair/,
    });
    expect((aaCell as HTMLButtonElement).disabled).toBe(true);
    expect(aaCell.textContent).toBe("N/A");

    const metricGroup = screen.getByRole("group", {
      name: "Pair map metric",
    });
    expect(
      within(metricGroup)
        .getByRole("button", { name: "Accuracy" })
        .getAttribute("aria-pressed"),
    ).toBe("true");

    fireEvent.focus(abCell);
    const tooltip = screen.getByRole("tooltip");
    expect(within(tooltip).getByText("AB")).toBeTruthy();
    expect(within(tooltip).getByText("n=3")).toBeTruthy();
    expect(within(tooltip).getByText("Due now")).toBeTruthy();
    expect(
      within(tooltip).getByText("Typed accuracy: 50.0%"),
    ).toBeTruthy();
    expect(
      within(tooltip).getByText("All-review accuracy: 33.3%"),
    ).toBeTruthy();
    expect(
      within(tooltip).getByText("Median latency: 2.00s"),
    ).toBeTruthy();
    expect(
      within(tooltip).getByText(/Leech score: \d+\.\d{2}/),
    ).toBeTruthy();
    fireEvent.blur(abCell);
    expect(screen.queryByRole("tooltip")).toBeNull();

    await user.click(screen.getByRole("button", { name: "View as table" }));
    const matrixTable = screen.getByRole("table", {
      name: /Ordered memo pair matrix/,
    });
    expect(
      within(matrixTable).getAllByRole("columnheader"),
    ).toHaveLength(25);
    expect(within(matrixTable).getAllByRole("rowheader")).toHaveLength(24);
    expect(
      matrixTable.querySelectorAll("button[data-pair-id]"),
    ).toHaveLength(576);

    const tableAbCell = () =>
      within(matrixTable).getByRole("button", { name: /^AB memo pair/ });
    const tableBaCell = () =>
      within(matrixTable).getByRole("button", { name: /^BA memo pair/ });
    const tableAaCell = within(matrixTable).getByRole("button", {
      name: /^AA N\/A same-letter pair/,
    });
    expect(tableAbCell().textContent).toBe("50.0%");
    expect(tableBaCell().textContent).toBe("0.0%");
    expect((tableAaCell as HTMLButtonElement).disabled).toBe(true);
    expect(tableAaCell.textContent).toBe("N/A");

    await user.click(
      within(metricGroup).getByRole("button", { name: "Volume" }),
    );
    expect(tableAbCell().textContent).toBe("3");
    expect(tableBaCell().textContent).toBe("1");
    await user.click(
      within(metricGroup).getByRole("button", { name: "Due now" }),
    );
    expect(tableAbCell().textContent).toBe("Due");
    expect(tableBaCell().textContent).toBe("—");
    await user.click(
      within(metricGroup).getByRole("button", { name: "Median latency" }),
    );
    expect(tableAbCell().textContent).toBe("2.00s");
    expect(tableBaCell().textContent).toBe("4.00s");
    expect(tableAaCell.textContent).toBe("N/A");

    await user.click(tableAbCell());

    expect(onFiltersChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ pairId: "AB", subTab: "log" }),
    );
    expect(screen.getByText("Memo review log")).toBeTruthy();
    expect(screen.getByText("3 entries")).toBeTruthy();
    expect(screen.getByLabelText("Clear pair filter AB")).toBeTruthy();
    const logTable = screen.getByRole("table");
    expect(within(logTable).getAllByText("AB")).toHaveLength(3);
    expect(within(logTable).getByText("reveal")).toBeTruthy();
    expect(within(logTable).queryByText("BA")).toBeNull();
    expect(within(logTable).queryByText("Banana")).toBeNull();
    expect(within(logTable).queryByText("Word → Pair")).toBeNull();

    await user.click(screen.getByLabelText("Clear pair filter AB"));
    expect(screen.queryByLabelText("Clear pair filter AB")).toBeNull();
    expect(screen.getByText("4 entries")).toBeTruthy();
    const unfilteredLogTable = screen.getByRole("table");
    expect(within(unfilteredLogTable).getByText("BA")).toBeTruthy();
    expect(within(unfilteredLogTable).getAllByText("Banana")).toHaveLength(2);

    await user.click(screen.getByRole("tab", { name: "Word → Pair" }));
    expect(screen.getByText("1 entry")).toBeTruthy();
    expect(within(screen.getByRole("table")).getByText("Word → Pair")).toBeTruthy();
    expect(within(screen.getByRole("table")).getAllByText("Apple")).toHaveLength(2);
  });

  it("virtualizes the Log, renders Not captured for legacy rows, and exports CSV", async () => {
    const user = userEvent.setup();
    const reviews = Array.from({ length: 60 }, (_, index) => {
      const legacy = index % 2 === 0;
      const source = index % 10 === 0 ? "reveal" : "typed";
      const correct = source === "typed" && index % 2 === 0;
      const timestamp = now - (60 - index) * MINUTE;
      if (legacy) {
        return review({
          id: index + 1,
          pairId: "AB",
          mode: "pair-to-word",
          timestamp,
          correct,
          source,
        });
      }
      return review({
        id: index + 1,
        pairId: "AB",
        mode: "pair-to-word",
        timestamp,
        correct,
        source,
        elapsedMs: 1500,
        intervalBefore: 2,
        scheduledIntervalDays: 2,
        wordSnapshot: "Apple",
        answer: `ans-${index}`,
      });
    });
    const data = makeData({
      memoPairs: [pair("AB", { word: "Apple" })],
      memoReviews: reviews,
    });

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
    const createObjectURL = vi.fn((blob: Blob) => {
      expect(blob.size).toBeGreaterThan(0);
      expect(blob.type).toContain("text/csv");
      return "blob:memo-log";
    });
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    try {
      const { container } = render(
        <ControlledMemoTab
          data={data}
          initialFilters={makeFilters({ subTab: "log" })}
        />,
      );

      expect(screen.getByText("60 entries")).toBeTruthy();
      const table = screen.getByRole("table");
      for (const header of [
        "Timestamp",
        "Pair",
        "Direction",
        "Word snapshot",
        "Typed answer",
        "Source",
        "Result",
        "Latency",
        "Interval before",
      ]) {
        expect(
          within(table).getByRole("columnheader", { name: header }),
        ).toBeTruthy();
      }

      const renderedRows = container.querySelectorAll(
        "tbody tr[data-row-index]",
      ).length;
      expect(renderedRows).toBeGreaterThan(0);
      expect(renderedRows).toBeLessThan(60);
      expect(
        within(table).getAllByText("Not captured").length,
      ).toBeGreaterThan(0);
      expect(within(table).getAllByText("1.50s").length).toBeGreaterThan(0);
      expect(within(table).getByText("ans-59")).toBeTruthy();
      expect(within(table).getAllByText("2 d").length).toBeGreaterThan(0);
      expect(table.textContent ?? "").not.toMatch(
        /\b0(?:\.0+)?\s*(?:ms|s|%)/,
      );

      await user.click(screen.getByRole("button", { name: "Export CSV" }));
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      const anchor = clickSpy.mock.instances[0] as unknown as HTMLAnchorElement;
      expect(anchor.download).toBe("memo-review-log.csv");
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

  it("shows direction asymmetry, ranks weak spots with a configurable threshold, and lists most improved pairs", () => {
    const onFiltersChange = vi.fn();
    const events: MemoReviewEvent[] = [
      ...Array.from({ length: 3 }, (_, index) =>
        review({
          id: index + 1,
          pairId: "AB",
          mode: "pair-to-word",
          timestamp: now - 2 * DAY + index * MINUTE,
          correct: true,
          source: "typed",
          elapsedMs: 1000,
        }),
      ),
      ...Array.from({ length: 3 }, (_, index) =>
        review({
          id: index + 4,
          pairId: "AB",
          mode: "word-to-pair",
          timestamp: now - 2 * DAY + index * MINUTE,
          correct: false,
          source: "typed",
          elapsedMs: 3000,
        }),
      ),
      ...Array.from({ length: 3 }, (_, index) =>
        review({
          id: index + 7,
          pairId: "CD",
          mode: "pair-to-word",
          timestamp: now - 2 * HOUR + index * MINUTE,
          correct: false,
          source: "typed",
          elapsedMs: 1500,
        }),
      ),
      ...Array.from({ length: 3 }, (_, index) =>
        review({
          id: index + 10,
          pairId: "EF",
          mode: "pair-to-word",
          timestamp: now - 20 * DAY + index * MINUTE,
          correct: false,
          source: "typed",
          elapsedMs: 3000,
        }),
      ),
      ...Array.from({ length: 3 }, (_, index) =>
        review({
          id: index + 13,
          pairId: "EF",
          mode: "pair-to-word",
          timestamp: now - 2 * DAY + index * MINUTE,
          correct: true,
          source: "typed",
          elapsedMs: 1000,
        }),
      ),
    ];
    const data = makeData({
      memoPairs: [
        pair("AB", {
          word: "Apple",
          pairToWord: {
            status: "mastered",
            correctCount: 3,
            incorrectCount: 0,
            nextReviewAt: now + 3 * DAY,
          },
          wordToPair: {
            status: "learning",
            correctCount: 0,
            incorrectCount: 3,
            nextReviewAt: now + DAY,
          },
        }),
        pair("CD", {
          word: "Cedar",
          pairToWord: {
            status: "learning",
            correctCount: 0,
            incorrectCount: 3,
            nextReviewAt: now - 2 * DAY,
          },
        }),
        pair("EF", {
          word: "Eagle",
          pairToWord: {
            status: "reviewing",
            correctCount: 3,
            incorrectCount: 3,
            nextReviewAt: now + DAY,
          },
        }),
      ],
      memoReviews: events,
    });

    render(
      <ControlledMemoTab
        data={data}
        initialFilters={makeFilters({ subTab: "directions" })}
        onFiltersChange={onFiltersChange}
      />,
    );

    expect(
      screen.getByRole("img", { name: /Direction asymmetry scatter/ }),
    ).toBeTruthy();
    const asymmetrySection = sectionByTitle("Direction asymmetry");
    const asymmetryTable = within(asymmetrySection).getByRole("table");
    const asymmetryRows = within(asymmetryTable).getAllByRole("row");
    expect(asymmetryRows).toHaveLength(2);
    const asymmetryCells = within(asymmetryRows[1])
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
    expect(asymmetryCells).toEqual([
      "AB",
      "100.0%",
      "0.0%",
      "+100.0 pp",
      "1.00s",
      "3.00s",
      "-2.00s",
    ]);

    const improvedSection = sectionByTitle("Most improved pairs");
    const improvedTable = within(improvedSection).getByRole("table");
    const improvedRows = within(improvedTable).getAllByRole("row");
    expect(improvedRows).toHaveLength(2);
    const improvedCells = within(improvedRows[1])
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
    expect(improvedCells[0]).toContain("EF");
    expect(improvedCells[3]).toBe("100.0%");
    expect(improvedCells[4]).toBe("0.0%");
    expect(improvedCells[5]).toBe("+100.0 pp");
    expect(improvedCells[6]).toBe("+2.00s");

    const weakSection = sectionByTitle("Weak spots");
    const weakTable = within(weakSection).getByRole("table");
    const weakRows = within(weakTable).getAllByRole("row");
    expect(weakRows).toHaveLength(4);
    const firstWeakCells = within(weakRows[1])
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
    expect(firstWeakCells[0]).toContain("CD");
    expect(firstWeakCells[1]).toBe("3");
    expect(firstWeakCells[2]).toBe("3");
    expect(firstWeakCells[3]).toBe("0.0%");
    expect(firstWeakCells[4]).toBe("0.0%");
    expect(firstWeakCells[5]).toBe("1.50s");
    expect(firstWeakCells[6]).toBe("Due");
    expect(firstWeakCells[7]).toBe("2.0 d");

    const minAttemptsInput = screen.getByRole("spinbutton", {
      name: "Minimum weak-spot attempts",
    }) as HTMLInputElement;
    expect(minAttemptsInput.value).toBe("3");
    fireEvent.change(minAttemptsInput, { target: { value: "4" } });
    const rowsAtFour = within(
      within(weakSection).getByRole("table"),
    ).getAllByRole("row");
    expect(rowsAtFour).toHaveLength(2);
    expect(within(rowsAtFour[1]).getByText("EF")).toBeTruthy();
    fireEvent.change(minAttemptsInput, { target: { value: "7" } });
    expect(
      within(within(weakSection).getByRole("table")).getByText(
        "No pair has at least 7 reviews in this range.",
      ),
    ).toBeTruthy();
    fireEvent.change(minAttemptsInput, { target: { value: "3" } });

    const cdRow = within(within(weakSection).getByRole("table"))
      .getByText("CD")
      .closest("tr");
    if (!(cdRow instanceof HTMLElement)) {
      throw new Error("Could not find CD weak-spot row");
    }
    fireEvent.click(cdRow);
    expect(onFiltersChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ pairId: "CD", subTab: "log" }),
    );
    expect(screen.getByText("Memo review log")).toBeTruthy();
    expect(screen.getByText("3 entries")).toBeTruthy();
    expect(screen.getByLabelText("Clear pair filter CD")).toBeTruthy();
  });
});
