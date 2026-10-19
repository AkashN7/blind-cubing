import { Brain, Check, ChevronLeft, ChevronRight, Eye } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { db, type MemoPair } from "@/db/database";
import { useMemoPairs, useSubsets } from "@/db/hooks";
import { useSettingsStore } from "@/stores/settings-store";
import {
  calculateMemoReview,
  formatReviewDue,
} from "@/lib/algorithms/spaced-repetition";
import { useTrainerStore } from "@/stores/trainer-store";

export function MemoTrainer() {
  const memoPairs = useMemoPairs();
  const pairs = useMemo(() => memoPairs ?? [], [memoPairs]);
  const subsetQuery = useSubsets("memo");
  const subsets = useMemo(() => subsetQuery ?? [], [subsetQuery]);
  const flashcardOrder = useSettingsStore((state) => state.flashcardOrder);
  const activeSubsetId = useTrainerStore((state) => state.activeSubsetId);
  const setActiveSubsetId = useTrainerStore((state) => state.setActiveSubsetId);
  const activeSubset = subsets.find((subset) => subset.id === activeSubsetId);
  const subsetIds = useMemo(
    () => (activeSubset ? new Set(activeSubset.items) : null),
    [activeSubset],
  );
  const filteredPairs = useMemo(
    () => (subsetIds ? pairs.filter((pair) => subsetIds.has(pair.id)) : pairs),
    [pairs, subsetIds],
  );
  const pairOrderKey = filteredPairs
    .map((pair) =>
      flashcardOrder === "srs"
        ? `${pair.id}:${pair.status}:${pair.nextReviewAt ?? 0}:${pair.interval ?? 0}`
        : pair.id,
    )
    .join("|");
  const pairOrderRef = useRef<{ key: string; ids: string[] } | null>(null);
  const currentOrderKey = `${flashcardOrder}:${pairOrderKey}`;
  if (pairOrderRef.current?.key !== currentOrderKey) {
    const nextPairIds = filteredPairs.map((pair) => pair.id);

    if (flashcardOrder === "random") {
      for (let index = nextPairIds.length - 1; index > 0; index -= 1) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        [nextPairIds[index], nextPairIds[swapIndex]] = [
          nextPairIds[swapIndex],
          nextPairIds[index],
        ];
      }
    } else if (flashcardOrder === "srs") {
      nextPairIds.sort((leftId, rightId) => {
        const left = filteredPairs.find((pair) => pair.id === leftId);
        const right = filteredPairs.find((pair) => pair.id === rightId);
        if (!left || !right) return 0;
        return (left.nextReviewAt ?? 0) - (right.nextReviewAt ?? 0);
      });
    }
    pairOrderRef.current = { key: currentOrderKey, ids: nextPairIds };
  }
  const orderedPairIds = pairOrderRef.current.ids;

  const [activePairId, setActivePairId] = useState<string | null>(
    () => orderedPairIds[0] ?? null,
  );
  const [answer, setAnswer] = useState("");
  const [showAnswer, setShowAnswer] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [sessionStats, setSessionStats] = useState({ correct: 0, incorrect: 0 });
  const answerInputRef = useRef<HTMLInputElement>(null);
  const revealedPairIdRef = useRef<string | null>(null);

  const currentPairId =
    activePairId && orderedPairIds.includes(activePairId)
      ? activePairId
      : orderedPairIds[0];
  const activePair = filteredPairs.find((pair) => pair.id === currentPairId) ?? null;
  const activePairKey = activePair?.id ?? null;

  useEffect(() => {
    if (currentPairId && activePairId !== currentPairId) {
      setActivePairId(currentPairId);
    }
  }, [activePairId, currentPairId]);

  useEffect(() => {
    setActivePairId(pairOrderRef.current?.ids[0] ?? null);
  }, [activeSubsetId]);

  useEffect(() => {
    if (activeSubsetId && subsetQuery && !activeSubset) {
      setActiveSubsetId(null);
    }
  }, [activeSubset, activeSubsetId, setActiveSubsetId, subsetQuery]);

  useEffect(() => {
    if (!activePairId) return;
    revealedPairIdRef.current = null;
    setAnswer("");
    setShowAnswer(false);
    setFeedback("");
  }, [activePairId]);

  useEffect(() => {
    if (!activePairKey) return;
    answerInputRef.current?.focus();
  }, [activePairKey]);

  const goToPair = useCallback(
    (offset: number) => {
      const ids = pairOrderRef.current?.ids ?? [];
      if (ids.length === 0) return;
      const currentIndex = currentPairId ? ids.indexOf(currentPairId) : -1;
      setActivePairId(ids[(currentIndex + offset + ids.length) % ids.length]);
    },
    [currentPairId],
  );

  const advance = () => {
    setAnswer("");
    setShowAnswer(false);
    setFeedback("");
    goToPair(1);
  };

  const recordIncorrect = useCallback(async (pair: MemoPair) => {
    const latestPair = (await db.memoPairs.get(pair.id)) ?? pair;
    const now = Date.now();
    const review = calculateMemoReview(
      latestPair.interval ?? 0,
      latestPair.easeFactor ?? 2.5,
      latestPair.repetitions ?? 0,
      2,
      now,
    );
    await db.memoPairs.update(pair.id, {
      incorrectCount: (latestPair.incorrectCount ?? 0) + 1,
      status: review.nextStatus,
      interval: review.nextInterval,
      easeFactor: review.easeFactor,
      repetitions: review.repetitions,
      nextReviewAt: review.nextReviewAt,
      lastReviewed: now,
    });
    setSessionStats((current) => ({ ...current, incorrect: current.incorrect + 1 }));
  }, []);

  const recordResult = async (wasCorrect: boolean) => {
    if (!activePair) return;

    if (!wasCorrect) {
      await recordIncorrect(activePair);
      setAnswer("");
      setFeedback("Not quite. Try again.");
      answerInputRef.current?.focus();
      return;
    }

    if (showAnswer || revealedPairIdRef.current === activePair.id) {
      advance();
      return;
    }

    const review = calculateMemoReview(
      activePair.interval ?? 0,
      activePair.easeFactor ?? 2.5,
      activePair.repetitions ?? 0,
      5,
      Date.now(),
    );

    await db.memoPairs.update(activePair.id, {
      correctCount: (activePair.correctCount ?? 0) + 1,
      interval: review.nextInterval,
      easeFactor: review.easeFactor,
      repetitions: review.repetitions,
      status: review.nextStatus,
      nextReviewAt: review.nextReviewAt,
      lastReviewed: Date.now(),
    });

    setSessionStats((current) => ({
      correct: current.correct + (wasCorrect ? 1 : 0),
      incorrect: current.incorrect,
    }));
    advance();
  };

  const handleSubmit = async () => {
    if (!activePair) return;
    const normalizedAnswer = answer.trim().toLowerCase();
    const normalizedWord = (activePair.word ?? "").trim().toLowerCase();
    if (!normalizedAnswer) {
      setFeedback("Enter an answer before submitting.");
      answerInputRef.current?.focus();
      return;
    }
    await recordResult(normalizedAnswer === normalizedWord);
  };

  const revealAnswer = useCallback(() => {
    if (!activePair || revealedPairIdRef.current === activePair.id) {
      answerInputRef.current?.focus();
      return;
    }

    revealedPairIdRef.current = activePair.id;
    void recordIncorrect(activePair)
      .then(() => {
        setShowAnswer(true);
        answerInputRef.current?.focus();
      })
      .catch(() => {
        revealedPairIdRef.current = null;
        toast.error("Could not record the revealed answer as incorrect.");
      });
  }, [activePair, recordIncorrect]);

  useEffect(() => {
    const isOverlayTarget = (target: EventTarget | null) =>
      target instanceof HTMLElement
      && target.closest('[role="dialog"], [role="listbox"], [role="menu"]') !== null;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (isOverlayTarget(event.target)) return;

      if (
        event.key === "Tab"
        && !event.shiftKey
        && !event.altKey
        && !event.ctrlKey
        && !event.metaKey
      ) {
        if (showAnswer || revealedPairIdRef.current === activePairKey) return;
        event.preventDefault();
        revealAnswer();
        return;
      }

      if (event.altKey && !event.ctrlKey && !event.metaKey) {
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          goToPair(-1);
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          goToPair(1);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activePairKey, goToPair, revealAnswer, showAnswer]);

  if (!activePair) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight">Memo trainer</h1>
        <p className="text-muted-foreground">
          Add a few memo words in the manager or select a subset before starting your flashcards.
        </p>
        <div className="flex flex-wrap gap-2">
          <Select
            value={activeSubsetId ?? "all"}
            onValueChange={(value) => setActiveSubsetId(value === "all" ? null : value)}
          >
            <SelectTrigger className="w-48" aria-label="Select memo training subset">
              <SelectValue placeholder="All pairs" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All pairs</SelectItem>
              {subsets.map((subset) => (
                <SelectItem key={subset.id} value={subset.id}>
                  {subset.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button asChild variant="outline">
            <Link to="/memo">Back to memo manager</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Memo trainer</h1>
          <p className="text-sm text-muted-foreground">
            Recall the paired word and type it to check your answer
            {activeSubset ? ` · ${activeSubset.name}` : ""}.
          </p>
          <Button asChild variant="link" className="mt-1 h-auto p-0">
            <Link to="/memo">Back to memo manager</Link>
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={activeSubsetId ?? "all"}
            onValueChange={(value) => setActiveSubsetId(value === "all" ? null : value)}
          >
            <SelectTrigger className="w-48" aria-label="Select memo training subset">
              <SelectValue placeholder="All pairs" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All pairs</SelectItem>
              {subsets.map((subset) => (
                <SelectItem key={subset.id} value={subset.id}>
                  {subset.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex gap-2 text-sm">
          <span className="rounded-full border px-2 py-1 text-muted-foreground">
            {sessionStats.correct} correct
          </span>
          <span className="rounded-full border px-2 py-1 text-muted-foreground">
            {sessionStats.incorrect} wrong
          </span>
          </div>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Brain className="size-4" />
            {activePair.id}
          </CardTitle>
          <CardDescription>
            {activePair.status ?? "new"} ·{" "}
            {activePair.nextReviewAt === undefined
              ? "new card"
              : formatReviewDue(activePair.nextReviewAt)}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="relative">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Previous pair"
              className="absolute left-0 top-1/2 z-10 h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full"
              onClick={() => goToPair(-1)}
            >
              <ChevronLeft />
            </Button>
            <div className="rounded-xl border border-dashed bg-muted/40 p-6 text-center">
              <div className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
                Prompt
              </div>
              <div className="mt-4 text-3xl font-semibold tracking-tight">
                {activePair.id}
              </div>
              <div className="mt-2 text-sm text-muted-foreground">
                Recite the associated word.
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Next pair"
              className="absolute right-0 top-1/2 z-10 h-8 w-8 translate-x-1/2 -translate-y-1/2 rounded-full"
              onClick={() => goToPair(1)}
            >
              <ChevronRight />
            </Button>
          </div>

          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSubmit();
            }}
          >
            <label className="text-sm font-medium">Your answer</label>
            <Input
              ref={answerInputRef}
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
              placeholder="Type the memorized word"
              aria-label="Your answer"
            />

            {showAnswer && (
              <div className="rounded-lg border bg-background p-4">
                <div className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
                  Answer
                </div>
                <div className="mt-2 text-lg font-medium">
                  {activePair.word || "No word saved yet"}
                </div>
              </div>
            )}

            {feedback && (
              <p role="status" className="text-sm text-amber-700 dark:text-amber-300">
                {feedback}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <Button type="submit">
                <Check className="size-4" />
                Submit
                <kbd className="ml-1 rounded border border-primary-foreground/30 px-1.5 py-0.5 text-[10px]">
                  Enter
                </kbd>
              </Button>
              <Button type="button" variant="outline" onClick={revealAnswer}>
                <Eye className="size-4" />
                Show answer
                <kbd className="ml-1 rounded border px-1.5 py-0.5 text-[10px]">Tab</kbd>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
