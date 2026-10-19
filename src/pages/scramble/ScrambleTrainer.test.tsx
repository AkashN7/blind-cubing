import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ScrambleTrainer } from "./ScrambleTrainer";

vi.mock("@/lib/cube/scramble-trainer", () => ({
  buildExpectedLettersFromScramble: async () => ({
    letters: ["M", "N", "O", "P", "A", "B", "C", "D", "E", "F", "G", "H"],
    summary: "M N O P A B C D E F G H",
    corners: { pieceType: "corner", buffer: "C", cycles: [], targets: [], summary: [] },
    edges: { pieceType: "edge", buffer: "C", cycles: [], targets: [], summary: [] },
  }),
}));

vi.mock("@/lib/cube/wca-scramble", () => ({
  generateScramble: async () => "R U L D",
}));

describe("ScrambleTrainer", () => {
  it("verifies the memo against a known target set and surfaces success", async () => {
    render(<ScrambleTrainer />);

    await screen.findByText("12");

    const textarea = screen.getByPlaceholderText(/Example: A B C D or AB CD EF/i);
    fireEvent.change(textarea, { target: { value: "M N O P A B C D E F G H" } });
    fireEvent.click(screen.getByRole("button", { name: /Verify memo/i }));

    expect(screen.getByText(/Correct — you captured/i)).toBeTruthy();
  });

  it("reveals the correct target letters and cycle teaching panel", async () => {
    render(<ScrambleTrainer />);

    await screen.findByText("R U L D");

    fireEvent.click(screen.getByRole("button", { name: /Reveal solution/i }));

    expect(screen.getByText(/Correct target letters/i)).toBeTruthy();
    expect(screen.getByText(/Cycle teaching reveal/i)).toBeTruthy();
  });
});
