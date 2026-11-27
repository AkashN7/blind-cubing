import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { Sidebar } from "@/components/layout/Sidebar";
import { useSettingsStore } from "@/stores/settings-store";

const TOP_LEVEL_LINKS = [
  "Home",
  "Learn",
  "Cubie trainer",
  "Scramble trainer",
  "Timer",
  "Statistics",
  "Settings",
];

function renderSidebar(path = "/") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Sidebar />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  useSettingsStore.setState({ sidebarCollapsed: false });
});

describe("Sidebar", () => {
  it("renders standalone pages and non-navigable section headers", () => {
    renderSidebar();

    for (const label of TOP_LEVEL_LINKS) {
      expect(screen.getByRole("link", { name: label })).toBeTruthy();
    }
    expect(screen.getAllByRole("link")).toHaveLength(TOP_LEVEL_LINKS.length);
    expect(screen.getByRole("button", { name: "Memo" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Algorithms" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Memo" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Algorithms" })).toBeNull();
  });

  it("expands nested pages from their section buttons", async () => {
    const user = userEvent.setup();
    renderSidebar();

    const memoButton = screen.getByRole("button", { name: "Memo" });
    expect(memoButton.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("link", { name: "Memo trainer" })).toBeNull();

    await user.click(memoButton);

    expect(memoButton.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("link", { name: "Memo manager" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Memo trainer" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Algorithms" }));

    expect(
      screen.getByRole("button", { name: "Algorithms" }).getAttribute(
        "aria-expanded",
      ),
    ).toBe("true");
    expect(screen.getByRole("link", { name: "Algorithm manager" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Algorithm trainer" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Algorithm validator" })).toBeTruthy();
  });

  it("opens the active section and marks only the matching child as current", () => {
    renderSidebar("/memo/train");

    expect(
      screen.getByRole("button", { name: "Memo" }).getAttribute("aria-expanded"),
    ).toBe("true");
    expect(
      screen.getByRole("link", { name: "Memo trainer" }).getAttribute(
        "aria-current",
      ),
    ).toBe("page");
    expect(
      screen.getByRole("link", { name: "Memo manager" }).getAttribute(
        "aria-current",
      ),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Algorithms" }).getAttribute(
        "aria-expanded",
      ),
    ).toBe("false");
  });

  it("opens the algorithms section for validator routes", () => {
    renderSidebar("/algorithms/validator");

    expect(
      screen.getByRole("button", { name: "Algorithms" }).getAttribute(
        "aria-expanded",
      ),
    ).toBe("true");
    expect(
      screen
        .getByRole("link", { name: "Algorithm validator" })
        .getAttribute("aria-current"),
    ).toBe("page");
    expect(screen.queryByRole("link", { name: "Memo trainer" })).toBeNull();
  });

  it("collapses to icons and reopens a section from its icon button", async () => {
    const user = userEvent.setup();
    renderSidebar("/memo/train");

    expect(screen.getByRole("link", { name: "Memo trainer" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Collapse sidebar" }));

    expect(useSettingsStore.getState().sidebarCollapsed).toBe(true);
    expect(screen.queryByRole("link", { name: "Memo trainer" })).toBeNull();
    expect(screen.getByRole("link", { name: "Home" }).getAttribute("title")).toBe(
      "Home",
    );

    const memoButton = screen.getByRole("button", { name: "Memo" });
    expect(memoButton.getAttribute("title")).toBe("Memo");
    expect(memoButton.getAttribute("aria-expanded")).toBe("false");

    await user.click(memoButton);

    expect(useSettingsStore.getState().sidebarCollapsed).toBe(false);
    expect(memoButton.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("link", { name: "Memo trainer" })).toBeTruthy();
  });

  it("expands the sidebar from the footer control", async () => {
    const user = userEvent.setup();
    renderSidebar();

    await user.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(useSettingsStore.getState().sidebarCollapsed).toBe(true);

    await user.click(screen.getByRole("button", { name: "Expand sidebar" }));

    expect(useSettingsStore.getState().sidebarCollapsed).toBe(false);
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeTruthy();
  });
});
