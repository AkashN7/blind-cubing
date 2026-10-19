import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommandPalette } from "./CommandPalette";

const { navigateMock } = vi.hoisted(() => ({ navigateMock: vi.fn() }));

vi.mock("dexie-react-hooks", () => ({
  useLiveQuery: () => [],
}));

vi.mock("react-router", () => ({
  useNavigate: () => navigateMock,
}));

describe("CommandPalette", () => {
  beforeEach(() => {
    navigateMock.mockClear();
  });

  it("opens from Ctrl+K, filters routes, and navigates on Enter", () => {
    render(<CommandPalette />);

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    const input = screen.getByPlaceholderText(/Search pages, algorithms, or letter pairs/i);
    fireEvent.change(input, { target: { value: "statistics" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(navigateMock).toHaveBeenCalledWith("/stats");
  });

  it("shows the shortcut hint with separate keys and a plus", () => {
    render(<CommandPalette />);

    expect(screen.getByText("Ctrl")).toBeTruthy();
    expect(screen.getByText("K")).toBeTruthy();
    expect(screen.getByText("+")).toBeTruthy();
  });
});
