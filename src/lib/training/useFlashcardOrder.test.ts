import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFlashcardOrder, type FlashcardOrder } from "./useFlashcardOrder";

interface TestItem {
  id: string;
  status?: string;
  nextReviewAt?: number;
}

function renderOrder(
  initialItems: TestItem[],
  initialResetKey: string | null = "subset-a",
  flashcardOrder: FlashcardOrder = "sequential",
) {
  return renderHook(
    ({ items, resetKey }: { items: TestItem[]; resetKey: string | null }) =>
      useFlashcardOrder({ items, flashcardOrder, resetKey }),
    {
      initialProps: { items: initialItems, resetKey: initialResetKey },
    },
  );
}

describe("useFlashcardOrder", () => {
  it("starts on the first item of the current list", () => {
    const { result } = renderOrder([{ id: "a" }, { id: "b" }]);

    expect(result.current.currentItem?.id).toBe("a");
    expect(result.current.currentIndex).toBe(0);
  });

  it("recovers when the current item disappears from live data", () => {
    const { result, rerender } = renderOrder([{ id: "a" }, { id: "b" }]);

    expect(result.current.currentItem?.id).toBe("a");

    rerender({ items: [{ id: "b" }, { id: "c" }], resetKey: "subset-a" });

    expect(result.current.currentItem?.id).toBe("b");
    expect(result.current.currentIndex).toBe(0);
    expect(result.current.history).toEqual(["b"]);
  });

  it("keeps the current position when live data updates the same items", () => {
    const { result, rerender } = renderOrder([
      { id: "a", status: "new" },
      { id: "b", status: "new" },
    ]);

    act(() => result.current.goNext());
    expect(result.current.currentItem?.id).toBe("b");

    rerender({
      items: [
        { id: "a", status: "reviewing" },
        { id: "b", status: "reviewing" },
      ],
      resetKey: "subset-a",
    });

    expect(result.current.currentItem?.id).toBe("b");
    expect(result.current.currentIndex).toBe(1);
    expect(result.current.currentItem?.status).toBe("reviewing");
  });

  it("still resets when the subset changes", () => {
    const { result, rerender } = renderOrder([{ id: "a" }, { id: "b" }]);

    rerender({ items: [{ id: "c" }, { id: "d" }], resetKey: "subset-b" });

    expect(result.current.currentItem?.id).toBe("c");
    expect(result.current.history).toEqual(["c"]);
  });
});

describe("useFlashcardOrder SRS ordering", () => {
  const NOW = new Date(2026, 0, 1, 12, 0, 0).getTime();
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("walks due cards from most overdue to least overdue without randomizing", () => {
    const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0.99);
    const items = [
      { id: "recent", nextReviewAt: NOW - MINUTE },
      { id: "oldest", nextReviewAt: NOW - 3 * HOUR },
      { id: "middle", nextReviewAt: NOW - 30 * MINUTE },
    ];

    const { result, rerender } = renderOrder(items, "subset-a", "srs");

    expect(result.current.currentItem?.id).toBe("oldest");

    rerender({
      items: items.map((item) =>
        item.id === "oldest" ? { ...item, nextReviewAt: NOW + DAY } : item,
      ),
      resetKey: "subset-a",
    });
    act(() => result.current.goNext());
    expect(result.current.currentItem?.id).toBe("middle");

    rerender({
      items: items.map((item) =>
        item.id === "middle" || item.id === "oldest"
          ? { ...item, nextReviewAt: NOW + DAY }
          : item,
      ),
      resetKey: "subset-a",
    });
    act(() => result.current.goNext());
    expect(result.current.currentItem?.id).toBe("recent");
    expect(randomSpy).not.toHaveBeenCalled();
  });

  it("keeps equal due timestamps in their original order", () => {
    const items = [
      { id: "first", nextReviewAt: NOW - MINUTE },
      { id: "second", nextReviewAt: NOW - MINUTE },
    ];

    const { result } = renderOrder(items, "subset-a", "srs");

    expect(result.current.currentItem?.id).toBe("first");
    act(() => result.current.goNext());
    expect(result.current.currentItem?.id).toBe("second");
  });

  it("shows due cards before new and upcoming cards", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const items = [
      { id: "new" },
      { id: "upcoming", nextReviewAt: NOW + 10 * MINUTE },
      { id: "due", nextReviewAt: NOW - MINUTE },
    ];

    const { result } = renderOrder(items, "subset-a", "srs");

    expect(result.current.currentItem?.id).toBe("due");
  });

  it("picks randomly among new cards", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);

    const { result } = renderOrder(
      [{ id: "first" }, { id: "second" }, { id: "third" }],
      "subset-a",
      "srs",
    );

    expect(result.current.currentItem?.id).toBe("third");
  });

  it("groups upcoming cards due in less than a minute", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const items = [
      { id: "soon-a", nextReviewAt: NOW + 10_000 },
      { id: "soon-b", nextReviewAt: NOW + 50_000 },
      { id: "later", nextReviewAt: NOW + 2 * MINUTE },
    ];

    const { result } = renderOrder(items, "subset-a", "srs");

    expect(result.current.currentItem?.id).toBe("soon-b");
  });

  it("groups upcoming cards with the same minute label", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const items = [
      { id: "ten-a", nextReviewAt: NOW + 9 * MINUTE + 1_000 },
      { id: "ten-b", nextReviewAt: NOW + 9 * MINUTE + 59_000 },
      { id: "thirty", nextReviewAt: NOW + 30 * MINUTE },
    ];

    const { result } = renderOrder(items, "subset-a", "srs");

    expect(result.current.currentItem?.id).toBe("ten-b");
  });

  it("groups calendar-date cards by their displayed date", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const items = [
      { id: "day-one-morning", nextReviewAt: NOW + DAY + HOUR },
      { id: "day-one-evening", nextReviewAt: NOW + DAY + 7 * HOUR },
      { id: "day-two", nextReviewAt: NOW + 2 * DAY },
    ];

    const { result } = renderOrder(items, "subset-a", "srs");

    expect(result.current.currentItem?.id).toBe("day-one-evening");
  });

  it("excludes the current card from the upcoming group", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const items = [
      { id: "a", nextReviewAt: NOW + 10 * MINUTE },
      { id: "b", nextReviewAt: NOW + 10 * MINUTE },
    ];

    const { result } = renderOrder(items, "subset-a", "srs");

    expect(result.current.currentItem?.id).toBe("a");
    act(() => result.current.goNext());
    expect(result.current.currentItem?.id).toBe("b");
  });
});
