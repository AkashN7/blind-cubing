import { useCallback, useEffect, useMemo, useRef, useState } from "react";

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

/**
 * Hook for per-pair flashcard generation with history stack.
 *
 * Random mode: each next picks a random item from the subset (with replacement).
 * Sequential mode: each next advances to the following item in the original order.
 * SRS mode: each next computes the next due/new/upcoming item based on current time.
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

      // SRS mode: due → new → upcoming (by nextReviewAt)
      const now = Date.now();

      // Due cards: nextReviewAt <= now (most overdue first)
      let dueItems = availableItems.filter(
        (item) => item.nextReviewAt !== undefined && item.nextReviewAt <= now,
      );
      if (dueItems.length > 0) {
        dueItems.sort((a, b) => (a.nextReviewAt ?? 0) - (b.nextReviewAt ?? 0));
        if (currentItemId) {
          dueItems = dueItems.filter((item) => item.id !== currentItemId);
        }
        if (dueItems.length > 0) return dueItems[0];
      }

      // New cards: nextReviewAt === undefined (treated as due now)
      let newItems = availableItems.filter((item) => item.nextReviewAt === undefined);
      if (newItems.length > 0) {
        if (currentItemId) {
          newItems = newItems.filter((item) => item.id !== currentItemId);
        }
        if (newItems.length > 0) return newItems[0];
      }

      // Upcoming cards: nextReviewAt > now (soonest first)
      let upcomingItems = [...availableItems].sort(
        (a, b) => (a.nextReviewAt ?? 0) - (b.nextReviewAt ?? 0),
      );
      if (currentItemId) {
        upcomingItems = upcomingItems.filter((item) => item.id !== currentItemId);
      }
      return upcomingItems[0] ?? null;
    },
    [],
  );

  // Reset and initialize when resetKey changes (subset change) or items become available for the current resetKey
  useEffect(() => {
    const resetKeyChanged = resetKey !== prevResetKeyRef.current;
    const shouldInitialize = resetKeyChanged || (items.length > 0 && !initializedForResetKeyRef.current);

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
  }, [resetKey, items, flashcardOrder, getNextItem]);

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