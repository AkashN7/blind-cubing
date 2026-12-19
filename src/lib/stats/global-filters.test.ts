import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_STATS_FILTER_STATE,
  SAVED_VIEWS_STORAGE_KEY,
  STARTER_SAVED_VIEWS,
  deleteSavedView,
  isStarterSavedView,
  loadSavedViews,
  parseStatsSearchParams,
  renameSavedView,
  saveView,
  serializeStatsSearchParams,
  type StatsFilterState,
} from "./global-filters";

const fullState: StatsFilterState = {
  tab: "solves",
  subTab: "timeline",
  range: "custom",
  customStart: new Date(2026, 9, 1).getTime(),
  customEnd: new Date(2026, 9, 3).getTime(),
  compareEnabled: true,
  compareMode: "custom",
  compareStart: new Date(2026, 8, 1).getTime(),
  compareEnd: new Date(2026, 8, 2).getTime(),
  compareSessionId: "session-compare",
  sessionId: "session-1",
  method: "3style",
  pieceType: "corner",
  memoMode: "word-to-pair",
  subsetId: "subset-1",
  outcome: "hinted",
  dayKey: "2026-10-02",
  weekday: 5,
  hour: 14,
  pairId: "AB",
  verifiedOnly: true,
  includePreReset: true,
};

beforeEach(() => {
  localStorage.clear();
});

describe("stats global filters", () => {
  it("round-trips every filter field through URL search params", () => {
    const params = serializeStatsSearchParams(fullState);
    expect(parseStatsSearchParams(params)).toEqual(fullState);
    expect(parseStatsSearchParams(new URLSearchParams(params.toString()))).toEqual(
      fullState,
    );
  });

  it("omits default values from serialized params and restores defaults", () => {
    const params = serializeStatsSearchParams(DEFAULT_STATS_FILTER_STATE);

    expect(params.toString()).toBe("");
    expect(parseStatsSearchParams(new URLSearchParams())).toEqual(
      DEFAULT_STATS_FILTER_STATE,
    );
  });

  it("normalizes the all outcome to the default and ignores invalid values", () => {
    expect(
      parseStatsSearchParams(new URLSearchParams("outcome=all")).outcome,
    ).toBeUndefined();

    expect(
      parseStatsSearchParams(
        new URLSearchParams({
          tab: "unknown",
          range: "unknown",
          compareMode: "unknown",
          method: "unknown",
          pieceType: "unknown",
          memoMode: "unknown",
          outcome: "unknown",
          dayKey: "10-02-2026",
          weekday: "7",
          hour: "24",
          compareEnabled: "0",
        }),
      ),
    ).toEqual(DEFAULT_STATS_FILTER_STATE);
  });

  it("rejects day keys that are not real calendar dates", () => {
    for (const dayKey of ["2026-02-31", "2026-13-01", "2026-00-10"]) {
      expect(
        parseStatsSearchParams(new URLSearchParams({ dayKey })).dayKey,
      ).toBeUndefined();
    }
    expect(
      parseStatsSearchParams(new URLSearchParams("dayKey=2028-02-29")).dayKey,
    ).toBe("2028-02-29");
  });

  it("accepts true-style boolean flags", () => {
    const parsed = parseStatsSearchParams(
      new URLSearchParams(
        "compareEnabled=true&verifiedOnly=true&includePreReset=true&compareMode=custom",
      ),
    );

    expect(parsed.compareEnabled).toBe(true);
    expect(parsed.verifiedOnly).toBe(true);
    expect(parsed.includePreReset).toBe(true);
    expect(parsed.compareMode).toBe("custom");
  });

  it("seeds starter saved views on first load and persists changes", () => {
    const starters = loadSavedViews();

    expect(starters.map((view) => view.name)).toEqual([
      "Last 30 days",
      "Memo weak spots",
      "Stalled algorithms",
      "This week",
    ]);
    expect(localStorage.getItem(SAVED_VIEWS_STORAGE_KEY)).not.toBeNull();

    const saved = saveView("My view", fullState);
    expect(saved.name).toBe("My view");
    expect(saved.state).toEqual(fullState);
    expect(saved.id).not.toBe("");

    const reloaded = loadSavedViews();
    expect(reloaded).toHaveLength(STARTER_SAVED_VIEWS.length + 1);
    expect(reloaded.at(-1)?.name).toBe("My view");

    const remaining = deleteSavedView(saved.id);
    expect(remaining.some((view) => view.id === saved.id)).toBe(false);
    expect(loadSavedViews()).toHaveLength(STARTER_SAVED_VIEWS.length);
  });

  it("trims names and falls back for unnamed views", () => {
    expect(saveView("  Focus  ", fullState).name).toBe("Focus");
    expect(saveView("   ", fullState).name).toBe("Untitled view");
  });

  it("renames saved views while keeping starter views identifiable", () => {
    const saved = saveView("Original", fullState);
    const views = renameSavedView(saved.id, "  Renamed  ");

    expect(views.find((view) => view.id === saved.id)?.name).toBe("Renamed");
    expect(loadSavedViews().find((view) => view.id === saved.id)?.name).toBe(
      "Renamed",
    );
    expect(renameSavedView(saved.id, "   ")).toHaveLength(
      STARTER_SAVED_VIEWS.length + 1,
    );
    expect(isStarterSavedView(STARTER_SAVED_VIEWS[0].id)).toBe(true);
    expect(isStarterSavedView(saved.id)).toBe(false);
  });

  it("falls back to starter views when stored data is corrupt", () => {
    localStorage.setItem(SAVED_VIEWS_STORAGE_KEY, "not-json");

    expect(loadSavedViews().map((view) => view.name)).toEqual(
      STARTER_SAVED_VIEWS.map((view) => view.name),
    );
  });

  it("respects an intentionally empty saved view list", () => {
    localStorage.setItem(SAVED_VIEWS_STORAGE_KEY, "[]");

    expect(loadSavedViews()).toEqual([]);
  });

  it("drops invalid saved views and normalizes their state", () => {
    localStorage.setItem(
      SAVED_VIEWS_STORAGE_KEY,
      JSON.stringify([
        { id: "", name: "No id", state: fullState, createdAt: 1 },
        { id: "valid", name: "Valid", state: { tab: "nope", range: "30d", weekday: 9 }, createdAt: 1 },
      ]),
    );

    const views = loadSavedViews();
    expect(views).toHaveLength(1);
    expect(views[0].id).toBe("valid");
    expect(views[0].state.tab).toBe("overview");
    expect(views[0].state.range).toBe("30d");
    expect(views[0].state.weekday).toBeUndefined();
  });

  it("normalizes saved-view booleans strictly", () => {
    localStorage.setItem(
      SAVED_VIEWS_STORAGE_KEY,
      JSON.stringify([
        {
          id: "view",
          name: "Mixed booleans",
          state: {
            tab: "memo",
            compareEnabled: "false",
            verifiedOnly: 1,
            includePreReset: "true",
          },
          createdAt: 1,
        },
      ]),
    );

    const [view] = loadSavedViews();
    expect(view.state).toMatchObject({
      tab: "memo",
      compareEnabled: false,
      verifiedOnly: false,
      includePreReset: false,
    });
  });

  it("falls back to starter views when reading storage throws", () => {
    const spy = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(() => {
        throw new Error("blocked");
      });
    try {
      expect(loadSavedViews().map((view) => view.name)).toEqual(
        STARTER_SAVED_VIEWS.map((view) => view.name),
      );
    } finally {
      spy.mockRestore();
    }
  });
});
