import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Algorithm, Session, Solve } from "@/db/database";
import type { StatsFilterState } from "@/lib/stats/global-filters";
import type { StatsData } from "./stats-data";
import { AlgorithmsTab } from "./AlgorithmsTab";

vi.mock("@/stores/settings-store", () => ({
  useSettingsStore: (
    selector: (state: {
      primaryMethod: "3style";
      cornerBuffer: "C";
      edgeBuffer: "C";
    }) => unknown,
  ) =>
    selector({ primaryMethod: "3style", cornerBuffer: "C", edgeBuffer: "C" }),
}));

const now = new Date(2026, 11, 20, 23, 0, 0).getTime();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

let nextSolveId = 1;

const sessions: Session[] = [
  {
    id: "session-1",
    name: "Morning drills",
    trainerType: "algorithm",
    createdAt: now - 20 * DAY,
    lastUsedAt: now,
  },
  {
    id: "session-2",
    name: "Evening practice",
    trainerType: "algorithm",
    createdAt: now - 19 * DAY,
    lastUsedAt: now,
  },
];

function solve(overrides: Partial<Solve> = {}): Solve {
  return {
    id: nextSolveId++,
    sessionId: "session-1",
    trainerType: "algorithm",
    algorithmId: "alg-a",
    timestamp: now - 2 * HOUR,
    totalTimeMs: 10_000,
    penalty: "none",
    ...overrides,
  };
}

function algorithm(
  id: string,
  overrides: Partial<Algorithm> = {},
): Algorithm {
  const result: Algorithm = {
    id,
    method: "3style",
    pieceType: "edge",
    buffer: "C",
    target: "AB",
    algorithm: "R U R' U'",
    status: "learning",
    ...overrides,
  };
  if (
    (result.verificationStatus === "valid" ||
      result.verificationStatus === "invalid") &&
    result.verifiedAlgorithm === undefined
  ) {
    result.verifiedAlgorithm = result.algorithm;
  }
  return result;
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
    tab: "algorithms",
    range: "all",
    compareEnabled: false,
    compareMode: "previous",
    verifiedOnly: false,
    includePreReset: false,
    ...overrides,
  };
}

function ControlledAlgorithmsTab({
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
      <AlgorithmsTab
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

function perfStatBlock(card: HTMLElement, label: string): HTMLElement {
  const labelNode = within(card).getByText(label);
  const block = labelNode.closest("div.rounded-lg");
  if (!(block instanceof HTMLElement)) {
    throw new Error(`Could not find stat block for ${label}`);
  }
  return block;
}

function perfStatValue(card: HTMLElement, label: string): string | null {
  return (
    perfStatBlock(card, label).querySelector("div.text-lg")?.textContent ?? null
  );
}

function normalizeText(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

function tableHeaders(table: HTMLElement): string[] {
  return within(table)
    .getAllByRole("columnheader")
    .map((header) => normalizeText(header.textContent));
}

function bodyRows(table: HTMLElement): HTMLElement[] {
  return within(table)
    .getAllByRole("row")
    .slice(1)
    .filter((row): row is HTMLElement => row instanceof HTMLElement);
}

function bodyRowContaining(table: HTMLElement, text: string): HTMLElement {
  const row = bodyRows(table).find((candidate) =>
    (candidate.textContent ?? "").includes(text),
  );
  if (!row) throw new Error(`No row containing ${text}`);
  return row;
}

function tableCell(table: HTMLElement, rowText: string, header: string): string {
  const index = tableHeaders(table).indexOf(header);
  if (index < 0) throw new Error(`No column header ${header}`);
  const row = bodyRowContaining(table, rowText);
  const cells = within(row).getAllByRole("cell");
  return normalizeText(cells[index]?.textContent ?? "");
}

function topBarText(): string {
  const topBar = screen.getByText("Global filters").closest("div.rounded-lg");
  if (!(topBar instanceof HTMLElement)) throw new Error("No global filter bar");
  return normalizeText(topBar.textContent);
}

async function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === "function") return blob.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

async function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

function mockCsvDownload() {
  let capturedBlob: Blob | null = null;
  const createObjectURL = vi.fn((blob: Blob) => {
    capturedBlob = blob;
    return "blob:stats-csv";
  });
  const revokeObjectURL = vi.fn();
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  const clickSpy = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});
  return {
    createObjectURL,
    revokeObjectURL,
    clickSpy,
    getBlob: () => capturedBlob,
    restore: () => {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      clickSpy.mockRestore();
    },
  };
}

function coverageData(): StatsData {
  return makeData({
    algorithms: [
      algorithm("alg-edge-mastered", {
        target: "AB",
        pieceType: "edge",
        buffer: "C",
        status: "mastered",
        nextReviewAt: now - DAY,
        verificationStatus: "valid",
      }),
      algorithm("alg-edge-invalid", {
        target: "AB",
        pieceType: "edge",
        buffer: "C",
        status: "learning",
        algorithm: "R U R'",
        nextReviewAt: now + 3 * DAY,
        verificationStatus: "invalid",
      }),
      algorithm("alg-corner-unverified", {
        target: "AD",
        pieceType: "corner",
        buffer: "C",
        status: "reviewing",
        algorithm: "U R U' R'",
      }),
      algorithm("alg-op", {
        method: "op",
        target: "B",
        pieceType: "edge",
        buffer: "A",
        status: "new",
        algorithm: "R U R'",
      }),
    ],
  });
}

function verifiedOnlyData(): StatsData {
  const algorithms = [
    algorithm("alg-valid-edge", {
      target: "AB",
      pieceType: "edge",
      buffer: "C",
      algorithm: "R U R'",
      status: "learning",
      verificationStatus: "valid",
    }),
    algorithm("alg-invalid-edge", {
      target: "AC",
      pieceType: "edge",
      buffer: "C",
      algorithm: "U R U'",
      status: "learning",
      verificationStatus: "invalid",
    }),
    algorithm("alg-unverified-corner", {
      target: "AD",
      pieceType: "corner",
      buffer: "C",
      algorithm: "F R F'",
      status: "learning",
    }),
    algorithm("alg-op-edge", {
      method: "op",
      target: "B",
      pieceType: "edge",
      buffer: "A",
      algorithm: "L B L'",
      status: "learning",
    }),
    algorithm("alg-valid-corner", {
      target: "AF",
      pieceType: "corner",
      buffer: "C",
      algorithm: "D R D'",
      status: "learning",
      verificationStatus: "valid",
    }),
  ];
  const attempts = [
    solve({
      id: 1,
      algorithmId: "alg-valid-edge",
      timestamp: now - 5 * HOUR,
      totalTimeMs: 10_000,
      outcome: "success",
    }),
    solve({
      id: 2,
      algorithmId: "alg-invalid-edge",
      timestamp: now - 4 * HOUR,
      totalTimeMs: 11_000,
      outcome: "success",
    }),
    solve({
      id: 3,
      algorithmId: "alg-unverified-corner",
      timestamp: now - 3 * HOUR,
      totalTimeMs: 12_000,
      outcome: "success",
    }),
    solve({
      id: 4,
      algorithmId: "alg-op-edge",
      timestamp: now - 2 * HOUR,
      totalTimeMs: 13_000,
      outcome: "success",
    }),
    solve({
      id: 5,
      algorithmId: "alg-valid-corner",
      timestamp: now - 1 * HOUR,
      totalTimeMs: 14_000,
      outcome: "success",
    }),
  ];
  return makeData({ algorithms, algorithmAttempts: attempts });
}

