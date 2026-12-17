import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  CubieTrainerRound,
  CubieTrainingMode,
} from "@/lib/cube/cubie-trainer";
import { useSettingsStore } from "@/stores/settings-store";
import { CubieTrainer } from "./CubieTrainer";

const { createRoundMock, recordAttemptMock, toastErrorMock } = vi.hoisted(
  () => ({
    createRoundMock: vi.fn(),
    recordAttemptMock: vi.fn(),
    toastErrorMock: vi.fn(),
  }),
);

vi.mock("@/lib/cube/cubie-trainer", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/cube/cubie-trainer")>();
  return { ...actual, createCubieRound: createRoundMock };
});

vi.mock("@/lib/cube/cubie-attempts", () => ({
  recordCubieAttempt: recordAttemptMock,
}));

vi.mock("sonner", () => ({
  toast: { error: toastErrorMock },
}));

const cornerRound: CubieTrainerRound = {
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
      cell: 0,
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

const edgeRound: CubieTrainerRound = {
  pieceType: "edge",
  piece: "UF",
  slot: 0,
  slotName: "UF",
  orientation: 0,
  camera: { yaw: 0, pitch: -20 },
  visibleFaces: ["U", "F"],
  stickers: [
    {
      position: "C",
      answer: "C",
      face: "U",
      cell: 7,
      color: "U",
      marked: true,
    },
    {
      position: "I",
      answer: "I",
      face: "F",
      cell: 1,
      color: "F",
      marked: false,
    },
  ],
  answer: "C",
  markedFace: "U",
};

function answerInput() {
  return screen.getByRole("textbox", { name: "Marked sticker letter" });
}

function feedback() {
  return screen.getByRole("status");
}

describe("CubieTrainer", () => {
  beforeEach(() => {
    useSettingsStore.setState({ cubieTrainingMode: "both" });
    createRoundMock.mockReset();
    createRoundMock.mockImplementation(
      ({ mode }: { mode: CubieTrainingMode }) => ({
        ...(mode === "edges" ? edgeRound : cornerRound),
      }),
    );
    recordAttemptMock.mockReset();
    recordAttemptMock.mockResolvedValue(1);
    toastErrorMock.mockReset();
  });

  it("shows the marked sticker and accepts a correct answer before advancing", async () => {
    const user = userEvent.setup();
    render(<CubieTrainer />);

    expect(createRoundMock).toHaveBeenCalledWith({ mode: "both" });
    expect(
      screen.getByRole("img", {
        name: /Corner showing white, green, and red stickers/,
      }),
    ).toBeTruthy();

    const markedCell = document.querySelector<HTMLElement>(
      '[data-marked="true"]',
    );
    expect(markedCell).toBeTruthy();
    expect(markedCell?.style.backgroundColor).toBe("rgb(248, 250, 252)");

    await user.type(answerInput(), "c{Enter}");

    expect(feedback().textContent).toMatch(/Correct/);
    expect(feedback().textContent).toMatch(/C \(UFR\)/);
    expect((answerInput() as HTMLInputElement).value).toBe("C");
    expect(createRoundMock).toHaveBeenCalledTimes(1);

    await user.keyboard("{Enter}");

    expect(createRoundMock).toHaveBeenCalledTimes(2);
    expect((answerInput() as HTMLInputElement).value).toBe("");
    expect(feedback().textContent).toBe("");
  });

  it("keeps the same piece after a wrong answer and allows a retry", async () => {
    const user = userEvent.setup();
    render(<CubieTrainer />);
    const before = screen.getByRole("img").getAttribute("aria-label");

    await user.type(answerInput(), "a{Enter}");

    expect(feedback().textContent).toMatch(/Not quite/);
    expect((answerInput() as HTMLInputElement).value).toBe("");
    expect(createRoundMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe(before);
    expect(document.activeElement).toBe(answerInput());

    await user.type(answerInput(), "c{Enter}");

    expect(feedback().textContent).toMatch(/Correct/);
    expect(createRoundMock).toHaveBeenCalledTimes(1);
  });

  it("asks for a letter when the input is empty", async () => {
    const user = userEvent.setup();
    render(<CubieTrainer />);

    await user.click(screen.getByRole("button", { name: "Check" }));

    expect(feedback().textContent).toMatch(/Type a letter from A to X/);
    expect(createRoundMock).toHaveBeenCalledTimes(1);
  });

  it("filters to a single valid Speffz letter", async () => {
    const user = userEvent.setup();
    render(<CubieTrainer />);

    await user.type(answerInput(), "z");
    expect((answerInput() as HTMLInputElement).value).toBe("");

    await user.type(answerInput(), "x");
    expect((answerInput() as HTMLInputElement).value).toBe("X");
  });

  it("persists the mode and starts a round for it", async () => {
    const user = userEvent.setup();
    render(<CubieTrainer />);

    await user.click(screen.getByRole("tab", { name: "Edges" }));

    expect(useSettingsStore.getState().cubieTrainingMode).toBe("edges");
    expect(createRoundMock).toHaveBeenLastCalledWith({ mode: "edges" });
    expect(
      screen.getByRole("img", {
        name: /Edge showing white and green stickers/,
      }),
    ).toBeTruthy();
    expect((answerInput() as HTMLInputElement).value).toBe("");

    await user.type(answerInput(), "c{Enter}");
    await waitFor(() => expect(recordAttemptMock).toHaveBeenCalledTimes(1));
    expect(recordAttemptMock).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "edge",
        pieceType: "edge",
        markedSticker: "C",
        correctAnswer: "C",
        userAnswer: "C",
        correct: true,
      }),
    );
  });

  it("records wrong and correct checks with elapsed time", async () => {
    const user = userEvent.setup();
    render(<CubieTrainer />);

    await user.type(answerInput(), "a{Enter}");
    await waitFor(() => expect(recordAttemptMock).toHaveBeenCalledTimes(1));
    expect(recordAttemptMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        timestamp: expect.any(Number),
        mode: "both",
        pieceType: "corner",
        markedSticker: "C",
        correctAnswer: "C",
        userAnswer: "A",
        correct: false,
        elapsedMs: expect.any(Number),
      }),
    );

    await user.type(answerInput(), "c{Enter}");
    await waitFor(() => expect(recordAttemptMock).toHaveBeenCalledTimes(2));
    expect(recordAttemptMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        mode: "both",
        pieceType: "corner",
        markedSticker: "C",
        correctAnswer: "C",
        userAnswer: "C",
        correct: true,
        elapsedMs: expect.any(Number),
      }),
    );

    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("button", { name: "Check" }));
    expect(recordAttemptMock).toHaveBeenCalledTimes(2);
  });

  it("explains that attempts are stored locally in Statistics", () => {
    render(<CubieTrainer />);

    expect(
      screen.getByText(/recorded locally and appear in Statistics/i),
    ).toBeTruthy();
    expect(screen.queryByText(/does not yet record/i)).toBeNull();
  });

  it("reports recording failures without breaking feedback", async () => {
    recordAttemptMock.mockRejectedValueOnce(new Error("storage failed"));
    const user = userEvent.setup();
    render(<CubieTrainer />);

    await user.type(answerInput(), "a{Enter}");

    await waitFor(() =>
      expect(toastErrorMock).toHaveBeenCalledWith(
        "Could not record this cubie attempt.",
      ),
    );
    expect(feedback().textContent).toMatch(/Not quite/);
  });

  it("starts a fresh round from New piece", async () => {
    const user = userEvent.setup();
    render(<CubieTrainer />);
    await user.type(answerInput(), "a");

    await user.click(screen.getByRole("button", { name: "New piece" }));

    expect(createRoundMock).toHaveBeenCalledTimes(2);
    expect((answerInput() as HTMLInputElement).value).toBe("");
    expect(document.activeElement).toBe(answerInput());
  });
});
