import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatReviewDue } from "@/lib/algorithms/spaced-repetition";

interface TrainerItem {
  id: string;
  nextReviewAt?: number;
  status?: string;
  interval?: number;
}

export type FlashcardOrder = "random" | "sequential" | "srs";

interface UseFlashcardOrderOptions<T extends TrainerItem> {
  items: T[];
  flashcardOrder: FlashcardOrder;
  resetKey: string | number | null; // changes when the subset changes
}

interface UseFlashcardOrderReturn<T extends TrainerItem> {
  currentItem: T | null;
  currentIndex: number;
  history: string[];
  canGoPrevious: boolean;
  canGoNext: boolean;
  goNext: () => void;
  goPrevious: () => void;
  reset: () => void;
}

function pickRandom<T>(items: readonly T[]): T | null {
  if (items.length === 0) return null;
  return items[Math.floor(Math.random() * items.length)];
}

/**
 * Hook for per-pair flashcard generation with history stack.
 *
 * Random mode: each next picks a random item from the subset (with replacement).
 * Sequential mode: each next advances to the following item in the original order.
 * SRS mode: each next computes the next due/new/upcoming item based on current time.
 *   - Overdue cards are shown oldest-first by timestamp
 *   - New cards are chosen randomly
 *   - Upcoming cards are chosen randomly within the soonest displayed due-date group
 *   - Next button is disabled at end of history until submit
 *   - Previous navigates back through exact history
 *   - After submitting, next advances to next scheduled item
 * Previous button navigates back through exact history.
 * When resetKey changes (new subset), fully resets and starts fresh. Live item
 * updates keep the current position so database writes do not restart the session.
 */
