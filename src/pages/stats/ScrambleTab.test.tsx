import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ScrambleAttempt } from "@/db/database";
import { SCRAMBLE_ERROR_TYPES } from "@/lib/stats/scramble-analytics";
import type { StatsRange } from "@/lib/stats/time-range";
import type { StatsData } from "./stats-data";
import { ScrambleTab } from "./ScrambleTab";

const now = new Date(2026, 11, 20, 23, 0, 0).getTime();
const MINUTE = 60_000;

function attempt(overrides: Partial<ScrambleAttempt> = {}): ScrambleAttempt {
  return {
    timestamp: now - 10 * MINUTE,
    scramble: "R U",
    method: "3style",
    buffers: { corner: "C", edge: "C", parityEdgeSwap: "B" },
    edgesInput: "AB",
    cornersInput: "CD",
    flipsInput: "",
    twistsInput: "",
    result: {
      edges: true,
      corners: true,
      flips: true,
      twists: true,
      parity: true,
    },
    valid: true,
    errorTypes: [],
    elapsedMs: 10_000,
    solutionShown: false,
    ...overrides,
  };
}

function makeData(
  scrambleAttempts: ScrambleAttempt[],
  overrides: Partial<StatsData> = {},
): StatsData {
  return {
    timerSolves: [],
    algorithmAttempts: [],
    sessions: [],
    memoPairs: [],
    algorithms: [],
    memoReviews: [],
    scrambleAttempts,
    cubieAttempts: [],
    goals: [],
    subsets: [],
    primaryWindow: null,
    compareWindow: null,
    dataHealth: [],
    ...overrides,
  };
}

