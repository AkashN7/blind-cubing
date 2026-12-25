import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CubieAttempt } from "@/db/database";
import {
  MIN_PAIR_ATTEMPTS_DEFAULT,
  MIN_RETENTION_BUCKET_N,
} from "@/lib/stats/sample-size";
import type { StatsRange } from "@/lib/stats/time-range";
import type { StatsData } from "./stats-data";
import { CubieTab } from "./CubieTab";

const now = new Date(2026, 11, 20, 23, 0, 0).getTime();
const MINUTE = 60_000;

function attempt(overrides: Partial<CubieAttempt> = {}): CubieAttempt {
  return {
    timestamp: now - 10 * MINUTE,
    mode: "both",
    pieceType: "corner",
    markedSticker: "A",
    correctAnswer: "A",
    userAnswer: "A",
    correct: true,
    elapsedMs: 1_200,
    ...overrides,
  };
}

function makeData(
  cubieAttempts: CubieAttempt[],
  overrides: Partial<StatsData> = {},
): StatsData {
  return {
    timerSolves: [],
    algorithmAttempts: [],
    sessions: [],
    memoPairs: [],
    algorithms: [],
    memoReviews: [],
    scrambleAttempts: [],
    cubieAttempts,
    goals: [],
    subsets: [],
    primaryWindow: null,
    compareWindow: null,
    dataHealth: [],
    ...overrides,
  };
}