export function useFlashcardOrder<T extends TrainerItem>({
  items,
  flashcardOrder,
  resetKey,
}: UseFlashcardOrderOptions<T>): UseFlashcardOrderReturn<T> {
  const [history, setHistory] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const positionRef = useRef(0); // tracks position for sequential mode
  const prevResetKeyRef = useRef(resetKey);
  const initializedForResetKeyRef = useRef(false);

  // getNextItem: pure function to determine the next item based on order
  const getNextItem = useCallback(
    (availableItems: T[], order: FlashcardOrder, pos: number, currentItemId: string | null): T | null => {
      if (availableItems.length === 0) return null;

      if (order === "random") {
        const randomIndex = Math.floor(Math.random() * availableItems.length);
        return availableItems[randomIndex];
      }

      if (order === "sequential") {
        const index = ((pos % availableItems.length) + availableItems.length) % availableItems.length;
        return availableItems[index];
      }

      // SRS mode: due → new → upcoming.
      const now = Date.now();
      const isNotCurrent = (item: T) => !currentItemId || item.id !== currentItemId;

      // Due cards: most overdue first. Ties keep their original order so
      // working through the due queue stays deterministic.
      const dueItems = availableItems
        .filter(
          (item) =>
            item.nextReviewAt !== undefined &&
            item.nextReviewAt <= now &&
            isNotCurrent(item),
        )
        .sort((a, b) => (a.nextReviewAt ?? 0) - (b.nextReviewAt ?? 0));
      if (dueItems.length > 0) return dueItems[0];

      // New cards: all are treated as due now, so pick one at random.
      const newItem = pickRandom(
        availableItems.filter(
          (item) => item.nextReviewAt === undefined && isNotCurrent(item),
        ),
      );
      if (newItem) return newItem;

      // Upcoming cards: pick randomly within the soonest due-date group. The
      // group is the same text the trainer displays (minutes, hours, or a
      // calendar date), so cards shown with the same due label are shuffled.
      const upcomingItems = availableItems.filter(
        (item) =>
          item.nextReviewAt !== undefined &&
          item.nextReviewAt > now &&
          isNotCurrent(item),
      );
      if (upcomingItems.length === 0) return null;

      const earliestUpcomingAt = upcomingItems.reduce(
        (earliest, item) => Math.min(earliest, item.nextReviewAt ?? Infinity),
        Infinity,
      );
      const earliestGroup = formatReviewDue(earliestUpcomingAt, now);
      return pickRandom(
        upcomingItems.filter(
          (item) =>
            item.nextReviewAt !== undefined &&
            formatReviewDue(item.nextReviewAt, now) === earliestGroup,
        ),
      );
    },
    [],
  );

  // Reset and initialize when resetKey changes (subset change), when items
  // become available for the current resetKey, or when live data removes the
  // current item from the list. Keeping the current position otherwise avoids
  // restarting the session after ordinary database writes.
  useEffect(() => {
    const resetKeyChanged = resetKey !== prevResetKeyRef.current;
    const currentId =
      currentIndex >= 0 && currentIndex < history.length
        ? history[currentIndex]
        : null;
    const currentItemUnavailable =
      initializedForResetKeyRef.current &&
      items.length > 0 &&
      currentId !== null &&
      !items.some((item) => item.id === currentId);
    const shouldInitialize =
      resetKeyChanged ||
      (items.length > 0 && !initializedForResetKeyRef.current) ||
      currentItemUnavailable;

    if (resetKeyChanged) {
      prevResetKeyRef.current = resetKey;
      initializedForResetKeyRef.current = false;
    }

    if (shouldInitialize && items.length > 0) {
      initializedForResetKeyRef.current = true;
      setHistory([]);
      setCurrentIndex(-1);
      positionRef.current = 0;

      const nextItem = getNextItem(items, flashcardOrder, 0, null);
      if (nextItem) {
        setHistory([nextItem.id]);
        setCurrentIndex(0);
      }
    }
  }, [
    currentIndex,
    flashcardOrder,
    getNextItem,
    history,
    items,
    resetKey,
  ]);

  // Derive currentItem from live items array by ID to always reflect latest DB state
  const currentItem = currentIndex >= 0 && currentIndex < history.length
    ? items.find((item) => item.id === history[currentIndex]) ?? null
    : null;

  // canGoPrevious: true if there's history before current position
  const canGoPrevious = currentIndex > 0;

  // canGoNext: 
  // - If not at end of history: always true (navigating forward in history)
  // - If at end of history: true for random/sequential, false for SRS (must submit first)
  const canGoNext = useMemo(() => {
    if (items.length === 0) return false;
    const atEnd = currentIndex === history.length - 1;
    if (!atEnd) return true; // navigating forward in history
    if (flashcardOrder !== "srs") return true; // random/sequential always allowed at end
    return false; // SRS at end: disabled until submit
  }, [items, flashcardOrder, history.length, currentIndex]);

  const goNext = useCallback(() => {
    if (items.length === 0) return;

    const atEnd = currentIndex === history.length - 1;

    if (!atEnd) {
      // Navigating forward in history
      setCurrentIndex((prev) => prev + 1);
      return;
    }

    // At end of history: generate new item
    // Advance position for sequential mode
    if (flashcardOrder === "sequential") {
      positionRef.current += 1;
    }

    // Get next item (exclude current for SRS)
    const nextItem = getNextItem(items, flashcardOrder, positionRef.current, currentItem?.id ?? null);
    if (nextItem) {
      setHistory((prev) => [...prev, nextItem.id]);
      setCurrentIndex((prev) => prev + 1);
    }
  }, [currentIndex, history.length, currentItem, flashcardOrder, getNextItem, items]);

  const goPrevious = useCallback(() => {
    if (currentIndex <= 0) return; // No history to go back to

    setCurrentIndex((prev) => prev - 1);
    // For sequential mode, adjust position back so forward navigation is correct
    if (flashcardOrder === "sequential") {
      positionRef.current -= 1;
    }
  }, [flashcardOrder, currentIndex]);

  const reset = useCallback(() => {
    setHistory([]);
    setCurrentIndex(-1);
    positionRef.current = 0;
  }, []);

  return {
    currentItem,
    currentIndex,
    history,
    canGoPrevious,
    canGoNext,
    goNext,
    goPrevious,
    reset,
  };
}