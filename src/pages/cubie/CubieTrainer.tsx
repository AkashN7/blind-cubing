import { Check, Shuffle } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { CubieCubeView } from "@/components/cube/CubieCubeView";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CubieAttempt } from "@/db/database";
import { recordCubieAttempt } from "@/lib/cube/cubie-attempts";
import {
  CUBIE_TRAINING_MODE_LABELS,
  CUBIE_TRAINING_MODES,
  createCubieRound,
  isCubieTrainingMode,
  type CubieTrainerRound,
  type CubieTrainingMode,
} from "@/lib/cube/cubie-trainer";
import { formatStickerLabel } from "@/lib/cube/speffz";
import { useSettingsStore } from "@/stores/settings-store";

type Feedback = "correct" | "wrong" | "empty" | null;

function toAttemptMode(mode: CubieTrainingMode): CubieAttempt["mode"] {
  if (mode === "edges") return "edge";
  if (mode === "corners") return "corner";
  return "both";
}

export function CubieTrainer() {
  const mode = useSettingsStore((state) => state.cubieTrainingMode);
  const setMode = useSettingsStore((state) => state.setCubieTrainingMode);
  const [round, setRound] = useState(() => createCubieRound({ mode }));
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);
  const answerInputRef = useRef<HTMLInputElement>(null);
  const roundShownAtRef = useRef<number>(performance.now());

  const recordAttempt = (
    currentRound: CubieTrainerRound,
    userAnswer: string,
  ) => {
    const marked = currentRound.stickers.find((sticker) => sticker.marked);
    try {
      const saved = recordCubieAttempt({
        timestamp: Date.now(),
        mode: toAttemptMode(mode),
        pieceType: currentRound.pieceType,
        markedSticker:
          currentRound.markedSticker ?? marked?.position ?? currentRound.answer,
        correctAnswer: currentRound.answer,
        userAnswer,
        correct: userAnswer === currentRound.answer,
        elapsedMs: Math.round(performance.now() - roundShownAtRef.current),
      });
      void Promise.resolve(saved).catch(() => {
        toast.error("Could not record this cubie attempt.");
      });
    } catch {
      toast.error("Could not record this cubie attempt.");
    }
  };

  const startNewRound = () => {
    roundShownAtRef.current = performance.now();
    setRound(createCubieRound({ mode }));
    setAnswer("");
    setFeedback(null);
    answerInputRef.current?.focus();
  };

  const handleModeChange = (value: string) => {
    if (!isCubieTrainingMode(value) || value === mode) return;

    setMode(value);
    roundShownAtRef.current = performance.now();
    setRound(createCubieRound({ mode: value }));
    setAnswer("");
    setFeedback(null);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (feedback === "correct") {
      startNewRound();
      return;
    }

    if (!answer) {
      setFeedback("empty");
      answerInputRef.current?.focus();
      return;
    }

    if (answer === round.answer) {
      setFeedback("correct");
      recordAttempt(round, answer);
      return;
    }

    setAnswer("");
    setFeedback("wrong");
    recordAttempt(round, answer);
    answerInputRef.current?.focus();
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            Cubie trainer
          </h1>
          <p className="max-w-xl text-sm text-muted-foreground">
            Identify the Speffz letter of the marked sticker on a single edge
            or corner. The piece may be in any slot and twisted, but its
            stickers keep their own letters.
          </p>
        </div>
        <Tabs
          value={mode}
          onValueChange={handleModeChange}
          className="self-start sm:self-auto"
        >
          <TabsList aria-label="Cubie trainer mode">
            {CUBIE_TRAINING_MODES.map((modeOption) => (
              <TabsTrigger key={modeOption} value={modeOption}>
                {CUBIE_TRAINING_MODE_LABELS[modeOption]}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            {round.pieceType === "corner" ? "Corner" : "Edge"} recognition
          </CardTitle>
          <CardDescription>
            Drag to rotate the cube. Answer from the initial view alone if you
            can. Current mode: {CUBIE_TRAINING_MODE_LABELS[mode]}.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <CubieCubeView round={round} />

          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={startNewRound}
          >
            <Shuffle className="size-4" />
            New piece
          </Button>

          <form className="space-y-2" onSubmit={handleSubmit}>
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor="cubie-answer">Marked sticker letter</Label>
              <span className="text-xs text-muted-foreground">
                A–X · Enter to check
              </span>
            </div>
            <div className="flex gap-2">
              <Input
                ref={answerInputRef}
                id="cubie-answer"
                value={answer}
                onChange={(event) => {
                  setAnswer(
                    event.target.value
                      .toUpperCase()
                      .replace(/[^A-X]/g, "")
                      .slice(-1),
                  );
                  setFeedback(null);
                }}
                readOnly={feedback === "correct"}
                placeholder="A–X"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                aria-describedby="cubie-feedback"
                className="font-mono text-lg tracking-[0.3em] uppercase read-only:bg-muted"
              />
              <Button type="submit" className="shrink-0">
                <Check className="size-4" />
                {feedback === "correct" ? "Next piece" : "Check"}
              </Button>
            </div>
          </form>

          <div
            id="cubie-feedback"
            role="status"
            aria-live="polite"
            className="min-h-5 text-sm"
          >
            {feedback === "correct" && (
              <p className="text-emerald-700 dark:text-emerald-300">
                Correct — {formatStickerLabel(round.pieceType, round.answer)}.
                Press Enter or use New piece to continue.
              </p>
            )}
            {feedback === "wrong" && (
              <p className="text-destructive">
                Not quite — try again. The same piece stays up.
              </p>
            )}
            {feedback === "empty" && (
              <p className="text-muted-foreground">
                Type a letter from A to X before checking.
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="border-dashed">
        <CardContent className="space-y-1 pt-4 pb-4 text-sm text-muted-foreground">
          <p>
            The marked sticker is always visible in the starting view. Turning
            the piece does not change its letter: for example, the white
            sticker of UFL is D wherever that corner sits.
          </p>
          <p>
            The rest of the cube is black so only the target piece can be
            studied. Your checks are recorded locally and appear in
            Statistics.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
