import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useSettingsStore } from "@/stores/settings-store";
import { KeyboardShortcutHelp } from "./KeyboardShortcutHelp";

function renderGuide(path = "/") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <KeyboardShortcutHelp />
    </MemoryRouter>,
  );
}

describe("KeyboardShortcutHelp", () => {
  beforeEach(() => {
    useSettingsStore.setState({ timerMultiPhase: true });
  });

  afterEach(() => {
    useSettingsStore.setState({ timerMultiPhase: true });
  });

  it("opens from the question-mark shortcut", () => {
    renderGuide();

    fireEvent.keyDown(window, { key: "?" });

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("Home shortcuts")).toBeTruthy();
  });

  it("does not open while typing in an input", () => {
    render(
      <MemoryRouter>
        <input aria-label="Memo answer" />
        <KeyboardShortcutHelp />
      </MemoryRouter>,
    );

    fireEvent.keyDown(screen.getByLabelText("Memo answer"), { key: "?" });

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows the current page's shortcuts and global shortcuts", () => {
    renderGuide("/algorithms/train");

    const trigger = screen.getByRole("button", {
      name: "Keyboard shortcuts for Algorithm trainer",
    });
    expect(within(trigger).queryByText("?")).toBeNull();
    fireEvent.click(trigger);

    expect(screen.getByText("Algorithm trainer shortcuts")).toBeTruthy();
    expect(screen.getByText("On this page")).toBeTruthy();
    expect(screen.getByText("Everywhere")).toBeTruthy();
    expect(screen.getByText("Reveal the full algorithm (uses a hint)")).toBeTruthy();
    expect(screen.getByText("Go to the previous or next algorithm")).toBeTruthy();
    expect(screen.getByText("Search all pages")).toBeTruthy();
    expect(screen.getByText("Ctrl")).toBeTruthy();
    expect(screen.getByText("K")).toBeTruthy();
    expect(screen.getByText("Alt")).toBeTruthy();
    expect(screen.getByText("←/→")).toBeTruthy();
    expect(screen.getAllByText("+")).toHaveLength(2);
    expect(screen.queryByText("Cancel or reset the current timer")).toBeNull();
  });

  it("uses the timer mode to show the split shortcut", () => {
    renderGuide("/timer");
    fireEvent.click(
      screen.getByRole("button", {
        name: "Keyboard shortcuts for Timer",
      }),
    );

    expect(screen.getByText("Timer shortcuts")).toBeTruthy();
    expect(
      screen.getByText("Hold to arm, then release to start memo"),
    ).toBeTruthy();
    expect(
      screen.getByText("Press after memo to start execution"),
    ).toBeTruthy();
  });

  it("hides the split shortcut when memo/exec split is off", () => {
    useSettingsStore.setState({ timerMultiPhase: false });
    renderGuide("/timer");
    fireEvent.click(
      screen.getByRole("button", {
        name: "Keyboard shortcuts for Timer",
      }),
    );

    expect(
      screen.getByText("Hold to arm, then release to start the timer"),
    ).toBeTruthy();
    expect(
      screen.queryByText("Press after memo to start execution"),
    ).toBeNull();
  });

  it("shows only global shortcuts on pages without page shortcuts", () => {
    renderGuide("/stats");
    fireEvent.click(
      screen.getByRole("button", {
        name: "Keyboard shortcuts for Statistics",
      }),
    );

    expect(
      screen.getByText(
        "No page-specific shortcuts. These global shortcuts work here.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("On this page")).toBeNull();
    expect(screen.getByText("Everywhere")).toBeTruthy();
  });

  it("shows the Option and Command symbols on macOS", () => {
    const originalPlatform = window.navigator.platform;
    Object.defineProperty(window.navigator, "platform", {
      value: "MacIntel",
      configurable: true,
    });
    try {
      renderGuide("/scramble-trainer");
      fireEvent.click(
        screen.getByRole("button", {
          name: "Keyboard shortcuts for Scramble trainer",
        }),
      );

      expect(screen.getAllByText("⌥").length).toBeGreaterThan(0);
      expect(screen.getAllByText("⌘").length).toBeGreaterThan(0);
      expect(screen.queryByText("Alt")).toBeNull();
      expect(screen.queryByText("Ctrl")).toBeNull();
    } finally {
      Object.defineProperty(window.navigator, "platform", {
        value: originalPlatform,
        configurable: true,
      });
    }
  });
});
