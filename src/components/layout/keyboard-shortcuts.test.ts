import { describe, expect, it } from "vitest";
import { getShortcutGuide } from "./keyboard-shortcuts";

const PAGES = [
  ["/", "Home"],
  ["/learn", "Learn"],
  ["/memo", "Memo manager"],
  ["/memo/train", "Memo trainer"],
  ["/algorithms", "Algorithm manager"],
  ["/algorithms/train", "Algorithm trainer"],
  ["/algorithms/validator", "Algorithm validator"],
  ["/cubie-trainer", "Cubie trainer"],
  ["/scramble-trainer", "Scramble trainer"],
  ["/timer", "Timer"],
  ["/stats", "Statistics"],
  ["/settings", "Settings"],
] as const;

const context = { isMac: false, timerMultiPhase: true };

function actions(path: string): string[] {
  return getShortcutGuide(path, context).groups.flatMap((group) =>
    group.shortcuts.map((shortcut) => shortcut.action),
  );
}

describe("getShortcutGuide", () => {
  it.each(PAGES)("includes global shortcuts on %s", (path, label) => {
    const guide = getShortcutGuide(path, context);

    expect(guide.pageLabel).toBe(label);
    expect(guide.groups.at(-1)?.title).toBe("Everywhere");
    expect(actions(path)).toContain("Show this shortcut guide");
    expect(actions(path)).toContain("Search all pages");
  });

  it("scopes trainer shortcuts to their pages", () => {
    expect(actions("/memo/train")).toContain("Reveal the memo word (marks it incorrect)");
    expect(actions("/algorithms/train")).toContain(
      "Reveal the next algorithm move (uses a hint)",
    );
    expect(actions("/cubie-trainer")).toContain(
      "Rotate the cube when the cube view is focused",
    );
    expect(actions("/scramble-trainer")).toContain(
      "Verify memo from anywhere on the page",
    );
    expect(actions("/timer")).toContain("Cancel or reset the current timer");

    expect(actions("/memo")).not.toContain(
      "Reveal the memo word (marks it incorrect)",
    );
    expect(actions("/algorithms")).not.toContain(
      "Reveal the next algorithm move (uses a hint)",
    );
    expect(actions("/stats")).not.toContain(
      "Cancel or reset the current timer",
    );
  });

  it("updates timer shortcuts for single-phase mode", () => {
    const multi = getShortcutGuide("/timer", context);
    const single = getShortcutGuide("/timer", {
      isMac: false,
      timerMultiPhase: false,
    });

    expect(
      multi.groups
        .flatMap((group) => group.shortcuts)
        .some((shortcut) => shortcut.action.includes("start execution")),
    ).toBe(true);
    expect(
      single.groups
        .flatMap((group) => group.shortcuts)
        .some((shortcut) => shortcut.action.includes("start execution")),
    ).toBe(false);
    expect(single.groups[0]?.shortcuts[0]?.action).toBe(
      "Hold to arm, then release to start the timer",
    );
  });

  it("falls back to global shortcuts for unknown or trailing-slash paths", () => {
    const unknown = getShortcutGuide("/unknown", context);
    const trailingSlash = getShortcutGuide("/timer/", context);

    expect(unknown.pageLabel).toBe("This page");
    expect(unknown.groups).toHaveLength(1);
    expect(trailingSlash.pageLabel).toBe("Timer");
  });
});
