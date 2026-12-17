import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ScrambleTrainer } from "./ScrambleTrainer";

const {
  buildTarget,
  verifyTarget,
  settings,
  target,
  verifiedResult,
  recordAttemptMock,
  toastErrorMock,
} = vi.hoisted(() => {
    const target = {
      edges: ["J", "V", "T", "B", "A", "D"],
      corners: ["B", "A", "D", "K", "W", "Q"],
      edgeFlips: ["A"],
      cornerTwists: [{ letter: "V", direction: "ccw" }],
      parity: true,
      buffers: { corner: "C", edge: "C" },
      parityEdgeSwap: "B",
      cornerTrace: {
        pieceType: "corner",
        buffer: "C",
        cycles: [],
        targets: ["B", "A", "D", "K", "W", "Q"],
        summary: ["B→A | A→D | D→K | K→W | W→Q"],
      },
      edgeTrace: {
        pieceType: "edge",
        buffer: "C",
        cycles: [],
        targets: ["J", "V", "T", "B", "A", "D"],
        summary: ["C→J | J→V | V→T | T→B | B→A | A→D | D→C"],
      },
      cornerData: {
        pieces: Array.from({ length: 8 }, (_, index) => index),
        orientation: Array(8).fill(0),
      },
      edgeData: {
        pieces: Array.from({ length: 12 }, (_, index) => index),
        orientation: Array(12).fill(0),
      },
    };

    const verifiedResult = {
      valid: true,
      supported: true,
      sections: {
        edges: {
          valid: true,
          message: "Memo path matches.",
          expected: [],
          actual: [],
          missing: [],
          extras: [],
        },
        corners: {
          valid: true,
          message: "Memo path matches.",
          expected: [],
          actual: [],
          missing: [],
          extras: [],
        },
        edgeFlips: {
          valid: true,
          message: "Edge flips correct.",
          expected: [],
          actual: [],
          missing: [],
          extras: [],
        },
        cornerTwists: {
          valid: true,
          message: "Corner twists correct.",
          expected: [],
          actual: [],
          missing: [],
          extras: [],
        },
      },
      cycleSummary: { corners: [], edges: [] },
      diagnostics: ["All memo sections match."],
      summary: "Correct — every memo section matches the scramble.",
    };

    return {
      buildTarget: vi.fn(),
      verifyTarget: vi.fn(),
      settings: {
        primaryMethod: "3style",
        cornerBuffer: "C",
        edgeBuffer: "C",
        parityEdgeSwap: "B",
      },
      target,
      verifiedResult,
      recordAttemptMock: vi.fn(),
      toastErrorMock: vi.fn(),
    };
  });

vi.mock("@/lib/cube/scramble-trainer", () => ({
  buildExpectedLettersFromScramble: buildTarget,
  formatMemoSequence: (letters: string[]) => {
    const groups: string[] = [];
    for (let index = 0; index < letters.length; index += 2) {
      groups.push(letters.slice(index, index + 2).join(""));
    }
    return groups.join(" ");
  },
  formatCornerTwists: (
    twists: { letter: string; direction: string }[],
  ) => twists.map(({ letter, direction }) => `${letter} ${direction}`).join(", "),
}));

vi.mock("@/lib/verification/verifier", () => ({
  verifyMemoTarget: verifyTarget,
}));

vi.mock("@/lib/cube/scramble-attempts", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/cube/scramble-attempts")>();
  return { ...actual, recordScrambleAttempt: recordAttemptMock };
});

vi.mock("sonner", () => ({
  toast: { error: toastErrorMock },
}));

vi.mock("@/lib/cube/wca-scramble", () => ({
  generateScramble: async () => "R U L D",
}));

vi.mock("@/stores/settings-store", () => ({
  useSettingsStore: (selector: (state: typeof settings) => unknown) =>
    selector(settings),
}));

