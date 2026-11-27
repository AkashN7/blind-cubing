import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CubieTrainerRound } from "@/lib/cube/cubie-trainer";
import { CubieCubeView } from "./CubieCubeView";

const round: CubieTrainerRound = {
  pieceType: "corner",
  piece: "UFR",
  slot: 0,
  slotName: "UFR",
  orientation: 0,
  camera: { yaw: -45, pitch: -35.26 },
  visibleFaces: ["U", "F", "R"],
  stickers: [
    {
      position: "C",
      answer: "C",
      face: "U",
      cell: 8,
      color: "U",
      marked: true,
    },
    {
      position: "J",
      answer: "J",
      face: "F",
      cell: 2,
      color: "F",
      marked: false,
    },
    {
      position: "M",
      answer: "M",
      face: "R",
      cell: 0,
      color: "R",
      marked: false,
    },
  ],
  answer: "C",
  markedFace: "U",
};

describe("CubieCubeView", () => {
  it("renders six faces with one marked sticker", () => {
    const { container } = render(<CubieCubeView round={round} />);

    expect(container.querySelectorAll("[data-cube-face]")).toHaveLength(6);
    expect(container.querySelectorAll('[data-marked="true"]')).toHaveLength(1);
    expect(
      screen.getByRole("img", {
        name: /Corner showing white, green, and red stickers/,
      }),
    ).toBeTruthy();
  });

  it("rotates with arrow keys and resets to the initial view", () => {
    render(<CubieCubeView round={round} />);
    const view = screen.getByRole("img");
    const cube = view.firstElementChild as HTMLElement;

    expect(cube.style.transform).toBe(
      "rotateX(-35.26deg) rotateY(-45deg)",
    );

    fireEvent.keyDown(view, { key: "ArrowLeft" });
    expect(cube.style.transform).toBe("rotateX(-35.26deg) rotateY(-33deg)");

    fireEvent.keyDown(view, { key: "ArrowUp" });
    expect(cube.style.transform).toBe(
      "rotateX(-47.26deg) rotateY(-33deg)",
    );

    fireEvent.click(screen.getByRole("button", { name: "Reset view" }));
    expect(cube.style.transform).toBe(
      "rotateX(-35.26deg) rotateY(-45deg)",
    );
  });
});
