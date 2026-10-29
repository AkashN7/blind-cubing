import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AlgorithmValidator } from "./AlgorithmValidator";

const { settings } = vi.hoisted(() => ({
  settings: {
    primaryMethod: "op",
    cornerBuffer: "C",
    edgeBuffer: "C",
  },
}));

vi.mock("@/stores/settings-store", () => ({
  useSettingsStore: (selector: (state: typeof settings) => unknown) =>
    selector(settings),
}));

function renderPage() {
  return render(
    <MemoryRouter>
      <AlgorithmValidator />
    </MemoryRouter>,
  );
}

describe("AlgorithmValidator", () => {
  beforeEach(() => {
    settings.primaryMethod = "op";
    settings.cornerBuffer = "C";
    settings.edgeBuffer = "C";
  });

  it("starts blank and validates an example", async () => {
    renderPage();

    expect(screen.queryByText("Sequence looks valid")).toBeNull();
    expect(screen.getByText(/Regular notation:/)).toBeTruthy();
    expect(screen.getByText(/Commutator notation:/)).toBeTruthy();
    expect(screen.getByText(/Combined notation:/)).toBeTruthy();
    expect(screen.getByLabelText("Buffer").textContent).toContain("C (UFR)");

    fireEvent.change(screen.getByLabelText("Target"), {
      target: { value: "AB" },
    });
    fireEvent.change(screen.getByLabelText("Sequence"), {
      target: { value: "[R' B' R : [R D R' , U']]" },
    });

    expect(await screen.findByText("Sequence looks valid")).toBeTruthy();
    expect(screen.getByText(/Clean 3-cycle/)).toBeTruthy();
    expect(screen.getByText(/Moves: 14/)).toBeTruthy();
  });

  it("accepts bracket-less commutators and reports the interpreted sequence", async () => {
    renderPage();

    fireEvent.change(screen.getByLabelText("Target"), {
      target: { value: "AB" },
    });
    fireEvent.change(screen.getByLabelText("Sequence"), {
      target: { value: "R' B' R : [R D R' , U']" },
    });

    expect(await screen.findByText("Sequence looks valid")).toBeTruthy();
    expect(screen.getByText(/Interpreted as:/)).toBeTruthy();
    expect(screen.getByText(/Moves: 14/)).toBeTruthy();
  });

  it("uses and labels the settings buffer", () => {
    settings.cornerBuffer = "A";

    renderPage();

    expect(screen.getByLabelText("Buffer").textContent).toContain("A (UBL)");
  });

  it("reports issues for malformed validator input", async () => {
    renderPage();

    fireEvent.change(screen.getByLabelText("Target"), {
      target: { value: "AB" },
    });
    fireEvent.change(screen.getByLabelText("Sequence"), {
      target: { value: "X Y Z" },
    });

    expect(await screen.findByText("Issues found")).toBeTruthy();
    expect(screen.getByText(/is not a valid move/)).toBeTruthy();
  });

  it("links back to the algorithm manager", () => {
    renderPage();

    expect(
      screen.getByRole("link", { name: "Back to algorithms" }).getAttribute("href"),
    ).toBe("/algorithms");
  });
});