function renderCubieTab(data: StatsData, range: StatsRange = "all") {
  return render(
    <MemoryRouter>
      <CubieTab data={data} range={range} now={now} />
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
  expect(metricCard(label).querySelector("div.text-2xl")?.textContent).toBe(
    value,
  );
}

function buildFullAttempts(): CubieAttempt[] {
  const attempts: CubieAttempt[] = [];
  let elapsedMs = 1_000;

  const add = (count: number, overrides: Partial<CubieAttempt>) => {
    for (let index = 0; index < count; index += 1) {
      attempts.push(
        attempt({
          ...overrides,
          timestamp: now - (30 - attempts.length) * MINUTE,
          elapsedMs,
        }),
      );
      elapsedMs += 1_000;
    }
  };

  // 12 edge checks: 9 correct, 3 wrong. 18 corner checks: 11 correct, 7 wrong.
  add(3, {
    mode: "edge",
    pieceType: "edge",
    markedSticker: "B",
    correctAnswer: "B",
    userAnswer: "C",
    correct: false,
  });
  add(4, {
    mode: "edge",
    pieceType: "edge",
    markedSticker: "A",
    correctAnswer: "A",
    userAnswer: "A",
    correct: true,
  });
  add(5, {
    mode: "edge",
    pieceType: "edge",
    markedSticker: "G",
    correctAnswer: "G",
    userAnswer: "G",
    correct: true,
  });
  add(4, {
    mode: "corner",
    pieceType: "corner",
    markedSticker: "D",
    correctAnswer: "D",
    userAnswer: "E",
    correct: false,
  });
  add(3, {
    mode: "corner",
    pieceType: "corner",
    markedSticker: "A",
    correctAnswer: "A",
    userAnswer: "A",
    correct: true,
  });
  add(4, {
    mode: "corner",
    pieceType: "corner",
    markedSticker: "F",
    correctAnswer: "F",
    userAnswer: "F",
    correct: true,
  });
  add(4, {
    mode: "corner",
    pieceType: "corner",
    markedSticker: "H",
    correctAnswer: "H",
    userAnswer: "H",
    correct: true,
  });
  add(3, {
    mode: "corner",
    pieceType: "corner",
    markedSticker: "G",
    correctAnswer: "G",
    userAnswer: "F",
    correct: false,
  });

  return attempts;
}

describe("CubieTab", () => {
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

  it("shows an empty state with a cubie trainer link", () => {
    renderCubieTab(makeData([]));

    expect(screen.getByText("No cubie checks yet")).toBeTruthy();
    expect(
      screen.getByText(
        /Per-letter accuracy, latency, and confusion patterns will appear after your first cubie check/,
      ),
    ).toBeTruthy();
    const link = screen.getByRole("link", { name: "Open cubie trainer" });
    expect(link.getAttribute("href")).toBe("/cubie-trainer");
  });

  it("renders hero metrics, 24-letter charts, edge/corner split, weak drills, and confusion matrix", async () => {
    const user = userEvent.setup();
    const attempts = buildFullAttempts();

    renderCubieTab(makeData(attempts));

    expectMetricValue("Total checks", "30");
    expectMetricValue("Overall accuracy", "66.7%");
    expectMetricValue("Edge vs corner accuracy", "75.0% / 61.1%");
    expectMetricValue("Median recognition latency", "15.50s");
    expect(screen.getByText("20 correct · 10 incorrect")).toBeTruthy();
    expect(screen.getByText("20 of 30 checks correct")).toBeTruthy();
    expect(
      screen.getByText("Edge / Corner · 12 edge, 18 corner checks"),
    ).toBeTruthy();
    expect(screen.getByText("30 of 30 checks captured latency")).toBeTruthy();

    expect(
      screen.getByRole("img", {
        name: /24-letter accuracy bar chart: A 100%, B 0%/,
      }),
    ).toBeTruthy();

    const letterCard = cardByTitle("24-letter accuracy & latency");
    const metricToggle = within(letterCard).getByRole("group", {
      name: "Letter metric",
    });
    await user.click(within(metricToggle).getByRole("button", { name: "Latency" }));
    expect(
      within(metricToggle)
        .getByRole("button", { name: "Latency" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      within(letterCard).getByRole("img", {
        name: /24-letter median latency bar chart: A 7.00s, B 2.00s/,
      }),
    ).toBeTruthy();

    await user.click(
      within(letterCard).getByRole("button", { name: "View as table" }),
    );
    const letterTable = within(letterCard).getByRole("table");
    for (const header of [
      "Letter",
      "Checks",
      "Correct",
      "Accuracy",
      "Median latency",
      "P90 latency",
    ]) {
      expect(
        within(letterTable).getByRole("columnheader", { name: header }),
      ).toBeTruthy();
    }
    expect(within(letterTable).getAllByRole("row")).toHaveLength(25);
    const letterBRow = within(letterTable).getByText("B").closest("tr");
    expect(letterBRow).toBeTruthy();
    const letterBRowElement = letterBRow as HTMLElement;
    expect(within(letterBRowElement).getByText("3")).toBeTruthy();
    expect(within(letterBRowElement).getByText("0")).toBeTruthy();
    expect(within(letterBRowElement).getByText("0.0%")).toBeTruthy();
    expect(within(letterBRowElement).getByText("2.00s")).toBeTruthy();
    expect(within(letterBRowElement).getByText("--")).toBeTruthy();

    const splitCard = cardByTitle("Edge vs corner split");
    const edgeRow = within(splitCard).getByText("Edge").closest("tr");
    expect(edgeRow).toBeTruthy();
    const edgeRowElement = edgeRow as HTMLElement;
    expect(within(edgeRowElement).getByText("12")).toBeTruthy();
    expect(within(edgeRowElement).getByText("9")).toBeTruthy();
    expect(within(edgeRowElement).getByText("75.0%")).toBeTruthy();
    expect(within(edgeRowElement).getByText("6.50s")).toBeTruthy();
    expect(within(edgeRowElement).getByText("--")).toBeTruthy();
    const cornerRow = within(splitCard).getByText("Corner").closest("tr");
    expect(cornerRow).toBeTruthy();
    const cornerRowElement = cornerRow as HTMLElement;
    expect(within(cornerRowElement).getByText("18")).toBeTruthy();
    expect(within(cornerRowElement).getByText("11")).toBeTruthy();
    expect(within(cornerRowElement).getByText("61.1%")).toBeTruthy();
    expect(within(cornerRowElement).getByText("21.50s")).toBeTruthy();

    const recommendationCard = cardByTitle(
      "Weak-letter drill recommendations",
    );
    const recommendationList = within(recommendationCard).getByRole("list", {
      name: "Weak letter drill recommendations",
    });
    const recommendations = within(recommendationList).getAllByRole("listitem");
    expect(recommendations).toHaveLength(6);
    expect(recommendations[0].textContent).toContain("Letter D");
    expect(recommendations[0].textContent).toContain("0.0%");
    expect(recommendations[0].textContent).toContain("4 checks");
    expect(recommendations[0].textContent).toContain("median 14.50s");
    expect(recommendations[1].textContent).toContain("Letter B");
    expect(recommendations[1].textContent).toContain("3 checks");
    expect(recommendations[1].textContent).toContain("median 2.00s");
    expect(recommendations[2].textContent).toContain("Letter G");
    expect(recommendations[2].textContent).toContain("62.5%");
    expect(recommendations[2].textContent).toContain("8 checks");
    expect(recommendations[2].textContent).toContain("median 11.50s");

    const matrixCard = cardByTitle("Confusion matrix");
    expect(within(matrixCard).queryByText("Not enough data yet")).toBeNull();
    const topConfusionList = within(matrixCard).getByRole("list", {
      name: "Top confused letter pairs",
    });
    const topConfusions = within(topConfusionList).getAllByRole("listitem");
    expect(topConfusions).toHaveLength(3);
    expect(topConfusions[0].textContent).toContain(
      "Correct D → answered E",
    );
    expect(topConfusions[0].textContent).toContain("4");
    expect(topConfusions[0].textContent).toContain("100.0%");
    expect(topConfusions[1].textContent).toContain(
      "Correct B → answered C",
    );
    expect(topConfusions[2].textContent).toContain(
      "Correct G → answered F",
    );
    expect(topConfusions[2].textContent).toContain("37.5%");

    const matrixTable = within(matrixCard).getByRole("table", {
      name: /Cubie confusion matrix/,
    });
    expect(
      within(matrixTable).getByRole("columnheader", {
        name: "Answered \\ Correct",
      }),
    ).toBeTruthy();
    expect(within(matrixTable).getAllByRole("row")).toHaveLength(25);

    const correctA = within(matrixTable).getByLabelText(
      "Correct A: 7 attempts, 100.0% of A checks",
    );
    expect(correctA.textContent).toBe("7");
    const topConfusionD = within(matrixTable).getByLabelText(
      "Answered E for correct D: 4 attempts, 100.0% of D checks",
    );
    expect(topConfusionD.textContent).toBe("4");
    expect(topConfusionD.getAttribute("data-top-confusion")).toBe("true");
    const topConfusionB = within(matrixTable).getByLabelText(
      "Answered C for correct B: 3 attempts, 100.0% of B checks",
    );
    expect(topConfusionB.getAttribute("data-top-confusion")).toBe("true");
    const topConfusionG = within(matrixTable).getByLabelText(
      "Answered F for correct G: 3 attempts, 37.5% of G checks",
    );
    expect(topConfusionG.getAttribute("data-top-confusion")).toBe("true");
    const zeroCell = within(matrixTable).getByLabelText(
      "Answered A for correct B: 0 attempts, 0.0% of B checks",
    );
    expect(zeroCell.textContent).toBe("—");
    expect(zeroCell.getAttribute("data-top-confusion")).toBeNull();
  });

  it("guards the confusion matrix and weak drills until sample thresholds are met", () => {
    renderCubieTab(
      makeData([
        attempt({ timestamp: now - 2 * MINUTE, elapsedMs: 1_500 }),
        attempt({ timestamp: now - MINUTE, elapsedMs: 1_800 }),
      ]),
    );

    const matrixCard = cardByTitle("Confusion matrix");
    const matrixStatus = within(matrixCard).getByRole("status");
    expect(matrixStatus.textContent).toContain("Not enough data yet");
    expect(matrixStatus.textContent).toContain(
      `Need ≥ ${MIN_RETENTION_BUCKET_N} samples (currently 2).`,
    );
    expect(
      within(matrixCard)
        .getByRole("link", { name: "Open cubie trainer" })
        .getAttribute("href"),
    ).toBe("/cubie-trainer");
    expect(within(matrixCard).queryByRole("table")).toBeNull();

    const weakCard = cardByTitle("Weak-letter drill recommendations");
    const weakStatus = within(weakCard).getByRole("status");
    expect(weakStatus.textContent).toContain("Not enough data yet");
    expect(weakStatus.textContent).toContain(
      `at least ${MIN_PAIR_ATTEMPTS_DEFAULT} checks`,
    );
    expect(within(weakCard).queryByRole("list")).toBeNull();
  });

  it("virtualizes the attempt log, formats sticker labels, and exports CSV", async () => {
    const user = userEvent.setup();
    const attempts = Array.from({ length: 52 }, (_, index) =>
      attempt({
        timestamp: now - (60 - index) * MINUTE,
        mode: index % 2 === 0 ? "edge" : "corner",
        pieceType: index % 2 === 0 ? "edge" : "corner",
        markedSticker: "A",
        correctAnswer: "A",
        userAnswer: "A",
        correct: true,
        elapsedMs: 1_000 + index * 50,
      }),
    );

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

    const createObjectURL = vi.fn(() => "blob:cubie-log");
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    try {
      renderCubieTab(makeData(attempts));
      const logCard = cardByTitle("Cubie attempt log");
      const renderedRows = logCard.querySelectorAll(
        "tbody tr[data-row-index]",
      );
      expect(renderedRows.length).toBeGreaterThan(0);
      expect(renderedRows.length).toBeLessThan(52);
      expect(within(logCard).getByText("Marked sticker")).toBeTruthy();
      expect(within(logCard).getAllByText("A (UBL)").length).toBeGreaterThan(0);
      expect(within(logCard).getAllByText("Corners").length).toBeGreaterThan(0);

      await user.click(
        within(logCard).getByRole("button", { name: "Export CSV" }),
      );
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      const anchor = clickSpy.mock.instances[0] as unknown as HTMLAnchorElement;
      expect(anchor.download).toBe("cubie-attempts.csv");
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

  it("compares against the enclosing compare window and primary window", () => {
    const primaryWindow = { start: now - 10 * MINUTE, end: now };
    const compareWindow = { start: now - 20 * MINUTE, end: now - 11 * MINUTE };
    const currentAttempts = [
      attempt({
        timestamp: now - 5 * MINUTE,
        mode: "edge",
        pieceType: "edge",
        elapsedMs: 2_000,
      }),
      attempt({
        timestamp: now - 4 * MINUTE,
        mode: "corner",
        pieceType: "corner",
        userAnswer: "B",
        correct: false,
        elapsedMs: 4_000,
      }),
    ];
    const baselineAttempts = Array.from({ length: 4 }, (_, index) =>
      attempt({
        timestamp: now - (19 - index) * MINUTE,
        mode: index % 2 === 0 ? "edge" : "corner",
        pieceType: index % 2 === 0 ? "edge" : "corner",
        elapsedMs: (index + 1) * 1_000,
      }),
    );

    renderCubieTab(
      makeData([...currentAttempts, ...baselineAttempts], {
        primaryWindow,
        compareWindow,
      }),
    );

    expectMetricValue("Total checks", "2");
    expectMetricValue("Overall accuracy", "50.0%");
    expectMetricValue("Edge vs corner accuracy", "100.0% / 0.0%");
    const totalCard = metricCard("Total checks");
    expect(within(totalCard).getByText("vs 4")).toBeTruthy();
    expect(within(totalCard).getByText("nA=2 vs nB=4")).toBeTruthy();
    expect(
      within(metricCard("Overall accuracy")).getByText("vs 100.0%"),
    ).toBeTruthy();
    expect(
      within(metricCard("Edge vs corner accuracy")).getByText(
        "vs 100.0% / 100.0%",
      ),
    ).toBeTruthy();
  });

  it("notes that collection compare excludes cubie checks", () => {
    renderCubieTab(
      makeData([attempt({ timestamp: now - 5 * MINUTE })], {
        compareData: {
          label: "Collection: Practice",
          window: null,
          sessionId: "session-1",
          timerSolves: [],
          algorithmAttempts: [],
          memoReviews: [],
          scrambleAttempts: [],
          cubieAttempts: [],
        },
      }),
    );

    expect(
      screen.getByText(
        /Collection compare does not include cubie checks because cubie attempts are not linked to a collection/,
      ),
    ).toBeTruthy();
    expect(within(metricCard("Total checks")).queryByText(/vs/)).toBeNull();
  });
});