describe("ScrambleTrainer", () => {
  beforeEach(() => {
    settings.primaryMethod = "3style";
    settings.cornerBuffer = "C";
    settings.edgeBuffer = "C";
    settings.parityEdgeSwap = "B";
    buildTarget.mockReset();
    buildTarget.mockResolvedValue(target);
    verifyTarget.mockReset();
    verifyTarget.mockReturnValue(verifiedResult);
    recordAttemptMock.mockReset();
    recordAttemptMock.mockResolvedValue(1);
    toastErrorMock.mockReset();
  });

  it("shows settings-driven context without page-level selectors", async () => {
    render(<ScrambleTrainer />);

    await screen.findByText("R U L D");

    const cubeNet = await screen.findByRole("img", {
      name: /scrambled cube net/i,
    });
    expect(
      cubeNet.closest("[data-scramble]")?.getAttribute("data-scramble"),
    ).toBe("R U L D");
    expect(screen.getByText("3-Style")).toBeTruthy();
    expect(screen.getByText("C (UFR)")).toBeTruthy();
    expect(screen.getByText("C (UF)")).toBeTruthy();
    expect(screen.queryByText("Target count")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    await waitFor(() =>
      expect(buildTarget).toHaveBeenCalledWith("R U L D", "3style", {
        corner: "C",
        edge: "C",
        parityEdgeSwap: "B",
      }),
    );
  });

  it("passes non-default buffers and parity swap to the tracer", async () => {
    settings.cornerBuffer = "A";
    settings.edgeBuffer = "U";
    settings.parityEdgeSwap = "D";

    render(<ScrambleTrainer />);

    await screen.findByText("R U L D");

    expect(screen.getByText("A (UBL)")).toBeTruthy();
    expect(screen.getByText("U (DF)")).toBeTruthy();
    await waitFor(() =>
      expect(buildTarget).toHaveBeenCalledWith("R U L D", "3style", {
        corner: "A",
        edge: "U",
        parityEdgeSwap: "D",
      }),
    );
  });

  it("does not auto-pass and verifies each section separately", async () => {
    render(<ScrambleTrainer />);

    await screen.findByText("R U L D");
    expect(
      screen.getByRole("button", { name: "New scramble" }).textContent,
    ).toBe("New scramble");
    expect(
      screen.getByRole("button", { name: "Verify memo" }).textContent,
    ).toBe("Verify memo");
    expect(
      screen.getByRole("button", { name: "Reveal solution" }).textContent,
    ).toBe("Reveal solution");
    expect(screen.queryByText(/move between fields/)).toBeNull();
    expect(screen.queryByText(/focus memo/)).toBeNull();
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: /Verify memo/i }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    );

    expect(verifyTarget).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Edge memo"), {
      target: { value: "JV TB AD" },
    });
    fireEvent.change(screen.getByLabelText("Corner memo"), {
      target: { value: "BA DK WQ" },
    });
    fireEvent.change(screen.getByLabelText("Edge flips"), {
      target: { value: "A" },
    });
    fireEvent.change(screen.getByLabelText("Corner twists"), {
      target: { value: "V ccw" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Verify memo/i }));

    expect(verifyTarget).toHaveBeenCalledWith(
      {
        edges: "JV TB AD",
        corners: "BA DK WQ",
        edgeFlips: "A",
        cornerTwists: "V ccw",
      },
      "3style",
      target,
    );
    expect(
      screen.getByRole("img", { name: "Edges: Memo path matches." }),
    ).toBeTruthy();
    expect(
      screen.getByRole("img", { name: "Corners: Memo path matches." }),
    ).toBeTruthy();
    expect(
      screen.getByRole("img", {
        name: "Edge flips: Edge flips correct.",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("img", {
        name: "Corner twists: Corner twists correct.",
      }),
    ).toBeTruthy();
    expect(
      screen.queryByText(/Correct — every memo section matches/i),
    ).toBeNull();

    verifyTarget.mockReturnValueOnce({
      ...verifiedResult,
      valid: false,
      sections: {
        ...verifiedResult.sections,
        edges: {
          ...verifiedResult.sections.edges,
          valid: false,
          message: "Missing targets: C.",
        },
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /Verify memo/i }));
    expect(
      screen.getByRole("img", { name: "Edges: Missing targets: C." }),
    ).toBeTruthy();

    expect(screen.queryByText("Parity")).toBeNull();
  });

  it("reveals sectioned memo and cycle trace", async () => {
    render(<ScrambleTrainer />);

    await screen.findByText("R U L D");
    const reveal = screen.getByRole("button", { name: /Reveal solution/i });
    await waitFor(() =>
      expect((reveal as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(reveal);

    expect(screen.getByText("Edge memo")).toBeTruthy();
    expect(screen.getByText("JV TB AD")).toBeTruthy();
    expect(screen.getByText("BA DK WQ")).toBeTruthy();

    const cycleTrace = screen.getByText("Cycle trace").parentElement!;
    expect(within(cycleTrace).getByText("Corners")).toBeTruthy();
    expect(within(cycleTrace).getByText("Edges")).toBeTruthy();
    expect(
      within(cycleTrace).getByText("B→A | A→D | D→K | K→W | W→Q"),
    ).toBeTruthy();
    expect(
      within(cycleTrace).getByText(
        "C→J | J→V | V→T | T→B | B→A | A→D | D→C",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Corner trace:/)).toBeNull();
    expect(screen.queryByText(/Edge trace:/)).toBeNull();
  });

  it("shows a placeholder and disables actions for OP/M2", async () => {
    settings.primaryMethod = "op";

    render(<ScrambleTrainer />);

    await screen.findByText("R U L D");

    expect(
      await screen.findByRole("img", { name: /scrambled cube net/i }),
    ).toBeTruthy();
    expect(
      screen.getByText(/available for 3-Style only/i),
    ).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /Verify memo/i }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: /Reveal solution/i }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(buildTarget).not.toHaveBeenCalled();
  });

  it("records one attempt per unique verification submission", async () => {
    render(<ScrambleTrainer />);

    await screen.findByText("R U L D");
    const verify = screen.getByRole("button", { name: /Verify memo/i });
    await waitFor(() => expect((verify as HTMLButtonElement).disabled).toBe(false));

    fireEvent.change(screen.getByLabelText("Edge memo"), {
      target: { value: "JV TB AD" },
    });
    fireEvent.change(screen.getByLabelText("Corner memo"), {
      target: { value: "BA DK WQ" },
    });
    fireEvent.change(screen.getByLabelText("Edge flips"), {
      target: { value: "A" },
    });
    fireEvent.change(screen.getByLabelText("Corner twists"), {
      target: { value: "V ccw" },
    });

    fireEvent.click(verify);
    await waitFor(() => expect(recordAttemptMock).toHaveBeenCalledTimes(1));
    expect(recordAttemptMock).toHaveBeenCalledWith(
      expect.objectContaining({
        timestamp: expect.any(Number),
        scramble: "R U L D",
        method: "3style",
        buffers: { corner: "C", edge: "C", parityEdgeSwap: "B" },
        edgesInput: "JV TB AD",
        cornersInput: "BA DK WQ",
        flipsInput: "A",
        twistsInput: "V ccw",
        result: {
          edges: true,
          corners: true,
          flips: true,
          twists: true,
          parity: true,
        },
        valid: true,
        errorTypes: [],
        elapsedMs: expect.any(Number),
        solutionShown: false,
      }),
    );

    fireEvent.click(verify);
    expect(recordAttemptMock).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText("Edge memo"), {
      target: { value: "J" },
    });
    verifyTarget.mockReturnValueOnce({
      ...verifiedResult,
      valid: false,
      sections: {
        ...verifiedResult.sections,
        edges: {
          ...verifiedResult.sections.edges,
          valid: false,
          message: "At position 1, expected J but got D.",
          actual: ["D"],
        },
      },
    });
    fireEvent.click(verify);
    await waitFor(() => expect(recordAttemptMock).toHaveBeenCalledTimes(2));
    expect(recordAttemptMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        edgesInput: "J",
        valid: false,
        errorTypes: ["wrong_target"],
        result: {
          edges: false,
          corners: true,
          flips: true,
          twists: true,
          parity: false,
        },
      }),
    );
  });

  it("reports recording failures without breaking verification feedback", async () => {
    recordAttemptMock.mockRejectedValueOnce(new Error("storage failed"));

    render(<ScrambleTrainer />);

    await screen.findByText("R U L D");
    const verify = screen.getByRole("button", { name: /Verify memo/i });
    await waitFor(() => expect((verify as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(screen.getByLabelText("Edge memo"), {
      target: { value: "JV TB AD" },
    });
    fireEvent.change(screen.getByLabelText("Corner memo"), {
      target: { value: "BA DK WQ" },
    });
    fireEvent.change(screen.getByLabelText("Edge flips"), {
      target: { value: "A" },
    });
    fireEvent.change(screen.getByLabelText("Corner twists"), {
      target: { value: "V ccw" },
    });

    fireEvent.click(verify);

    await waitFor(() =>
      expect(toastErrorMock).toHaveBeenCalledWith(
        "Could not record this scramble attempt.",
      ),
    );
    expect(
      screen.getByRole("img", { name: "Edges: Memo path matches." }),
    ).toBeTruthy();
  });
});
