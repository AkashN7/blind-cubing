import "fake-indexeddb/auto";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TimerPage } from "./TimerPage";
import { db } from "@/db/database";
import { useSessionStore } from "@/stores/session-store";

const { settingsState, scrambleState } = vi.hoisted(() => ({
  settingsState: {
    timerHoldDurationMs: 300,
    timerMultiPhase: true,
  },
  scrambleState: {
    next: null as Promise<string> | null,
  },
}));

vi.mock("@/stores/settings-store", () => ({
  useSettingsStore: (selector: (state: typeof settingsState) => unknown) =>
    selector(settingsState),
}));

vi.mock("@/lib/cube/wca-scramble", () => ({
  generateScramble: () =>
    scrambleState.next ?? Promise.resolve("R U R' U'"),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((promiseResolve) => {
    resolve = promiseResolve;
  });
  return { promise, resolve };
}

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

let now = 0;

describe("TimerPage", () => {
  beforeEach(async () => {
    now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());

    settingsState.timerHoldDurationMs = 300;
    settingsState.timerMultiPhase = true;
    scrambleState.next = null;
    useSessionStore.setState({ activeSessionId: null });

    await db.delete();
    await db.open();
  });

  afterEach(async () => {
    cleanup();
    await db.delete();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("creates a timer session and shows the generated scramble", async () => {
    render(<TimerPage />);

    expect(screen.getByRole("heading", { name: "Timer" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy scramble" })).toBeTruthy();
    expect(
      screen.getAllByRole("button", { name: "New scramble" }),
    ).toHaveLength(1);
    await screen.findByText("R U R' U'");
    const cubeNet = await screen.findByRole("img", {
      name: /scrambled cube net/i,
    });
    expect(
      cubeNet.closest("[data-scramble]")?.getAttribute("data-scramble"),
    ).toBe("R U R' U'");
    expect(
      screen.getByRole("button", { name: /^Timer\./ }),
    ).toBeTruthy();

    await waitFor(async () => {
      expect(await db.sessions.count()).toBe(1);
    });

    const [session] = await db.sessions.toArray();
    expect(session).toMatchObject({
      name: "Session 1",
      trainerType: "timer",
    });
  });

  it("opens the enlarged cube net and restores timer focus on close", async () => {
    render(<TimerPage />);
    await screen.findByText("R U R' U'");

    fireEvent.click(
      screen.getByRole("button", { name: "Expand scramble cube net" }),
    );

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("heading", { name: "Scramble diagram" }),
    ).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Timer\./ })).toBe(
        document.activeElement,
      );
    });
  });

  it("hides the cube net during active timer phases", async () => {
    render(<TimerPage />);
    await screen.findByRole("img", { name: /scrambled cube net/i });

    now = 1000;
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.getByText("Hold")).toBeTruthy();
    expect(
      screen.queryByRole("img", { name: /scrambled cube net/i }),
    ).toBeNull();

    now = 1300;
    fireEvent.keyUp(window, { key: " ", code: "Space" });
    expect(screen.getByText("Memorize")).toBeTruthy();
    expect(
      screen.queryByRole("img", { name: /scrambled cube net/i }),
    ).toBeNull();

    now = 5000;
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.getByText("Execute")).toBeTruthy();
    expect(
      screen.queryByRole("img", { name: /scrambled cube net/i }),
    ).toBeNull();

    now = 9000;
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.getByText("Finished")).toBeTruthy();
    await waitFor(() => {
      expect(
        screen.getByRole("img", { name: /scrambled cube net/i }),
      ).toBeTruthy();
    });
  });

  it("records a multi-phase solve with raw time and split timings", async () => {
    render(<TimerPage />);
    await screen.findByText("R U R' U'");
    await waitFor(async () => {
      expect(await db.sessions.count()).toBe(1);
    });

    now = 1000;
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.getByText("Hold")).toBeTruthy();

    now = 1300;
    fireEvent.keyUp(window, { key: " ", code: "Space" });
    expect(screen.getByText("Memorize")).toBeTruthy();

    now = 5000;
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.getByText("Execute")).toBeTruthy();

    now = 9000;
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.getByText("Finished")).toBeTruthy();

    await waitFor(async () => {
      expect(await db.solves.count()).toBe(1);
    });

    const [solve] = await db.solves.toArray();
    expect(solve).toMatchObject({
      trainerType: "timer",
      penalty: "none",
      totalTimeMs: 7700,
      memoTimeMs: 3700,
      execTimeMs: 4000,
      scramble: "R U R' U'",
    });
  });

  it("waits for the next scramble before starting another attempt", async () => {
    render(<TimerPage />);
    await screen.findByText("R U R' U'");
    await waitFor(async () => {
      expect(await db.sessions.count()).toBe(1);
    });

    now = 1000;
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    now = 1300;
    fireEvent.keyUp(window, { key: " ", code: "Space" });
    now = 5000;
    fireEvent.keyDown(window, { key: " ", code: "Space" });

    const nextScramble = deferred<string>();
    scrambleState.next = nextScramble.promise;

    now = 9000;
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.getByText("Finished")).toBeTruthy();
    expect(
      screen
        .getByRole("button", { name: /^Timer\./ })
        .getAttribute("aria-disabled"),
    ).toBe("true");

    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.getByText("Finished")).toBeTruthy();
    expect(screen.queryByText("Hold")).toBeNull();

    nextScramble.resolve("F U R");
    await screen.findByText("F U R");

    fireEvent.keyDown(window, { key: " ", code: "Space" });
    expect(screen.getByText("Hold")).toBeTruthy();
  });

  it("switches the active session from the session manager", async () => {
    await db.sessions.bulkAdd([
      {
        id: "session-1",
        name: "Session 1",
        trainerType: "timer",
        createdAt: 1,
        lastUsedAt: 2,
      },
      {
        id: "session-2",
        name: "Session 2",
        trainerType: "timer",
        createdAt: 2,
        lastUsedAt: 1,
      },
    ]);
    useSessionStore.setState({ activeSessionId: "session-1" });

    render(<TimerPage />);
    await screen.findByText("R U R' U'");

    fireEvent.click(screen.getByRole("button", { name: "Manage" }));
    const sessionTwoRadio = screen.getByRole("radio", {
      name: "Use Session 2",
    });
    const radioNames = () =>
      screen
        .getAllByRole("radio")
        .map((radio) => radio.getAttribute("aria-label"));
    expect(radioNames()).toEqual(["Use Session 1", "Use Session 2"]);

    fireEvent.click(sessionTwoRadio);

    await waitFor(() => {
      expect(useSessionStore.getState().activeSessionId).toBe("session-2");
    });
    expect((sessionTwoRadio as HTMLInputElement).checked).toBe(true);
    expect(radioNames()).toEqual(["Use Session 1", "Use Session 2"]);
    expect(screen.getByRole("heading", { name: "Sessions" })).toBeTruthy();
  });

  it("renames and deletes sessions with their solves", async () => {
    await db.sessions.bulkAdd([
      {
        id: "session-1",
        name: "Session 1",
        trainerType: "timer",
        createdAt: 1,
        lastUsedAt: 1,
      },
      {
        id: "session-2",
        name: "Session 2",
        trainerType: "timer",
        createdAt: 2,
        lastUsedAt: 2,
      },
    ]);
    await db.solves.add({
      sessionId: "session-1",
      trainerType: "timer",
      timestamp: 1,
      totalTimeMs: 5000,
      penalty: "none",
    });
    useSessionStore.setState({ activeSessionId: "session-1" });

    render(<TimerPage />);
    await screen.findByText("R U R' U'");

    fireEvent.click(screen.getByRole("button", { name: "Manage" }));
    expect(screen.getByRole("heading", { name: "Sessions" })).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Name for Session 2"), {
      target: { value: "Race" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Save name for Session 2" }),
    );
    await waitFor(async () => {
      expect((await db.sessions.get("session-2"))?.name).toBe("Race");
    });

    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(
      screen.getByRole("button", { name: "Delete Session 1" }),
    );

    await waitFor(async () => {
      expect(await db.sessions.count()).toBe(1);
      expect(await db.solves.count()).toBe(0);
      expect(useSessionStore.getState().activeSessionId).toBe("session-2");
    });
    expect(confirmSpy).toHaveBeenCalledWith(
      'Delete session "Session 1"? This cannot be undone.',
    );
  });

  it("confirms before deleting a solve", async () => {
    await db.sessions.put({
      id: "session-1",
      name: "Session 1",
      trainerType: "timer",
      createdAt: 1,
      lastUsedAt: 1,
    });
    await db.solves.add({
      sessionId: "session-1",
      trainerType: "timer",
      timestamp: 1,
      totalTimeMs: 5000,
      penalty: "none",
    });
    useSessionStore.setState({ activeSessionId: "session-1" });

    render(<TimerPage />);
    await screen.findByText("R U R' U'");

    fireEvent.click(
      await screen.findByRole("button", { name: /^Solve 1:/ }),
    );

    const confirmSpy = vi
      .spyOn(window, "confirm")
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(async () => {
      expect(await db.solves.count()).toBe(1);
    });
    expect(screen.getByRole("heading", { name: "Solve details" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(async () => {
      expect(await db.solves.count()).toBe(0);
    });
    expect(confirmSpy).toHaveBeenCalledTimes(2);
  });

  it("confirms before removing the last solve", async () => {
    await db.sessions.put({
      id: "session-1",
      name: "Session 1",
      trainerType: "timer",
      createdAt: 1,
      lastUsedAt: 1,
    });
    await db.solves.add({
      sessionId: "session-1",
      trainerType: "timer",
      timestamp: 1,
      totalTimeMs: 5000,
      penalty: "none",
    });
    useSessionStore.setState({ activeSessionId: "session-1" });

    render(<TimerPage />);
    await screen.findByRole("button", { name: /^Solve 1:/ });

    const confirmSpy = vi
      .spyOn(window, "confirm")
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);

    fireEvent.click(screen.getByRole("button", { name: "Undo last" }));
    await waitFor(async () => {
      expect(await db.solves.count()).toBe(1);
    });

    fireEvent.click(screen.getByRole("button", { name: "Undo last" }));
    await waitFor(async () => {
      expect(await db.solves.count()).toBe(0);
    });
    expect(confirmSpy).toHaveBeenCalledTimes(2);
    expect(confirmSpy).toHaveBeenCalledWith(
      "Remove the last solve? This cannot be undone.",
    );
  });

  it("applies a post-solve penalty without rewriting the raw time", async () => {
    render(<TimerPage />);
    await screen.findByText("R U R' U'");
    await waitFor(async () => {
      expect(await db.sessions.count()).toBe(1);
    });

    now = 1000;
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    now = 1300;
    fireEvent.keyUp(window, { key: " ", code: "Space" });
    now = 5000;
    fireEvent.keyDown(window, { key: " ", code: "Space" });
    now = 9000;
    fireEvent.keyDown(window, { key: " ", code: "Space" });

    await waitFor(async () => {
      expect(await db.solves.count()).toBe(1);
    });

    fireEvent.click(
      await screen.findByRole("button", { name: /^Solve 1:/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: "+2" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(async () => {
      const [solve] = await db.solves.toArray();
      expect(solve.penalty).toBe("+2");
      expect(solve.totalTimeMs).toBe(7700);
    });

    expect(
      await screen.findByRole("button", { name: /^Solve 1: 9\.70s/ }),
    ).toBeTruthy();
  });
});