function scopeData(): StatsData {
  const algorithms = [
    algorithm("alg-edge", {
      target: "AB",
      pieceType: "edge",
      buffer: "C",
      algorithm: "R U R'",
      status: "learning",
      verificationStatus: "valid",
    }),
    algorithm("alg-corner", {
      target: "AD",
      pieceType: "corner",
      buffer: "C",
      algorithm: "U R U'",
      status: "learning",
      verificationStatus: "valid",
    }),
    algorithm("alg-op", {
      method: "op",
      target: "B",
      pieceType: "edge",
      buffer: "A",
      algorithm: "F R F'",
      status: "learning",
    }),
  ];
  const attempts = [
    solve({
      id: 1,
      algorithmId: "alg-edge",
      timestamp: now - 40 * DAY,
      totalTimeMs: 11_000,
      algorithmSnapshot: "OLD RANGE",
      outcome: "success",
    }),
    solve({
      id: 2,
      algorithmId: "alg-edge",
      timestamp: now - 2 * HOUR,
      totalTimeMs: 10_000,
      outcome: "success",
    }),
    solve({
      id: 3,
      algorithmId: "alg-corner",
      timestamp: now - 1 * HOUR,
      totalTimeMs: 12_000,
      outcome: "success",
    }),
    solve({
      id: 4,
      algorithmId: "alg-op",
      timestamp: now - 3 * HOUR,
      totalTimeMs: 13_000,
      outcome: "success",
    }),
  ];
  return makeData({ algorithms, algorithmAttempts: attempts });
}

function performanceData(): StatsData {
  const algorithms = [
    algorithm("alg-perf", {
      target: "AB",
      pieceType: "edge",
      buffer: "C",
      algorithm: "R U R' U'",
      status: "learning",
      verificationStatus: "valid",
    }),
  ];
  const unassisted = Array.from({ length: 20 }, (_, index) =>
    solve({
      id: index + 1,
      algorithmId: "alg-perf",
      timestamp: now - (23 - index) * HOUR,
      totalTimeMs: index < 10 ? 9_000 : 11_000,
      outcome: "success",
      intervalBefore: 0,
      hintUsed: false,
    }),
  );
  const hinted = Array.from({ length: 3 }, (_, index) =>
    solve({
      id: 100 + index,
      algorithmId: "alg-perf",
      timestamp: now - (3 - index) * HOUR,
      totalTimeMs: 20_000 + index * 2_000,
      outcome: "revealed",
      hintUsed: true,
      intervalBefore: 0,
    }),
  );
  return makeData({
    algorithms,
    algorithmAttempts: [...unassisted, ...hinted],
  });
}

function legacyPerformanceData(): StatsData {
  const algorithms = [
    algorithm("alg-legacy", {
      target: "AB",
      pieceType: "edge",
      buffer: "C",
      algorithm: "R U R' U'",
      status: "learning",
      verificationStatus: "valid",
    }),
  ];
  const attempts = [8_000, 9_000, 10_000, 11_000, 12_000].map(
    (totalTimeMs, index) =>
      solve({
        id: index + 1,
        algorithmId: "alg-legacy",
        timestamp: now - (5 - index) * HOUR,
        totalTimeMs,
      }),
  );
  return makeData({ algorithms, algorithmAttempts: attempts });
}

function missingIntervalData(): StatsData {
  const algorithms = [
    algorithm("alg-missing-interval", {
      target: "AB",
      pieceType: "edge",
      buffer: "C",
      algorithm: "R U R'",
      status: "learning",
      verificationStatus: "valid",
    }),
  ];
  return makeData({
    algorithms,
    algorithmAttempts: [
      solve({
        id: 1,
        algorithmId: "alg-missing-interval",
        timestamp: now - HOUR,
        totalTimeMs: 10_000,
        outcome: "success",
      }),
    ],
  });
}

function retentionData(count: number): StatsData {
  const algorithms = [
    algorithm("alg-retention", {
      target: "AB",
      pieceType: "edge",
      buffer: "C",
      algorithm: "R U R'",
      status: "learning",
      verificationStatus: "valid",
    }),
  ];
  const failIndices = new Set([0, 5, 10, 15, 20, 25]);
  const attempts = Array.from({ length: count }, (_, index) =>
    solve({
      id: index + 1,
      algorithmId: "alg-retention",
      timestamp: now - (count - index) * HOUR,
      totalTimeMs: 10_000,
      outcome: failIndices.has(index) ? "fail" : "success",
      intervalBefore: 2,
    }),
  );
  return makeData({ algorithms, algorithmAttempts: attempts });
}

function weakSpotsData(): StatsData {
  const algorithms = [
    algorithm("alg-stalled", {
      target: "AD",
      pieceType: "edge",
      buffer: "C",
      algorithm: "R U R'",
      status: "learning",
      verificationStatus: "valid",
    }),
    algorithm("alg weak", {
      target: "AB",
      pieceType: "corner",
      buffer: "C",
      algorithm: "U R U' R'",
      status: "learning",
    }),
  ];
  const stalledAttempts = [
    10_000, 11_000, 12_000, 13_000, 14_000, 15_000, 16_000, 17_000,
  ].map((totalTimeMs, index) =>
    solve({
      id: index + 1,
      algorithmId: "alg-stalled",
      timestamp: now - (11 - index) * HOUR,
      totalTimeMs,
      outcome: "success",
      hintUsed: false,
    }),
  );
  const weakAttempts = [20_000, 21_000, 22_000].map((totalTimeMs, index) =>
    solve({
      id: 100 + index,
      algorithmId: "alg weak",
      timestamp: now - (3 - index) * HOUR,
      totalTimeMs,
      outcome: "revealed",
      hintUsed: true,
    }),
  );
  return makeData({
    algorithms,
    algorithmAttempts: [...stalledAttempts, ...weakAttempts],
  });
}

function logData(): StatsData {
  const algorithms = [
    algorithm("alg-snap", {
      target: "AB",
      pieceType: "edge",
      buffer: "C",
      algorithm: "CURRENT SNAP",
      status: "learning",
      verificationStatus: "valid",
    }),
    algorithm("alg-current", {
      target: "AD",
      pieceType: "corner",
      buffer: "C",
      algorithm: "CURRENT ONLY",
      status: "reviewing",
      verificationStatus: "valid",
    }),
    algorithm("alg-legacy", {
      target: "AE",
      pieceType: "edge",
      buffer: "C",
      algorithm: "LEGACY ALG",
      status: "mastered",
      verificationStatus: "valid",
    }),
    algorithm("alg-dnf", {
      target: "AF",
      pieceType: "edge",
      buffer: "C",
      algorithm: "DNF ALG",
      status: "learning",
      verificationStatus: "invalid",
    }),
    algorithm("alg-hint", {
      target: "AG",
      pieceType: "corner",
      buffer: "C",
      algorithm: "HINT ALG",
      status: "new",
    }),
    algorithm("alg-op", {
      method: "op",
      target: "B",
      pieceType: "edge",
      buffer: "A",
      algorithm: "OP ALG",
      status: "new",
    }),
  ];
  const attempts = [
    solve({
      id: 1,
      algorithmId: "alg-snap",
      algorithmSnapshot: "OLD SNAP",
      sessionId: "session-1",
      timestamp: now - 7 * HOUR,
      totalTimeMs: 4_000,
      hintUsed: true,
      outcome: "revealed",
      intervalBefore: 2,
    }),
    solve({
      id: 2,
      algorithmId: "alg-current",
      sessionId: "session-1",
      timestamp: now - 6 * HOUR,
      totalTimeMs: 5_000,
      outcome: "success",
    }),
    solve({
      id: 3,
      algorithmId: "alg-legacy",
      sessionId: "session-2",
      timestamp: now - 5 * HOUR,
      totalTimeMs: 7_000,
    }),
    solve({
      id: 4,
      algorithmId: "alg-dnf",
      sessionId: "session-2",
      timestamp: now - 4 * HOUR,
      totalTimeMs: 8_000,
      penalty: "DNF",
      outcome: "fail",
    }),
    solve({
      id: 5,
      algorithmId: "alg-gone",
      sessionId: "ghost-session",
      timestamp: now - 3 * HOUR,
      totalTimeMs: 6_000,
    }),
    solve({
      id: 6,
      algorithmId: "alg-hint",
      sessionId: "session-1",
      timestamp: now - 2 * HOUR,
      totalTimeMs: 0,
      hintUsed: true,
      outcome: "revealed",
    }),
    solve({
      id: 7,
      algorithmId: "alg-op",
      sessionId: "session-2",
      timestamp: now - 1 * HOUR,
      totalTimeMs: 9_000,
      outcome: "success",
    }),
  ];
  return makeData({
    algorithms,
    algorithmAttempts: attempts,
    sessions,
  });
}

