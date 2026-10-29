import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ScrambleCubeNet } from "./ScrambleCubeNet";

function faceColors(svg: ParentNode, face: string): (string | null)[] {
  return Array.from(svg.querySelectorAll(`[data-face="${face}"]`)).map((cell) =>
    cell.getAttribute("data-color"),
  );
}

describe("ScrambleCubeNet", () => {
  it("renders all stickers for the current scramble", async () => {
    const { container } = render(<ScrambleCubeNet scramble="R U" />);

    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();

    const svg = await screen.findByRole("img", {
      name: /scrambled cube net/i,
    });
    await waitFor(() => {
      expect(svg.querySelectorAll("[data-sticker]")).toHaveLength(54);
    });

    expect(
      container.querySelector('[data-scramble="R U"]'),
    ).toBeTruthy();
    expect(screen.queryByText("White top · Green front")).toBeNull();
    expect(
      container.querySelectorAll('[data-sticker="center"]'),
    ).toHaveLength(6);
  });

  it("maps a known R turn onto the correct net columns", async () => {
    render(<ScrambleCubeNet scramble="R" />);

    const svg = await screen.findByRole("img", {
      name: /scrambled cube net/i,
    });

    expect(faceColors(svg, "U")).toEqual([
      "U",
      "U",
      "F",
      "U",
      "U",
      "F",
      "U",
      "U",
      "F",
    ]);
    expect(faceColors(svg, "B")).toEqual([
      "U",
      "B",
      "B",
      "U",
      "B",
      "B",
      "U",
      "B",
      "B",
    ]);
  });

  it("shows a fallback for an invalid scramble", async () => {
    render(<ScrambleCubeNet scramble="R U Q" />);

    expect(await screen.findByText("Cube net unavailable.")).toBeTruthy();
    expect(
      screen.queryByRole("img", { name: /scrambled cube net/i }),
    ).toBeNull();
  });
});
