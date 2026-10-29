import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommandPalette } from "./CommandPalette";
import { NAVIGATION_PAGES } from "./navigation-pages";

const { navigateMock } = vi.hoisted(() => ({ navigateMock: vi.fn() }));
const scrollIntoViewMock = vi.fn();

vi.mock("react-router", () => ({
  useNavigate: () => navigateMock,
}));

function openPalette() {
  render(<CommandPalette />);
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  return screen.getByRole("textbox", { name: "Search pages" });
}

describe("CommandPalette", () => {
  beforeEach(() => {
    navigateMock.mockClear();
    scrollIntoViewMock.mockClear();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: scrollIntoViewMock,
    });
  });

  it("opens from Ctrl+K and lists every navigation page", () => {
    openPalette();

    for (const page of NAVIGATION_PAGES) {
      expect(screen.getByText(page.title)).toBeTruthy();
    }
  });

  it.each(NAVIGATION_PAGES)(
    "searches for $title and navigates to $destination",
    ({ title, destination }) => {
      const input = openPalette();

      fireEvent.change(input, { target: { value: title } });
      fireEvent.keyDown(input, { key: "Enter" });

      expect(navigateMock).toHaveBeenCalledWith(destination);
    },
  );

  it("filters navigation results by page name", () => {
    const input = openPalette();

    fireEvent.change(input, { target: { value: "trainer" } });

    expect(screen.getByText("Memo trainer")).toBeTruthy();
    expect(screen.getByText("Algorithm trainer")).toBeTruthy();
    expect(screen.getByText("Scramble trainer")).toBeTruthy();
    expect(screen.queryByText("Timer")).toBeNull();
  });

  it("does not return memo-pair or algorithm records", () => {
    const input = openPalette();

    fireEvent.change(input, { target: { value: "AB" } });

    expect(screen.getByText("No matching pages or subpages.")).toBeTruthy();
    expect(screen.queryByText("Letter-pair memo")).toBeNull();
  });

  it("opens from the search button without an inline shortcut hint", () => {
    render(<CommandPalette />);

    const searchButton = screen.getByRole("button", { name: "Search" });
    expect(within(searchButton).queryByText("Ctrl")).toBeNull();
    expect(within(searchButton).queryByText("K")).toBeNull();

    fireEvent.click(searchButton);

    expect(
      screen.getByRole("textbox", { name: "Search pages" }),
    ).toBeTruthy();
  });

  it("keeps the keyboard-active page scrolled into view", () => {
    const input = openPalette();
    scrollIntoViewMock.mockClear();

    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(scrollIntoViewMock).toHaveBeenLastCalledWith({ block: "nearest" });

    for (let index = 0; index < NAVIGATION_PAGES.length; index += 1) {
      fireEvent.keyDown(input, { key: "ArrowDown" });
    }

    expect(scrollIntoViewMock).toHaveBeenCalledTimes(NAVIGATION_PAGES.length + 1);
  });
});
