import {
  ArrowLeft,
  Brain,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
} from "lucide-react";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  MemoPair,
  MemoReviewSource,
  MemoTrainingProgress,
} from "@/db/database";
import { useMemoPairs, useResolvedMemoSubsets } from "@/db/hooks";
import { useSettingsStore } from "@/stores/settings-store";
import { formatReviewDue } from "@/lib/algorithms/spaced-repetition";
import {
  MEMO_TRAINING_MODE_LABELS,
  isMemoTrainingMode,
  memoPairSupportsMode,
  resolveMemoProgress,
} from "@/lib/memo/memo-progress";
import { recordMemoReview } from "@/lib/memo/memo-training";
import { useTrainerStore } from "@/stores/trainer-store";
import { useFlashcardOrder } from "@/lib/training/useFlashcardOrder";

type TrainerMemoPair = MemoPair & MemoTrainingProgress;

export function MemoTrainer() {
  const memoPairs = useMemoPairs();
  const pairs = useMemo(() => memoPairs ?? [], [memoPairs]);
  const { subsets } = useResolvedMemoSubsets(pairs);
  const flashcardOrder = useSettingsStore((state) => state.flashcardOrder);
  const memoTrainingMode = useSettingsStore((state) => state.memoTrainingMode);
  const setMemoTrainingMode = useSettingsStore(
    (state) => state.setMemoTrainingMode,
  );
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
  const trainingPairs = useMemo<TrainerMemoPair[]>(
    () =>
      filteredPairs
        .filter((pair) => memoPairSupportsMode(pair, memoTrainingMode))
        .map((pair) => ({
          ...pair,
          ...resolveMemoProgress(pair, memoTrainingMode),
        })),
    [filteredPairs, memoTrainingMode],
  );

  const sessionKey = `${memoTrainingMode}:${activeSubsetId ?? "all"}`;

  const {
    currentItem: activePair,
    canGoPrevious,
    canGoNext,
    goNext: advance,
    goPrevious,
  } = useFlashcardOrder({
    items: trainingPairs,
    flashcardOrder,
    // Null represents the all-pairs set, so every subset or mode change is a distinct key.
    resetKey: sessionKey,
  });

  const canGoPreviousRef = useRef(canGoPrevious);
  canGoPreviousRef.current = canGoPrevious;

  const canGoNextRef = useRef(canGoNext);
  canGoNextRef.current = canGoNext;

  const activePairKey = activePair?.id ?? null;
  const activePairId = activePair?.id ?? null;

  const [answer, setAnswer] = useState("");
  const [showAnswer, setShowAnswer] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [sessionStats, setSessionStats] = useState({ correct: 0, incorrect: 0 });
  const answerInputRef = useRef<HTMLInputElement>(null);
  const revealedPairIdRef = useRef<string | null>(null);
  const cardShownAtRef = useRef<number>(performance.now());
  const trainerSessionIdRef = useRef<string>(crypto.randomUUID());
  const previousSessionKeyRef = useRef(sessionKey);
  const reviewOrderRef = useRef(0);

  useEffect(() => {
    setSessionStats({ correct: 0, incorrect: 0 });
  }, [memoTrainingMode]);

  useEffect(() => {
    if (previousSessionKeyRef.current === sessionKey) return;
    previousSessionKeyRef.current = sessionKey;
    trainerSessionIdRef.current = crypto.randomUUID();
    reviewOrderRef.current = 0;
  }, [sessionKey]);

  useEffect(() => {
    revealedPairIdRef.current = null;
    cardShownAtRef.current = performance.now();
    setAnswer("");
    setShowAnswer(false);
    setFeedback("");
  }, [activePairId, sessionKey]);

  useEffect(() => {
    if (!activePairKey) return;
    answerInputRef.current?.focus();
  }, [activePairKey]);

  const recordIncorrect = useCallback(
    async (
      pair: MemoPair,
      source: MemoReviewSource,
      submittedAnswer?: string,
    ) => {
      await recordMemoReview(
        pair.id,
        memoTrainingMode,
        false,
        source,
        Date.now(),
        {
          elapsedMs: Math.round(performance.now() - cardShownAtRef.current),
          subsetId: activeSubsetId,
          sessionId: trainerSessionIdRef.current,
          orderIndex: reviewOrderRef.current,
          answer: source === "typed" ? submittedAnswer : undefined,
        },
      );
      reviewOrderRef.current += 1;
      setSessionStats((current) => ({
        ...current,
        incorrect: current.incorrect + 1,
      }));
    },
    [activeSubsetId, memoTrainingMode],
  );

  const recordResult = async (
    wasCorrect: boolean,
    normalizedAnswer: string,
  ) => {
    if (!activePair) return;

    try {
      if (!wasCorrect) {
        await recordIncorrect(activePair, "typed", normalizedAnswer);
        setAnswer("");
        setFeedback("Not quite. Try again.");
        answerInputRef.current?.focus();
        return;
      }

      if (showAnswer || revealedPairIdRef.current === activePair.id) {
        advance();
        return;
      }

      await recordMemoReview(
        activePair.id,
        memoTrainingMode,
        true,
        "typed",
        Date.now(),
        {
          elapsedMs: Math.round(performance.now() - cardShownAtRef.current),
          subsetId: activeSubsetId,
          sessionId: trainerSessionIdRef.current,
          orderIndex: reviewOrderRef.current,
          answer: normalizedAnswer,
        },
      );
      reviewOrderRef.current += 1;
      setSessionStats((current) => ({
        ...current,
        correct: current.correct + 1,
      }));
      advance();
    } catch {
      toast.error("Could not record this review.");
    }
  };

  const handleSubmit = async () => {
    if (!activePair) return;
    const normalizedAnswer = answer.trim();
    if (!normalizedAnswer) {
      setFeedback("Enter an answer before submitting.");
      answerInputRef.current?.focus();
      return;
    }
    const expectedAnswer =
      memoTrainingMode === "pair-to-word" ? activePair.word : activePair.id;
    const wasCorrect =
      memoTrainingMode === "pair-to-word"
        ? normalizedAnswer.toLowerCase() === expectedAnswer.trim().toLowerCase()
        : normalizedAnswer.toUpperCase() === expectedAnswer.trim().toUpperCase();
    await recordResult(wasCorrect, normalizedAnswer);
  };

  const revealAnswer = useCallback(() => {
    if (!activePair || revealedPairIdRef.current === activePair.id) {
      answerInputRef.current?.focus();
      return;
    }

    revealedPairIdRef.current = activePair.id;
    void recordIncorrect(activePair, "reveal")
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
      target instanceof HTMLElement &&
      target.closest(
        '[role="dialog"], [role="listbox"], [role="menu"], button, [contenteditable="true"]',
      ) !== null;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (isOverlayTarget(event.target)) return;

      if (
        event.key === "Tab" &&
        !event.shiftKey &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey
      ) {
        if (showAnswer || revealedPairIdRef.current === activePairKey) return;
        event.preventDefault();
        revealAnswer();
        return;
      }

      if (event.altKey && !event.ctrlKey && !event.metaKey) {
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          if (canGoPreviousRef.current) goPrevious();
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          if (canGoNextRef.current) advance();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activePairKey, goPrevious, advance, revealAnswer, showAnswer]);

  const modeDescription =
    memoTrainingMode === "pair-to-word"
      ? "Recall the paired word and type it to check your answer"
      : "Recall the letter pair for the shown word and type it to check your answer";
  const promptLabel =
    memoTrainingMode === "pair-to-word" ? "Letter pair" : "Memo word";
  const promptValue =
    memoTrainingMode === "pair-to-word" ? activePair?.id : activePair?.word;
  const promptHint =
    memoTrainingMode === "pair-to-word"
      ? "Recite the associated word."
      : "Recite the corresponding letter pair.";
  const answerValue =
    memoTrainingMode === "pair-to-word"
      ? activePair?.word || "No word saved yet"
      : activePair?.id;
  const emptyMessage =
    memoTrainingMode === "word-to-pair"
      ? "Add memo words in the manager to train Word → Pair, or switch to Pair → Word."
      : "Add a few memo words in the manager or select a subset before starting your flashcards.";

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6">
      <div className="space-y-2">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link to="/memo">
            <ArrowLeft className="size-4" />
            Back to memo manager
          </Link>
        </Button>
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">Memo trainer</h1>
          <p className="break-words text-sm text-muted-foreground">
            {modeDescription}
            {activeSubset ? ` · ${activeSubset.name}` : ""}.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={activeSubsetId ?? "all"}
            onValueChange={(value) =>
              setActiveSubsetId(value === "all" ? null : value)
            }
          >
            <SelectTrigger
              className="w-full min-w-[180px] sm:w-64"
              aria-label="Select memo training subset"
            >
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
            <span className="rounded-full border px-2 py-1 whitespace-nowrap text-muted-foreground">
              {sessionStats.correct} correct
            </span>
            <span className="rounded-full border px-2 py-1 whitespace-nowrap text-muted-foreground">
              {sessionStats.incorrect} wrong
            </span>
          </div>
        </div>
        <Tabs
          value={memoTrainingMode}
          onValueChange={(value) => {
            if (isMemoTrainingMode(value)) setMemoTrainingMode(value);
          }}
          className="self-start sm:self-end"
        >
          <TabsList aria-label="Memo training direction">
            <TabsTrigger value="pair-to-word">
              {MEMO_TRAINING_MODE_LABELS["pair-to-word"]}
            </TabsTrigger>
            <TabsTrigger value="word-to-pair">
              {MEMO_TRAINING_MODE_LABELS["word-to-pair"]}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {activePair ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Brain className="size-4" />
              {memoTrainingMode === "pair-to-word"
                ? activePair.id
                : MEMO_TRAINING_MODE_LABELS[memoTrainingMode]}
            </CardTitle>
            <CardDescription>
              {activePair.status} ·{" "}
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
                className="absolute top-1/2 left-0 z-10 h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full"
                onClick={() => goPrevious()}
                disabled={!canGoPrevious}
              >
                <ChevronLeft />
              </Button>
              <div className="rounded-xl border border-dashed bg-muted/40 p-6 text-center">
                <div className="text-xs font-medium tracking-[0.2em] text-muted-foreground uppercase">
                  {promptLabel}
                </div>
                <div className="mt-4 text-3xl font-semibold tracking-tight">
                  {promptValue}
                </div>
                <div className="mt-2 text-sm text-muted-foreground">
                  {promptHint}
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Next pair"
                className="absolute top-1/2 right-0 z-10 h-8 w-8 translate-x-1/2 -translate-y-1/2 rounded-full"
                onClick={() => advance()}
                disabled={!canGoNext}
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
                placeholder={
                  memoTrainingMode === "pair-to-word"
                    ? "Type the memorized word"
                    : "Type the letter pair, e.g. AB"
                }
                aria-label="Your answer"
              />

              {showAnswer && (
                <div className="rounded-lg border bg-background p-4">
                  <div className="text-xs tracking-[0.2em] text-muted-foreground uppercase">
                    Answer
                  </div>
                  <div className="mt-2 text-lg font-medium">{answerValue}</div>
                </div>
              )}

              {feedback && (
                <p
                  role="status"
                  className="text-sm text-amber-700 dark:text-amber-300"
                >
                  {feedback}
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <Button type="submit">
                  <Check className="size-4" />
                  Submit
                </Button>
                <Button type="button" variant="outline" onClick={revealAnswer}>
                  <Eye className="size-4" />
                  Show answer
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            {emptyMessage}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
