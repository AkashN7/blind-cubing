import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { MobileNavDrawer } from "@/components/layout/MobileNavDrawer";

function renderDrawer(path = "/") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <MobileNavDrawer />
    </MemoryRouter>,
  );
}

describe("MobileNavDrawer", () => {
  it("opens the full hierarchical navigation from the header button", async () => {
    const user = userEvent.setup();
    renderDrawer();

    await user.click(screen.getByRole("button", { name: "Open navigation" }));

    expect(screen.getByRole("dialog", { name: "Navigation" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Home" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Cubie trainer" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Scramble trainer" })).toBeTruthy();

    const memoButton = screen.getByRole("button", { name: "Memo" });
    expect(memoButton.getAttribute("aria-expanded")).toBe("false");
    await user.click(memoButton);

    expect(screen.getByRole("link", { name: "Memo manager" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Memo trainer" })).toBeTruthy();
  });

  it("opens the active section when started on a nested route", async () => {
    const user = userEvent.setup();
    renderDrawer("/algorithms/validator");

    await user.click(screen.getByRole("button", { name: "Open navigation" }));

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
  });

  it("closes after navigating to a page", async () => {
    const user = userEvent.setup();
    renderDrawer();

    await user.click(screen.getByRole("button", { name: "Open navigation" }));
    await user.click(screen.getByRole("button", { name: "Memo" }));
    await user.click(screen.getByRole("link", { name: "Memo trainer" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(screen.getByRole("button", { name: "Open navigation" })).toBeTruthy();
  });

  it("closes with Escape", async () => {
    const user = userEvent.setup();
    renderDrawer();

    await user.click(screen.getByRole("button", { name: "Open navigation" }));
    expect(screen.getByRole("dialog")).toBeTruthy();

    await user.keyboard("{Escape}");

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});
