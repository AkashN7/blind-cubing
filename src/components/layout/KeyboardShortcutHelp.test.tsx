import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { KeyboardShortcutHelp } from "./KeyboardShortcutHelp";

describe("KeyboardShortcutHelp", () => {
  it("opens from the question-mark shortcut", () => {
    render(<KeyboardShortcutHelp />);

    fireEvent.keyDown(window, { key: "?" });

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("Keyboard shortcuts")).toBeTruthy();
  });

  it("does not open while typing in an input", () => {
    render(
      <>
        <input aria-label="Memo answer" />
        <KeyboardShortcutHelp />
      </>,
    );

    fireEvent.keyDown(screen.getByLabelText("Memo answer"), { key: "?" });

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows plus separators between combined keys", () => {
    render(<KeyboardShortcutHelp />);

    fireEvent.click(screen.getByRole("button", { name: /Shortcuts/i }));

    expect(screen.getByText("Ctrl")).toBeTruthy();
    expect(screen.getByText("K")).toBeTruthy();
    expect(screen.getByText("Alt")).toBeTruthy();
    expect(screen.getByText("←/→")).toBeTruthy();
    expect(screen.getAllByText("+")).toHaveLength(2);
  });

  it("shows the Option symbol on macOS", () => {
    const originalPlatform = window.navigator.platform;
    Object.defineProperty(window.navigator, "platform", {
      value: "MacIntel",
      configurable: true,
    });
    try {
      render(<KeyboardShortcutHelp />);

      fireEvent.click(screen.getByRole("button", { name: /Shortcuts/i }));

      expect(screen.getByText("⌥")).toBeTruthy();
      expect(screen.getByText("⌘")).toBeTruthy();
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