function bulkLogData(count = 60): StatsData {
  const algorithms = [
    algorithm("alg-bulk", {
      target: "AB",
      pieceType: "edge",
      buffer: "C",
      algorithm: "BULK ALG",
      status: "learning",
      verificationStatus: "valid",
    }),
  ];
  const attempts = Array.from({ length: count }, (_, index) =>
    solve({
      id: index + 1,
      algorithmId: "alg-bulk",
      algorithmSnapshot: `SNAP ${String(index + 1).padStart(2, "0")}`,
      timestamp: now - (count - index) * MINUTE,
      totalTimeMs: 10_000 + index * 10,
      outcome: "success",
    }),
  );
  return makeData({ algorithms, algorithmAttempts: attempts });
}

describe("AlgorithmsTab", () => {
  beforeEach(() => {
    nextSolveId = 1;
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

  it("renders the empty state only when algorithms and attempts are both empty", () => {
    const { unmount } = render(
      <ControlledAlgorithmsTab data={makeData()} />,
    );
    expect(screen.getByText("No algorithm data yet")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Open algorithm trainer" })
        .getAttribute("href"),
    ).toBe("/algorithms/train");
    unmount();

    render(
      <ControlledAlgorithmsTab
        data={makeData({
          algorithmAttempts: [
            solve({
              id: 1,
              algorithmId: "alg-only-attempt",
              timestamp: now - HOUR,
            }),
          ],
        })}
      />,
    );
    expect(screen.queryByText("No algorithm data yet")).toBeNull();
    expect(screen.getByRole("tab", { name: "Coverage" })).toBeTruthy();
    expect(metricValue("Algorithms")).toBe("0");
  });

  it("defaults to Coverage, exposes four sub-tabs, and syncs filter callbacks", async () => {
    const user = userEvent.setup();
    const onFiltersChange = vi.fn();
    render(
      <ControlledAlgorithmsTab
        data={coverageData()}
        onFiltersChange={onFiltersChange}
      />,
    );

    const tablist = screen.getByRole("tablist", { name: "Algorithm views" });
    for (const label of ["Coverage", "Performance", "Weak spots", "Log"]) {
      expect(within(tablist).getByRole("tab", { name: label })).toBeTruthy();
    }
    expect(
      screen.getByRole("tab", { name: "Coverage" }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByText("Coverage matrix")).toBeTruthy();

    const topBar = topBarText();
    expect(topBar).toContain("Global filters");
    expect(topBar).toContain("Method: All methods");
    expect(topBar).toContain("Piece: All pieces");
    expect(topBar).toContain("Verified only");
    expect(
      screen
        .getByRole("switch", { name: "Verified only" })
        .getAttribute("data-state"),
    ).toBe("unchecked");

    await user.click(screen.getByRole("tab", { name: "Performance" }));
    expect(onFiltersChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ tab: "algorithms", subTab: "performance" }),
    );
    expect(
      screen
        .getByRole("tab", { name: "Performance" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByText("Unassisted vs hinted")).toBeTruthy();
  });

  it.each([
    ["matrix", "Coverage"],
    ["perf", "Performance"],
    ["weaknesses", "Weak spots"],
    ["attempts", "Log"],
    ["not-a-subtab", "Coverage"],
  ])("normalizes the sub-tab alias %s to %s", (alias, expectedTab) => {
    render(
      <ControlledAlgorithmsTab
        data={coverageData()}
        initialFilters={makeFilters({ subTab: alias })}
      />,
    );

    expect(
      screen.getByRole("tab", { name: expectedTab }).getAttribute("aria-selected"),
    ).toBe("true");
  });

  it("summarizes coverage, verification, SRS maturity, and expandable uncovered targets", async () => {
    const user = userEvent.setup();
    render(<ControlledAlgorithmsTab data={coverageData()} />);

    expect(metricValue("Algorithms")).toBe("4");
    expect(metricValue("Learned algorithms")).toBe("3");
    expect(metricValue("Mastered algorithms")).toBe("1");
    expect(metricValue("Verified valid")).toBe("1");
    expect(metricValue("Invalid algorithms")).toBe("1");
    expect(metricValue("Uncovered targets")).toBe("837");

    const verificationList = screen.getByRole("list", {
      name: "Algorithm verification breakdown",
    });
    for (const label of ["Verified", "Invalid", "Unverified", "Unsupported"]) {
      expect(within(verificationList).getByText(label)).toBeTruthy();
    }
    expect(within(verificationList).getAllByRole("listitem")).toHaveLength(4);

    const maturityList = screen.getByRole("list", {
      name: "Algorithm SRS status breakdown",
    });
    for (const label of ["New", "Learning", "Reviewing", "Mastered"]) {
      expect(within(maturityList).getByText(label)).toBeTruthy();
    }
    expect(screen.getByText("Due now: 1")).toBeTruthy();
    expect(screen.getByText("Due within 7 days: 2")).toBeTruthy();
    expect(screen.getByText("Mastered rate: 25.0%")).toBeTruthy();

    const edgeGroup = document.querySelector<HTMLElement>(
      '[data-coverage-group="3style:edge:C"]',
    );
    const cornerGroup = document.querySelector<HTMLElement>(
      '[data-coverage-group="3style:corner:C"]',
    );
    const opGroup = document.querySelector<HTMLElement>(
      '[data-coverage-group="op:edge:A"]',
    );
    expect(edgeGroup).toBeTruthy();
    expect(cornerGroup).toBeTruthy();
    expect(opGroup).toBeTruthy();

    const edgeText = normalizeText(edgeGroup?.textContent);
    expect(edgeText).toContain("3-Style · Edges · Buffer C");
    expect(edgeText).toContain("1 / 440 covered");
    expect(edgeText).toContain("0.2%");
    expect(edgeText).toContain("2 present · 439 uncovered");

    const cornerText = normalizeText(cornerGroup?.textContent);
    expect(cornerText).toContain("3-Style · Corners · Buffer C");
    expect(cornerText).toContain("1 / 378 covered");
    expect(cornerText).toContain("0.3%");
    expect(cornerText).toContain("1 present · 377 uncovered");

    const opText = normalizeText(opGroup?.textContent);
    expect(opText).toContain("Old Pochmann · Edges · Buffer A");
    expect(opText).toContain("1 / 22 covered");
    expect(opText).toContain("4.5%");
    expect(opText).toContain("1 present · 21 uncovered");

    const opButton = within(opGroup as HTMLElement).getByRole("button");
    expect(opButton.getAttribute("aria-expanded")).toBe("false");
    await user.click(opButton);
    expect(opButton.getAttribute("aria-expanded")).toBe("true");
    expect(
      within(opGroup as HTMLElement).getByText("Uncovered valid targets"),
    ).toBeTruthy();
    expect(
      within(opGroup as HTMLElement).getByText("Expected"),
    ).toBeTruthy();

    const uncoveredLinks = within(opGroup as HTMLElement).getAllByRole("link");
    expect(uncoveredLinks).toHaveLength(21);
    for (const link of uncoveredLinks) {
      expect(link.getAttribute("href")).toBe("/algorithms");
      expect(link.getAttribute("title")).toMatch(/^Add .+ in the algorithm reference$/);
    }

    await user.click(opButton);
    expect(opButton.getAttribute("aria-expanded")).toBe("false");
    expect(within(opGroup as HTMLElement).queryByRole("link")).toBeNull();
  });

  it("persists Verified only across sub-tabs while keeping unsupported methods visible", async () => {
    const user = userEvent.setup();
    render(<ControlledAlgorithmsTab data={verifiedOnlyData()} />);

    expect(metricValue("Algorithms")).toBe("5");
    expect(metricValue("Invalid algorithms")).toBe("1");

    const verifiedSwitch = screen.getByRole("switch", {
      name: "Verified only",
    });
    await user.click(verifiedSwitch);
    expect(verifiedSwitch.getAttribute("data-state")).toBe("checked");
    expect(metricValue("Algorithms")).toBe("3");
    expect(metricValue("Invalid algorithms")).toBe("0");

    const verificationList = screen.getByRole("list", {
      name: "Algorithm verification breakdown",
    });
    expect(within(verificationList).getByText("Unsupported")).toBeTruthy();

    await user.click(screen.getByRole("tab", { name: "Performance" }));
    const performanceCard = cardByTitle("Algorithm performance");
    const performanceTable = within(performanceCard).getByRole("table");
    expect(within(performanceCard).getByText("3 entries")).toBeTruthy();
    expect(bodyRows(performanceTable)).toHaveLength(3);
    expect(tableCell(performanceTable, "R U R'", "Verification")).toBe(
      "Verified",
    );
    expect(tableCell(performanceTable, "L B L'", "Method")).toBe(
      "Old Pochmann",
    );
    expect(tableCell(performanceTable, "L B L'", "Verification")).toBe(
      "Unsupported",
    );
    expect(
      bodyRows(performanceTable).some((row) =>
        normalizeText(row.textContent).includes("U R U'"),
      ),
    ).toBe(false);
    expect(
      bodyRows(performanceTable).some((row) =>
        normalizeText(row.textContent).includes("F R F'"),
      ),
    ).toBe(false);

    await user.click(screen.getByRole("tab", { name: "Log" }));
    expect(
      screen
        .getByRole("switch", { name: "Verified only" })
        .getAttribute("data-state"),
    ).toBe("checked");
    const logCard = cardByTitle("Attempt log");
    const logTable = within(logCard).getByRole("table");
    expect(within(logCard).getByText("3 entries")).toBeTruthy();
    expect(bodyRows(logTable)).toHaveLength(3);
    expect(within(logTable).getByText("L B L'")).toBeTruthy();
    expect(within(logTable).queryByText("U R U'")).toBeNull();
    expect(within(logTable).queryByText("F R F'")).toBeNull();

    await user.click(screen.getByRole("switch", { name: "Verified only" }));
    expect(
      screen
        .getByRole("switch", { name: "Verified only" })
        .getAttribute("data-state"),
    ).toBe("unchecked");
    expect(within(logCard).getByText("5 entries")).toBeTruthy();
    expect(bodyRows(logTable)).toHaveLength(5);
    expect(within(logTable).getByText("U R U'")).toBeTruthy();
    expect(within(logTable).getByText("F R F'")).toBeTruthy();
  });

  it("shows global method and piece summaries and filters algorithms and attempts", async () => {
    const user = userEvent.setup();
    render(
      <ControlledAlgorithmsTab
        data={scopeData()}
        initialFilters={makeFilters({ method: "3style", pieceType: "edge" })}
      />,
    );

    const topBar = topBarText();
    expect(topBar).toContain("Method: 3-Style");
    expect(topBar).toContain("Piece: Edges");
    expect(metricValue("Algorithms")).toBe("1");
    expect(metricValue("Learned algorithms")).toBe("1");
    expect(metricValue("Uncovered targets")).toBe("817");

    await user.click(screen.getByRole("tab", { name: "Log" }));
    const logCard = cardByTitle("Attempt log");
    const logTable = within(logCard).getByRole("table");
    expect(within(logCard).getByText("2 entries")).toBeTruthy();
    expect(bodyRows(logTable)).toHaveLength(2);
    expect(within(logTable).getByText("OLD RANGE")).toBeTruthy();
    expect(within(logTable).queryByText("U R U'")).toBeNull();
    expect(within(logTable).queryByText("F R F'")).toBeNull();
  });

  it("applies the active range and primaryWindow override to algorithm attempts", () => {
    const { unmount } = render(
      <ControlledAlgorithmsTab
        data={scopeData()}
        initialFilters={makeFilters({ range: "7d", subTab: "log" })}
      />,
    );
    expect(screen.getByText("3 entries")).toBeTruthy();
    expect(screen.queryByText("OLD RANGE")).toBeNull();
    unmount();

    render(
      <ControlledAlgorithmsTab
        data={{
          ...scopeData(),
          primaryWindow: { start: now - 2 * HOUR, end: now },
        }}
        initialFilters={makeFilters({ range: "all", subTab: "log" })}
      />,
    );
    expect(screen.getByText("2 entries")).toBeTruthy();
    expect(screen.queryByText("OLD RANGE")).toBeNull();
  });

  it("renders V2 unassisted performance cards, capture guards, comparison, and algorithm tables", () => {
    render(
      <ControlledAlgorithmsTab
        data={performanceData()}
        initialFilters={makeFilters({ subTab: "performance" })}
      />,
    );

    expect(metricValue("Unassisted median")).toBe("10.00s");
    expect(metricValue("Unassisted p90")).toBe("11.00s");
    expect(metricValue("Unassisted best")).toBe("9.00s");
    expect(metricValue("Unassisted CV")).toBe("10.0%");
    expect(screen.queryByText(/\bclean\b/i)).toBeNull();

    const summaryCard = cardByTitle("Unassisted vs hinted");
    const summaryBlocks: Array<[string, string, string]> = [
      ["Unassisted attempts", "20", "87.0% of attempts"],
      ["Unassisted median", "10.00s", "p90 11.00s · CV 10.0%"],
      ["Unassisted best", "9.00s", "Hint rate 13.0%"],
      ["Hinted attempts", "3", "Hint revealed before answering"],
      ["Hinted median", "22.00s", "Median duration of hinted attempts"],
      ["All attempts median", "11.00s", "All p90 18.20s · CV 36.2%"],
    ];
    for (const [label, value, hint] of summaryBlocks) {
      expect(perfStatValue(summaryCard, label)).toBe(value);
      expect(
        normalizeText(perfStatBlock(summaryCard, label).textContent),
      ).toContain(hint);
    }

    const retentionCard = cardByTitle("True retention & lapses");
    expect(perfStatValue(retentionCard, "True retention")).toBe("87.0%");
    expect(
      normalizeText(
        perfStatBlock(retentionCard, "True retention").textContent,
      ),
    ).toContain("20 pass · 0 fail · 3 revealed");
    expect(perfStatValue(retentionCard, "Lapse rate")).toBe("--");
    expect(
      normalizeText(perfStatBlock(retentionCard, "Lapse rate").textContent),
    ).toContain("No learned-interval opportunities yet");
    expect(perfStatValue(retentionCard, "Recovery rate")).toBe("0.0%");
    expect(
      normalizeText(perfStatBlock(retentionCard, "Recovery rate").textContent),
    ).toContain("0 of 2 recovered after a lapse");
    expect(
      within(retentionCard).queryByText("Not captured on older attempts"),
    ).toBeNull();

    const speedCard = cardByTitle("Speed distribution");
    expect(
      within(speedCard).getByRole("img", {
        name: "Algorithm speed distribution histogram",
      }),
    ).toBeTruthy();
    const moveCard = cardByTitle("Move count vs time per move");
    expect(
      within(moveCard).getByRole("img", {
        name: "Move count versus time per move scatter",
      }),
    ).toBeTruthy();

    const comparisonCard = cardByTitle(
      "Method, buffer & piece comparison",
    );
    const comparisonTable = within(comparisonCard).getByRole("table");
    expect(tableCell(comparisonTable, "3-Style", "Piece")).toBe("Edges");
    expect(tableCell(comparisonTable, "3-Style", "Buffer")).toBe("C");
    expect(tableCell(comparisonTable, "3-Style", "Attempts")).toBe("23");
    expect(tableCell(comparisonTable, "3-Style", "Unassisted")).toBe("20");
    expect(tableCell(comparisonTable, "3-Style", "Hinted")).toBe("3");
    expect(tableCell(comparisonTable, "3-Style", "Hint rate")).toBe("13.0%");
    expect(tableCell(comparisonTable, "3-Style", "Median")).toBe("11.00s");
    expect(tableCell(comparisonTable, "3-Style", "p90")).toBe("18.20s");
    expect(tableCell(comparisonTable, "3-Style", "CV")).toBe("36.2%");
    expect(tableCell(comparisonTable, "3-Style", "Best")).toBe("9.00s");

    const performanceCard = cardByTitle("Algorithm performance");
    const performanceTable = within(performanceCard).getByRole("table");
    const rowText = "R U R' U'";
    const expectedPerformanceCells: Record<string, string> = {
      Verification: "Verified",
      Method: "3-Style",
      Piece: "Edges",
      Buffer: "C",
      Status: "Learning",
      Attempts: "23",
      Unassisted: "20",
      "Unassisted median": "10.00s",
      "Hinted median": "22.00s",
      p90: "11.00s",
      CV: "10.0%",
      Moves: "4",
      "Time / move": "2.50s",
      "Since PB": "19",
      "Trend slope": "0.00s",
      Stalled: "Stalled",
      "Weak score": "16.7",
      "Captured pass": "87.0%",
    };
    for (const [header, expected] of Object.entries(
      expectedPerformanceCells,
    )) {
      expect(tableCell(performanceTable, rowText, header)).toBe(expected);
    }

    const intervalCard = cardByTitle("Retention by interval");
    expect(
      within(intervalCard).getByText(
        "No interval bucket has reached 30 captured attempts yet.",
      ),
    ).toBeTruthy();
    expect(
      within(intervalCard).getAllByText(
        "Need ≥ 30 captured attempts (n=23).",
      ),
    ).toHaveLength(2);
    expect(
      within(intervalCard).getAllByText(
        "Need ≥ 30 captured attempts (n=0).",
      ),
    ).toHaveLength(4);
    expect(
      within(intervalCard).queryByRole("img", {
        name: "Algorithm retention by interval",
      }),
    ).toBeNull();
    const newBucket = intervalCard.querySelector<HTMLElement>(
      '[data-bucket="new"]',
    );
    expect(newBucket).toBeTruthy();
    expect(normalizeText(newBucket?.textContent)).toContain("New (0d)");
    expect(normalizeText(newBucket?.textContent)).toContain("Collecting data");
    expect(normalizeText(newBucket?.textContent)).toContain(
      "Need ≥ 30 captured attempts (n=23).",
    );
    for (const key of ["new", "lt1d", "1-6d", "7-20d", "21d+"]) {
      expect(intervalCard.querySelector(`[data-bucket="${key}"]`)).toBeTruthy();
    }
  });

  it("never fabricates retention or DNF metrics for legacy attempts without captured outcomes", () => {
    render(
      <ControlledAlgorithmsTab
        data={legacyPerformanceData()}
        initialFilters={makeFilters({ subTab: "performance" })}
      />,
    );

    expect(metricValue("Unassisted median")).toBe("10.00s");
    expect(metricValue("Unassisted p90")).toBe("--");
    expect(metricValue("Unassisted best")).toBe("8.00s");
    expect(metricValue("Unassisted CV")).toBe("14.1%");

    const summaryCard = cardByTitle("Unassisted vs hinted");
    expect(perfStatValue(summaryCard, "Unassisted attempts")).toBe("5");
    expect(
      normalizeText(
        perfStatBlock(summaryCard, "Unassisted median").textContent,
      ),
    ).toContain("p90 -- · CV 14.1%");
    expect(
      normalizeText(
        perfStatBlock(summaryCard, "All attempts median").textContent,
      ),
    ).toContain("All p90 -- · CV 14.1%");

    const retentionCard = cardByTitle("True retention & lapses");
    expect(
      within(retentionCard).getByText(
        "No captured outcomes yet; pass/fail retention is unavailable.",
      ),
    ).toBeTruthy();
    expect(perfStatValue(retentionCard, "True retention")).toBe("--");
    expect(
      normalizeText(
        perfStatBlock(retentionCard, "True retention").textContent,
      ),
    ).toContain("Not captured on older attempts");
    expect(perfStatValue(retentionCard, "Lapse rate")).toBe("--");
    expect(perfStatValue(retentionCard, "Recovery rate")).toBe("--");
    expect(
      within(retentionCard).getAllByText("Not captured on older attempts"),
    ).toHaveLength(2);
    expect(retentionCard.textContent ?? "").not.toContain("%");

    const performanceCard = cardByTitle("Algorithm performance");
    const performanceTable = within(performanceCard).getByRole("table");
    expect(
      tableCell(performanceTable, "R U R' U'", "Captured pass"),
    ).toBe("--");

    const intervalCard = cardByTitle("Retention by interval");
    expect(
      within(intervalCard).getByText(
        "No captured attempts yet (need ≥ 30).",
      ),
    ).toBeTruthy();
    expect(
      within(intervalCard).getAllByText(
        "Need ≥ 30 captured attempts (n=0).",
      ),
    ).toHaveLength(5);
    expect(
      within(intervalCard).getAllByText("Collecting data"),
    ).toHaveLength(6);
    expect(
      within(intervalCard).getAllByText("Not captured on older attempts"),
    ).toHaveLength(1);
    expect(
      within(intervalCard).queryByRole("img", {
        name: "Algorithm retention by interval",
      }),
    ).toBeNull();
    expect(
      within(intervalCard).queryByText(
        "No interval bucket has reached 30 captured attempts yet.",
      ),
    ).toBeNull();
    expect(intervalCard.textContent ?? "").not.toContain("%");
  });

  it("reports captured true retention while guarding missing interval capture", () => {
    render(
      <ControlledAlgorithmsTab
        data={missingIntervalData()}
        initialFilters={makeFilters({ subTab: "performance" })}
      />,
    );

    const retentionCard = cardByTitle("True retention & lapses");
    expect(perfStatValue(retentionCard, "True retention")).toBe("100.0%");
    expect(
      normalizeText(
        perfStatBlock(retentionCard, "True retention").textContent,
      ),
    ).toContain("1 pass · 0 fail · 0 revealed");
    expect(perfStatValue(retentionCard, "Lapse rate")).toBe("--");
    expect(perfStatValue(retentionCard, "Recovery rate")).toBe("--");
    expect(
      within(retentionCard).getAllByText("Not captured on older attempts"),
    ).toHaveLength(1);
    expect(
      within(retentionCard).queryByText(/No captured outcomes yet/),
    ).toBeNull();

    const intervalCard = cardByTitle("Retention by interval");
    expect(
      within(intervalCard).getByText(
        "No captured attempts yet (need ≥ 30).",
      ),
    ).toBeTruthy();
    expect(
      within(intervalCard).getAllByText("Not captured on older attempts"),
    ).toHaveLength(1);
    expect(
      within(intervalCard).queryByRole("img", {
        name: "Algorithm retention by interval",
      }),
    ).toBeNull();
  });

  it("shows captured interval buckets and adherence rates once a bucket reaches 30 attempts", () => {
    render(
      <ControlledAlgorithmsTab
        data={retentionData(30)}
        initialFilters={makeFilters({ subTab: "performance" })}
      />,
    );

    const retentionCard = cardByTitle("True retention & lapses");
    expect(perfStatValue(retentionCard, "True retention")).toBe("80.0%");
    expect(
      normalizeText(
        perfStatBlock(retentionCard, "True retention").textContent,
      ),
    ).toContain("24 pass · 6 fail · 0 revealed");
    expect(perfStatValue(retentionCard, "Lapse rate")).toBe("20.0%");
    expect(
      normalizeText(perfStatBlock(retentionCard, "Lapse rate").textContent),
    ).toContain("6 lapses / 30 learned-interval opportunities");
    expect(perfStatValue(retentionCard, "Recovery rate")).toBe("100.0%");
    expect(
      normalizeText(perfStatBlock(retentionCard, "Recovery rate").textContent),
    ).toContain("6 of 6 recovered after a lapse");
    expect(
      within(retentionCard).queryByText("Not captured on older attempts"),
    ).toBeNull();

    const intervalCard = cardByTitle("Retention by interval");
    expect(
      within(intervalCard).getByRole("img", {
        name: "Algorithm retention by interval",
      }),
    ).toBeTruthy();
    expect(
      within(intervalCard).queryByText(
        "No interval bucket has reached 30 captured attempts yet.",
      ),
    ).toBeNull();
    const bucket = intervalCard.querySelector<HTMLElement>(
      '[data-bucket="1-6d"]',
    );
    expect(bucket).toBeTruthy();
    expect(normalizeText(bucket?.textContent)).toContain("1–6 days");
    expect(normalizeText(bucket?.textContent)).toContain("80.0%");
    expect(normalizeText(bucket?.textContent)).toContain(
      "24 of 30 success · n=30",
    );
    expect(within(bucket as HTMLElement).queryByText("Collecting data")).toBeNull();
    expect(
      within(intervalCard).getAllByText(
        "Need ≥ 30 captured attempts (n=0).",
      ),
    ).toHaveLength(4);

    const performanceCard = cardByTitle("Algorithm performance");
    const performanceTable = within(performanceCard).getByRole("table");
    expect(
      tableCell(performanceTable, "R U R'", "Captured pass"),
    ).toBe("80.0%");
  });

  it("keeps interval buckets in Collecting data below the 30-attempt threshold", () => {
    render(
      <ControlledAlgorithmsTab
        data={retentionData(29)}
        initialFilters={makeFilters({ subTab: "performance" })}
      />,
    );

    const retentionCard = cardByTitle("True retention & lapses");
    expect(perfStatValue(retentionCard, "True retention")).toBe("79.3%");
    expect(
      normalizeText(
        perfStatBlock(retentionCard, "True retention").textContent,
      ),
    ).toContain("23 pass · 6 fail · 0 revealed");

    const intervalCard = cardByTitle("Retention by interval");
    expect(
      within(intervalCard).getByText(
        "No interval bucket has reached 30 captured attempts yet.",
      ),
    ).toBeTruthy();
    expect(
      within(intervalCard).queryByRole("img", {
        name: "Algorithm retention by interval",
      }),
    ).toBeNull();
    expect(
      within(intervalCard).getAllByText(
        "Need ≥ 30 captured attempts (n=29).",
      ),
    ).toHaveLength(2);
    expect(
      within(intervalCard).getAllByText("Collecting data"),
    ).toHaveLength(6);
    const bucket = intervalCard.querySelector<HTMLElement>(
      '[data-bucket="1-6d"]',
    );
    expect(bucket).toBeTruthy();
    expect(normalizeText(bucket?.textContent)).toContain("Collecting data");
    expect(normalizeText(bucket?.textContent)).toContain(
      "Need ≥ 30 captured attempts (n=29).",
    );
    expect(normalizeText(bucket?.textContent)).not.toContain("79.3%");
    expect(intervalCard.textContent ?? "").not.toContain("%");

    const performanceCard = cardByTitle("Algorithm performance");
    const performanceTable = within(performanceCard).getByRole("table");
    expect(
      tableCell(performanceTable, "R U R'", "Captured pass"),
    ).toBe("79.3%");
  });

  it("renders weak-spot charts, drill links, stalled and ranked tables, and threshold filtering", () => {
    render(
      <ControlledAlgorithmsTab
        data={weakSpotsData()}
        initialFilters={makeFilters({ subTab: "weak-spots" })}
      />,
    );

    const scatterCard = cardByTitle("Hint rate vs median time");
    expect(
      within(scatterCard).getByRole("img", {
        name: "Hint rate versus median time quadrant scatter",
      }),
    ).toBeTruthy();

    const drillList = screen.getByRole("list", {
      name: "Today’s drill recommendation",
    });
    const drillLinks = within(drillList).getAllByRole("link");
    expect(drillLinks).toHaveLength(2);
    expect(drillLinks[0]?.getAttribute("href")).toBe(
      "/algorithms/train?alg=alg-stalled",
    );
    expect(drillLinks[1]?.getAttribute("href")).toBe(
      "/algorithms/train?alg=alg%20weak",
    );
    expect(within(drillList).getByText("Stalled algorithm AD")).toBeTruthy();
    expect(within(drillList).getByText("Weak algorithm AB")).toBeTruthy();
    expect(within(drillList).getByText("Stalled")).toBeTruthy();
    expect(within(drillList).getByText("Weak spot")).toBeTruthy();

    const stalledCard = cardByTitle("Stalled algorithms");
    const stalledTable = within(stalledCard).getByRole("table");
    expect(bodyRows(stalledTable)).toHaveLength(1);
    expect(
      tableCell(stalledTable, "R U R'", "Method / Piece"),
    ).toBe("3-Style · Edges");
    expect(tableCell(stalledTable, "R U R'", "Attempts")).toBe("8");
    expect(
      tableCell(stalledTable, "R U R'", "Attempts since PB"),
    ).toBe("7");
    expect(tableCell(stalledTable, "R U R'", "Trend slope")).toBe("+1.00s");
    expect(
      tableCell(stalledTable, "R U R'", "Unassisted median"),
    ).toBe("13.50s");
    expect(tableCell(stalledTable, "R U R'", "Status")).toBe("Stalled");

    const rankingCard = cardByTitle("Weak-spot ranking");
    const rankingTable = within(rankingCard).getByRole("table");
    const rankedRows = bodyRows(rankingTable);
    expect(rankedRows).toHaveLength(2);
    expect(normalizeText(rankedRows[0]?.textContent)).toContain("AB");
    expect(normalizeText(rankedRows[0]?.textContent)).toContain("57.5");
    expect(normalizeText(rankedRows[0]?.textContent)).toContain("U R U' R'");
    expect(normalizeText(rankedRows[1]?.textContent)).toContain("AD");
    expect(normalizeText(rankedRows[1]?.textContent)).toContain("16.3");
    expect(normalizeText(rankedRows[1]?.textContent)).toContain("R U R'");

    const expectedWeakCells: Record<string, string> = {
      "Weak score": "57.5",
      Attempts: "3",
      "Hint rate": "100.0%",
      "Unassisted median": "--",
      p90: "--",
      CV: "--",
      Verification: "Unverified",
      Due: "--",
    };
    for (const [header, expected] of Object.entries(expectedWeakCells)) {
      expect(tableCell(rankingTable, "U R U' R'", header)).toBe(expected);
    }

    const expectedStalledCells: Record<string, string> = {
      "Weak score": "16.3",
      Attempts: "8",
      "Hint rate": "0.0%",
      "Unassisted median": "13.50s",
      p90: "--",
      CV: "17.0%",
      Verification: "Verified",
      Due: "--",
    };
    for (const [header, expected] of Object.entries(expectedStalledCells)) {
      expect(tableCell(rankingTable, "R U R'", header)).toBe(expected);
    }

    const minAttemptsInput = screen.getByRole("spinbutton", {
      name: "Minimum weak-spot attempts",
    });
    expect((minAttemptsInput as HTMLInputElement).value).toBe("3");

    fireEvent.change(minAttemptsInput, { target: { value: "4" } });
    const filteredRankingTable = within(rankingCard).getByRole("table");
    expect(bodyRows(filteredRankingTable)).toHaveLength(1);
    expect(
      normalizeText(bodyRows(filteredRankingTable)[0]?.textContent),
    ).toContain("AD");
    expect(
      within(rankingCard).getByText("Showing 1 of 2 entries"),
    ).toBeTruthy();

    fireEvent.change(minAttemptsInput, { target: { value: "9" } });
    expect(
      within(rankingCard).getByText(
        "No algorithms meet the minimum attempts threshold.",
      ),
    ).toBeTruthy();
    expect(within(rankingCard).getByText("No entries")).toBeTruthy();
  });

  it("exports weak-spot rankings to CSV", async () => {
    const user = userEvent.setup();
    const download = mockCsvDownload();
    try {
      render(
        <ControlledAlgorithmsTab
          data={weakSpotsData()}
          initialFilters={makeFilters({ subTab: "weak-spots" })}
        />,
      );

      await user.click(screen.getByRole("button", { name: "Export CSV" }));
      expect(download.createObjectURL).toHaveBeenCalledTimes(1);
      expect(download.clickSpy).toHaveBeenCalledTimes(1);
      const anchor = download.clickSpy.mock
        .instances[0] as unknown as HTMLAnchorElement;
      expect(anchor.download).toBe("algorithm-weak-spots.csv");

      const blob = download.getBlob();
      expect(blob).toBeTruthy();
      const bytes = await readBlobBytes(blob as Blob);
      expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
      const csv = await readBlobText(blob as Blob);
      expect(csv).toContain(
        "Target,Algorithm,Method,Piece type,Buffer,Verification,Weak spot score,Attempts,Hint rate,Unassisted median (ms),p90 (ms),CV,Overdue days",
      );
      expect(csv).toContain(
        "AB,U R U' R',3style,corner,C,Unverified,57.5,3,1",
      );
      expect(csv).toContain(
        "AD,R U R',3style,edge,C,Verified,16.34,8",
      );
    } finally {
      download.restore();
    }
  });

  it("renders the attempt log variants and opens read-only details from View or a row click", async () => {
    const user = userEvent.setup();
    render(
      <ControlledAlgorithmsTab
        data={logData()}
        initialFilters={makeFilters({ subTab: "log" })}
      />,
    );

    const logCard = cardByTitle("Attempt log");
    const table = within(logCard).getByRole("table");
    const headers = tableHeaders(table);
    for (const header of [
      "Timestamp",
      "Target",
      "Algorithm",
      "Verification",
      "Outcome",
      "Duration",
      "Session",
    ]) {
      expect(headers).toContain(header);
    }

    const rows = bodyRows(table);
    expect(rows).toHaveLength(7);
    expect(within(logCard).getByText("7 entries")).toBeTruthy();
    expect(normalizeText(rows[0]?.textContent)).toContain("OP ALG");
    expect(normalizeText(rows[6]?.textContent)).toContain("OLD SNAP");

    expect(tableCell(table, "OLD SNAP", "Target")).toBe("AB");
    expect(tableCell(table, "OLD SNAP", "Verification")).toBe("Verified");
    expect(tableCell(table, "OLD SNAP", "Outcome")).toBe("Revealed");
    expect(tableCell(table, "OLD SNAP", "Duration")).toBe("4.00s");
    expect(tableCell(table, "OLD SNAP", "Session")).toBe("Morning drills");
    const oldRow = bodyRowContaining(table, "OLD SNAP");
    expect(within(oldRow).getByText("Snapshot")).toBeTruthy();

    expect(tableCell(table, "CURRENT ONLY", "Target")).toBe("AD");
    expect(tableCell(table, "CURRENT ONLY", "Verification")).toBe("Verified");
    expect(tableCell(table, "CURRENT ONLY", "Outcome")).toBe("Success");
    expect(tableCell(table, "CURRENT ONLY", "Duration")).toBe("5.00s");
    expect(tableCell(table, "CURRENT ONLY", "Session")).toBe("Morning drills");
    const currentRow = bodyRowContaining(table, "CURRENT ONLY");
    expect(within(currentRow).getByText("Current")).toBeTruthy();

    expect(tableCell(table, "LEGACY ALG", "Target")).toBe("AE");
    expect(tableCell(table, "LEGACY ALG", "Outcome")).toBe(
      "Unassisted (legacy)",
    );
    expect(tableCell(table, "LEGACY ALG", "Duration")).toBe("7.00s");
    expect(tableCell(table, "LEGACY ALG", "Session")).toBe(
      "Evening practice",
    );

    expect(tableCell(table, "DNF ALG", "Target")).toBe("AF");
    expect(tableCell(table, "DNF ALG", "Verification")).toBe("Invalid");
    expect(tableCell(table, "DNF ALG", "Duration")).toBe("DNF");
    expect(tableCell(table, "DNF ALG", "Session")).toBe("Evening practice");
    const dnfRow = bodyRowContaining(table, "DNF ALG");
    expect(within(dnfRow).getByText("Fail")).toBeTruthy();
    expect(within(dnfRow).getAllByText("DNF")).toHaveLength(2);

    expect(tableCell(table, "alg-gone", "Target")).toBe("alg-gone");
    expect(tableCell(table, "alg-gone", "Verification")).toBe("Deleted");
    expect(tableCell(table, "alg-gone", "Outcome")).toBe(
      "Unassisted (legacy)",
    );
    expect(tableCell(table, "alg-gone", "Duration")).toBe("6.00s");
    expect(tableCell(table, "alg-gone", "Session")).toBe("ghost-session");
    const deletedRow = bodyRowContaining(table, "alg-gone");
    expect(within(deletedRow).getAllByText("Deleted")).toHaveLength(2);

    expect(tableCell(table, "HINT ALG", "Target")).toBe("AG");
    expect(tableCell(table, "HINT ALG", "Verification")).toBe("Unverified");
    expect(tableCell(table, "HINT ALG", "Outcome")).toBe("Revealed");
    expect(tableCell(table, "HINT ALG", "Duration")).toBe("--");
    expect(tableCell(table, "HINT ALG", "Session")).toBe("Morning drills");

    expect(tableCell(table, "OP ALG", "Target")).toBe("B");
    expect(tableCell(table, "OP ALG", "Verification")).toBe("Unsupported");
    expect(tableCell(table, "OP ALG", "Outcome")).toBe("Success");
    expect(tableCell(table, "OP ALG", "Duration")).toBe("9.00s");
    expect(tableCell(table, "OP ALG", "Session")).toBe("Evening practice");

    await user.click(within(oldRow).getByRole("button", { name: "View" }));
    const firstDialog = await screen.findByRole("dialog");
    expect(within(firstDialog).getByText("Attempt · AB")).toBeTruthy();
    expect(
      within(firstDialog).getByText("3-Style · edge · buffer C"),
    ).toBeTruthy();
    expect(
      within(firstDialog).getByText(/Shown read-only from Statistics\./),
    ).toBeTruthy();
    expect(within(firstDialog).getByText("Hint used")).toBeTruthy();
    expect(within(firstDialog).getByText("CURRENT SNAP")).toBeTruthy();
    expect(
      within(firstDialog).queryByRole("button", { name: "Delete attempt" }),
    ).toBeNull();
    await user.click(
      within(firstDialog).getAllByRole("button", { name: "Close" })[0],
    );
    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(currentRow);
    const rowDialog = await screen.findByRole("dialog");
    expect(within(rowDialog).getByText("Attempt · AD")).toBeTruthy();
    await user.click(
      within(rowDialog).getAllByRole("button", { name: "Close" })[0],
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("filters the attempt log by hint and session", async () => {
    const user = userEvent.setup();
    render(
      <ControlledAlgorithmsTab
        data={logData()}
        initialFilters={makeFilters({ subTab: "log" })}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Add filter" }));
    let dialog = await screen.findByRole("dialog");
    await user.type(
      within(dialog).getByPlaceholderText("Search filters..."),
      "Hint",
    );
    await user.click(within(dialog).getByRole("button", { name: "Hint" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    const hintCombobox = screen.getByRole("combobox", { name: "Hint" });
    await user.click(hintCombobox);
    const optionLabels = screen
      .getAllByRole("option")
      .map((option) => normalizeText(option.textContent));
    expect(optionLabels).toContain("Unassisted");
    expect(optionLabels).toContain("Hint used");
    expect(screen.queryByRole("option", { name: /clean/i })).toBeNull();
    expect(screen.queryByText(/clean/i)).toBeNull();
    await user.click(screen.getByRole("option", { name: "Unassisted" }));

    expect(screen.getByText("Showing 5 of 7 entries")).toBeTruthy();
    expect(screen.queryByText("OLD SNAP")).toBeNull();
    expect(screen.queryByText("HINT ALG")).toBeNull();
    expect(screen.getByText("LEGACY ALG")).toBeTruthy();

    await user.click(screen.getByRole("combobox", { name: "Hint" }));
    await user.click(screen.getByRole("option", { name: "Hint used" }));
    expect(screen.getByText("Showing 2 of 7 entries")).toBeTruthy();
    expect(screen.getByText("OLD SNAP")).toBeTruthy();
    expect(screen.getByText("HINT ALG")).toBeTruthy();
    expect(screen.queryByText("LEGACY ALG")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Remove Hint filter" }));
    expect(screen.getByText("7 entries")).toBeTruthy();
    expect(screen.getByText("OLD SNAP")).toBeTruthy();
    expect(screen.getByText("LEGACY ALG")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Add filter" }));
    dialog = await screen.findByRole("dialog");
    await user.type(
      within(dialog).getByPlaceholderText("Search filters..."),
      "Session",
    );
    await user.click(within(dialog).getByRole("button", { name: "Session" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    const sessionInput = screen.getByPlaceholderText("Search session name");
    await user.type(sessionInput, "Evening");
    expect(screen.getByText("Showing 3 of 7 entries")).toBeTruthy();
    expect(screen.getByText("LEGACY ALG")).toBeTruthy();
    expect(screen.getByText("DNF ALG")).toBeTruthy();
    expect(screen.getByText("OP ALG")).toBeTruthy();
    expect(screen.queryByText("CURRENT ONLY")).toBeNull();
  });

  it("exports the attempt log to CSV with snapshot and legacy field values", async () => {
    const user = userEvent.setup();
    const download = mockCsvDownload();
    try {
      render(
        <ControlledAlgorithmsTab
          data={logData()}
          initialFilters={makeFilters({ subTab: "log" })}
        />,
      );

      await user.click(screen.getByRole("button", { name: "Export CSV" }));
      expect(download.createObjectURL).toHaveBeenCalledTimes(1);
      expect(download.clickSpy).toHaveBeenCalledTimes(1);
      const anchor = download.clickSpy.mock
        .instances[0] as unknown as HTMLAnchorElement;
      expect(anchor.download).toBe("algorithm-attempts.csv");

      const blob = download.getBlob();
      expect(blob).toBeTruthy();
      const bytes = await readBlobBytes(blob as Blob);
      expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
      const csv = await readBlobText(blob as Blob);
      expect(csv).toContain(
        "Timestamp,Target,Algorithm,Algorithm source,Verification,Outcome,Hint used,DNF,Duration (ms),Session,Interval before (days)",
      );
      expect(csv).toContain(
        "AB,OLD SNAP,snapshot,Verified,Revealed,yes,no,4000,Morning drills,2",
      );
      expect(csv).toContain(
        "AF,DNF ALG,current,Invalid,Fail,no,yes,DNF,Evening practice,",
      );
      expect(csv).toContain(
        "alg-gone,Deleted,deleted,Deleted,Unassisted (legacy),no,no,6000,ghost-session,",
      );
    } finally {
      download.restore();
    }
  });

  it("virtualizes a large attempt log while keeping the newest rows visible", () => {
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

    try {
      const { container } = render(
        <ControlledAlgorithmsTab
          data={bulkLogData(60)}
          initialFilters={makeFilters({ subTab: "log" })}
        />,
      );

      expect(screen.getByText("60 entries")).toBeTruthy();
      const table = screen.getByRole("table");
      expect(within(table).getByText("SNAP 60")).toBeTruthy();
      expect(within(table).queryByText("SNAP 01")).toBeNull();
      const renderedRows = container.querySelectorAll(
        "tbody tr[data-row-index]",
      ).length;
      expect(renderedRows).toBeGreaterThan(0);
      expect(renderedRows).toBeLessThan(60);
    } finally {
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
});