function renderScrambleTab(
  data: StatsData,
  range: StatsRange = "all",
) {
  return render(
    <MemoryRouter>
      <ScrambleTab data={data} range={range} now={now} />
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

describe("ScrambleTab", () => {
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

  it("shows an empty state with a scrambler trainer link", () => {
    renderScrambleTab(makeData([]));

    expect(screen.getByText("No scramble attempts yet")).toBeTruthy();
    expect(
      screen.getByText(
        /Scramble accuracy, error types, and buffer breakdowns will appear after your first verified scramble/,
      ),
    ).toBeTruthy();
    const link = screen.getByRole("link", {
      name: "Open scramble trainer",
    });
    expect(link.getAttribute("href")).toBe("/scramble-trainer");
  });

  it("renders hero metrics, section accuracy, error taxonomy, method breakdown, and complexity", async () => {
    const user = userEvent.setup();
    const attempts = [
      attempt({ timestamp: now - 4 * MINUTE }),
      attempt({
        timestamp: now - 3 * MINUTE,
        valid: false,
        elapsedMs: 20_000,
        solutionShown: true,
        result: {
          edges: false,
          corners: true,
          flips: false,
          twists: true,
          parity: false,
        },
        errorTypes: ["wrong_target", "missed_flip"],
        edgesInput: "ZZ",
        cornersInput: "XY",
      }),
      attempt({
        timestamp: now - 2 * MINUTE,
        elapsedMs: 30_000,
        errorTypes: ["parity"],
      }),
      attempt({
        timestamp: now - MINUTE,
        valid: false,
        elapsedMs: undefined,
        solutionShown: true,
        result: {
          edges: true,
          corners: false,
          flips: false,
          twists: false,
          parity: true,
        },
        errorTypes: ["wrong_target", "twist_direction"],
        edgesInput: "QQ",
      }),
    ];

    renderScrambleTab(makeData(attempts));

    expectMetricValue("Total attempts", "4");
    expectMetricValue("Full-memo accuracy", "50.0%");
    expectMetricValue("Median verify time", "20.00s");
    expectMetricValue("Solution-shown rate", "50.0%");
    expect(screen.getByText("2 valid · 2 failed")).toBeTruthy();
    expect(screen.getByText("2 of 4 attempts fully valid")).toBeTruthy();
    expect(screen.getByText("3 of 4 attempts captured timing")).toBeTruthy();
    expect(screen.getByText("2 of 4 attempts viewed the solution")).toBeTruthy();

    expect(
      screen.getByRole("img", {
        name: "Section accuracy bar chart: Edges 75%, Corners 75%, Edge flips 50%, Corner twists 75%, Parity 75%",
      }),
    ).toBeTruthy();

    const sectionCard = cardByTitle("Section accuracy");
    await user.click(
      within(sectionCard).getByRole("button", { name: "View as table" }),
    );
    const sectionTable = within(sectionCard).getByRole("table");
    for (const header of ["Section", "Correct", "Attempts", "Accuracy"]) {
      expect(
        within(sectionTable).getByRole("columnheader", { name: header }),
      ).toBeTruthy();
    }
    const edgesRow = within(sectionTable).getByText("Edges").closest("tr");
    expect(edgesRow).toBeTruthy();
    expect(
      within(edgesRow as HTMLElement).getByText("3"),
    ).toBeTruthy();
    expect(
      within(edgesRow as HTMLElement).getByText("4"),
    ).toBeTruthy();
    expect(
      within(edgesRow as HTMLElement).getByText("75.0%"),
    ).toBeTruthy();
    const flipsRow = within(sectionTable).getByText("Edge flips").closest("tr");
    expect(flipsRow).toBeTruthy();
    expect(
      within(flipsRow as HTMLElement).getByText("2"),
    ).toBeTruthy();
    expect(
      within(flipsRow as HTMLElement).getByText("50.0%"),
    ).toBeTruthy();

    const errorList = screen.getByRole("list", {
      name: "Error taxonomy counts",
    });
    expect(within(errorList).getAllByRole("listitem")).toHaveLength(
      SCRAMBLE_ERROR_TYPES.length,
    );
    const errorItem = (code: string) => {
      const item = within(errorList).getByText(code).closest("[role='listitem']");
      if (!(item instanceof HTMLElement)) {
        throw new Error(`Could not find error taxonomy item ${code}`);
      }
      return item;
    };
    const wrongTarget = errorItem("wrong_target");
    expect(wrongTarget.textContent).toContain("Wrong target");
    expect(wrongTarget.textContent).toContain("2");
    expect(wrongTarget.textContent).toContain("50.0%");
    const missedFlip = errorItem("missed_flip");
    expect(missedFlip.textContent).toContain("Missed flip");
    expect(missedFlip.textContent).toContain("1");
    expect(missedFlip.textContent).toContain("25.0%");
    const twistDirection = errorItem("twist_direction");
    expect(twistDirection.textContent).toContain("Wrong twist direction");
    expect(twistDirection.textContent).toContain("25.0%");
    const parity = errorItem("parity");
    expect(parity.textContent).toContain("Parity error");
    expect(parity.textContent).toContain("25.0%");
    const extraFlip = errorItem("extra_flip");
    expect(extraFlip.textContent).toContain("0");
    expect(extraFlip.textContent).toContain("0.0%");
    const invalidCycle = errorItem("invalid_cycle");
    expect(invalidCycle.textContent).toContain("Invalid cycle");
    expect(invalidCycle.textContent).toContain("0");

    const methodCard = cardByTitle("Method & buffer breakdown");
    const methodRow = within(methodCard).getByText("3-Style").closest("tr");
    expect(methodRow).toBeTruthy();
    const methodRowElement = methodRow as HTMLElement;
    expect(within(methodRowElement).getByText("4")).toBeTruthy();
    expect(within(methodRowElement).getAllByText("50.0%")).toHaveLength(2);
    expect(within(methodRowElement).getByText("20.00s")).toBeTruthy();
    expect(within(methodRowElement).getByText("--")).toBeTruthy();

    const complexityCard = cardByTitle("Scramble complexity vs accuracy");
    expect(await within(complexityCard).findByText("Light")).toBeTruthy();
    const lightRow = within(complexityCard).getByText("Light").closest("tr");
    expect(lightRow).toBeTruthy();
    const lightRowElement = lightRow as HTMLElement;
    expect(within(lightRowElement).getByText("4")).toBeTruthy();
    expect(within(lightRowElement).getByText("2")).toBeTruthy();
    expect(within(lightRowElement).getByText("50.0%")).toBeTruthy();
    expect(within(lightRowElement).getByText("20.00s")).toBeTruthy();
  });

  it("virtualizes the attempt log, exports CSV, and inspects read-only details", async () => {
    const user = userEvent.setup();
    const attempts = Array.from({ length: 60 }, (_, index) =>
      attempt({
        timestamp: now - (60 - index) * MINUTE,
        valid: index !== 59,
        solutionShown: index === 59,
        elapsedMs: index === 59 ? 12_345 : 10_000 + index * 100,
        errorTypes:
          index === 59 ? ["wrong_target", "missed_flip"] : [],
        edgesInput: index === 59 ? "AB" : "CD",
        cornersInput: "EF",
        result:
          index === 59
            ? {
                edges: false,
                corners: true,
                flips: false,
                twists: true,
                parity: false,
              }
            : {
                edges: true,
                corners: true,
                flips: true,
                twists: true,
                parity: true,
              },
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

    const createObjectURL = vi.fn(() => "blob:scramble-log");
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    try {
      const { container } = renderScrambleTab(makeData(attempts));
      const logCard = cardByTitle("Scramble attempt log");
      const renderedRows = logCard.querySelectorAll(
        "tbody tr[data-row-index]",
      );
      expect(renderedRows.length).toBeGreaterThan(0);
      expect(renderedRows.length).toBeLessThan(60);

      await user.click(
        within(logCard).getByRole("button", { name: "Export CSV" }),
      );
      expect(createObjectURL).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      const anchor = clickSpy.mock.instances[0] as unknown as HTMLAnchorElement;
      expect(anchor.download).toBe("scramble-attempts.csv");

      const firstRow = renderedRows[0] as HTMLElement;
      await user.click(firstRow);
      const dialog = await screen.findByRole("dialog");
      expect(
        within(dialog).getByText("Scramble attempt details"),
      ).toBeTruthy();
      expect(
        within(dialog).getByText(/read-only from Statistics/),
      ).toBeTruthy();
      expect(within(dialog).getByText("AB")).toBeTruthy();
      expect(within(dialog).getByText("EF")).toBeTruthy();
      expect(within(dialog).getByText(/Wrong target/)).toBeTruthy();
      expect(within(dialog).getByText("wrong_target")).toBeTruthy();
      expect(within(dialog).getByText(/Missed flip/)).toBeTruthy();
      expect(
        within(dialog).queryByRole("button", { name: "Delete" }),
      ).toBeNull();
      expect(
        within(dialog).getByText("Shown"),
      ).toBeTruthy();

      await user.click(
        within(dialog).getAllByRole("button", { name: "Close" })[0],
      );

      expect(container.querySelectorAll("table").length).toBeGreaterThan(0);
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

  it("compares against compare attempts and scopes current attempts to the primary window", () => {
    const primaryWindow = { start: now - 10 * MINUTE, end: now };
    const compareWindow = { start: now - 20 * MINUTE, end: now - 11 * MINUTE };
    const currentAttempts = [
      attempt({ timestamp: now - 9 * MINUTE, valid: true }),
      attempt({
        timestamp: now - 8 * MINUTE,
        valid: false,
        errorTypes: ["wrong_target"],
      }),
    ];
    const baselineAttempts = Array.from({ length: 4 }, (_, index) =>
      attempt({ timestamp: now - (19 - index) * MINUTE, valid: true }),
    );

    renderScrambleTab(
      makeData([...currentAttempts, ...baselineAttempts], {
        primaryWindow,
        compareWindow,
        compareData: {
          label: "Previous period",
          window: compareWindow,
          timerSolves: [],
          algorithmAttempts: [],
          memoReviews: [],
          scrambleAttempts: baselineAttempts,
          cubieAttempts: [],
        },
      }),
    );

    expectMetricValue("Total attempts", "2");
    expectMetricValue("Full-memo accuracy", "50.0%");
    const totalCard = metricCard("Total attempts");
    expect(within(totalCard).getByText("vs 4")).toBeTruthy();
    expect(within(totalCard).getByText("nA=2 vs nB=4")).toBeTruthy();
    expect(
      within(metricCard("Full-memo accuracy")).getByText("vs 100.0%"),
    ).toBeTruthy();
  });

  it("notes that collection compare excludes scramble attempts", () => {
    const attempts = [attempt({ timestamp: now - 5 * MINUTE })];

    renderScrambleTab(
      makeData(attempts, {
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
        /Collection compare does not include scramble attempts because scramble attempts are not linked to a collection/,
      ),
    ).toBeTruthy();
    expect(within(metricCard("Total attempts")).queryByText(/vs/)).toBeNull();
  });
});
