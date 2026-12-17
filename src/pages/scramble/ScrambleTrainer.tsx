import {
  CheckCircle2,
  Copy,
  RefreshCcw,
  Shuffle,
  Sparkles,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ScrambleCubeNetPanel } from "@/components/cube/ScrambleCubeNetPanel";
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
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Label } from "@/components/ui/label";

import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import {
  extractScrambleErrorTypes,
  recordScrambleAttempt,
} from "@/lib/cube/scramble-attempts";
import {
  buildExpectedLettersFromScramble,
  formatCornerTwists,
  formatMemoSequence,
  type ScrambleMemoTarget,
} from "@/lib/cube/scramble-trainer";
import { formatStickerLabel } from "@/lib/cube/speffz";
import { generateScramble } from "@/lib/cube/wca-scramble";
import {
  verifyMemoTarget,
  type MemoSectionResult,
  type VerificationResult,
} from "@/lib/verification/verifier";
import { useSettingsStore } from "@/stores/settings-store";
import { isMacPlatform } from "@/lib/platform";

export function ScrambleTrainer() {
  const method = useSettingsStore((state) => state.primaryMethod);
  const cornerBuffer = useSettingsStore((state) => state.cornerBuffer);
  const edgeBuffer = useSettingsStore((state) => state.edgeBuffer);
  const parityEdgeSwap = useSettingsStore((state) => state.parityEdgeSwap);
  const [scramble, setScramble] = useState("");
  const [targetInfo, setTargetInfo] = useState<ScrambleMemoTarget | null>(null);
  const [targetError, setTargetError] = useState<string | null>(null);
  const [edgesInput, setEdgesInput] = useState("");
  const [cornersInput, setCornersInput] = useState("");
  const [edgeFlipsInput, setEdgeFlipsInput] = useState("");
  const [cornerTwistsInput, setCornerTwistsInput] = useState("");
  const [showSolution, setShowSolution] = useState(false);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  // Refs for focus management
  const edgesRef = useRef<HTMLInputElement>(null);
  const cornersRef = useRef<HTMLInputElement>(null);
  const flipsRef = useRef<HTMLInputElement>(null);
  const twistsRef = useRef<HTMLInputElement>(null);
  const scrambleShownAtRef = useRef<number>(performance.now());
  const lastRecordedSignatureRef = useRef<string | null>(null);

  const supported = method === "3style";

  // Scramble generation
  useEffect(() => {
    let cancelled = false;

    setScramble("");
    void generateScramble(18).then((next) => {
      if (!cancelled) setScramble(next);
    });

    return () => {
      cancelled = true;
    };
  }, [refreshToken]);

  // Reset the scramble attempt timer whenever the scramble changes
  useEffect(() => {
    scrambleShownAtRef.current = performance.now();
    lastRecordedSignatureRef.current = null;
  }, [scramble]);

  // Target building
  useEffect(() => {
    if (!scramble || !supported) {
      setTargetInfo(null);
      setTargetError(null);
      return;
    }

    let cancelled = false;
    setTargetInfo(null);
    setTargetError(null);
    setResult(null);

    void buildExpectedLettersFromScramble(scramble, method, {
      corner: cornerBuffer,
      edge: edgeBuffer,
      parityEdgeSwap,
    })
      .then((target) => {
        if (!cancelled) setTargetInfo(target);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setTargetInfo(null);
          setTargetError(
            error instanceof Error
              ? error.message
              : "Could not trace this scramble.",
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [cornerBuffer, edgeBuffer, method, parityEdgeSwap, scramble, supported]);

  const resetScramble = useCallback(() => {
    setRefreshToken((current) => current + 1);
    setEdgesInput("");
    setCornersInput("");
    setEdgeFlipsInput("");
    setCornerTwistsInput("");
    setShowSolution(false);
    setResult(null);
  }, []);

  const verifyMemo = useCallback(() => {
    if (!supported || !targetInfo) return;

    const verification = verifyMemoTarget(
      {
        edges: edgesInput,
        corners: cornersInput,
        edgeFlips: edgeFlipsInput,
        cornerTwists: cornerTwistsInput,
      },
      method,
      targetInfo,
    );
    setResult(verification);

    const signature = JSON.stringify([
      scramble,
      method,
      cornerBuffer,
      edgeBuffer,
      parityEdgeSwap,
      edgesInput,
      cornersInput,
      edgeFlipsInput,
      cornerTwistsInput,
    ]);
    if (lastRecordedSignatureRef.current === signature) return;
    lastRecordedSignatureRef.current = signature;

    const errorTypes = extractScrambleErrorTypes(verification, targetInfo);
    try {
      const saved = recordScrambleAttempt({
        timestamp: Date.now(),
        scramble,
        method,
        buffers: {
          corner: cornerBuffer,
          edge: edgeBuffer,
          parityEdgeSwap,
        },
        edgesInput,
        cornersInput,
        flipsInput: edgeFlipsInput,
        twistsInput: cornerTwistsInput,
        result: {
          edges: verification.sections.edges.valid,
          corners: verification.sections.corners.valid,
          flips: verification.sections.edgeFlips.valid,
          twists: verification.sections.cornerTwists.valid,
          parity: verification.sections.edges.valid,
        },
        valid: verification.valid,
        errorTypes,
        elapsedMs: Math.round(performance.now() - scrambleShownAtRef.current),
        solutionShown: showSolution,
      });
      void Promise.resolve(saved).catch(() => {
        toast.error("Could not record this scramble attempt.");
      });
    } catch {
      toast.error("Could not record this scramble attempt.");
    }
  }, [
    supported,
    targetInfo,
    edgesInput,
    cornersInput,
    edgeFlipsInput,
    cornerTwistsInput,
    method,
    scramble,
    cornerBuffer,
    edgeBuffer,
    parityEdgeSwap,
    showSolution,
  ]);

  const updateInput =
    (setter: (value: string) => void) => (value: string) => {
      setter(value);
      setResult(null);
    };

  // Focus the Edges field (Alt+M)
  const focusEdges = useCallback(() => {
    edgesRef.current?.focus();
  }, []);

  // Toggle solution (Alt+S)
  const toggleSolution = useCallback(() => {
    setShowSolution((prev) => !prev);
  }, []);

  // New scramble (Alt+N)
  const newScramble = useCallback(() => {
    resetScramble();
  }, [resetScramble]);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (document.querySelector('[role="dialog"]')) return;

      // Ctrl/Cmd+Enter -> verify
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        verifyMemo();
        return;
      }

      // Alt shortcuts (logical key for custom layouts)
      if (event.altKey && !event.ctrlKey && !event.metaKey) {
        const key = event.key.toLowerCase();
        switch (key) {
          case "m":
            event.preventDefault();
            focusEdges();
            break;
          case "s":
            event.preventDefault();
            toggleSolution();
            break;
          case "n":
            event.preventDefault();
            newScramble();
            break;
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [focusEdges, toggleSolution, newScramble, verifyMemo]);

  // Handle Enter in memo fields to verify
  const handleFieldKeyDown = useCallback((event: React.KeyboardEvent) => {
    if (event.key === "Enter" && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      verifyMemo();
    }
  }, [verifyMemo]);

  // Shortcut display helpers
  const modKey = isMacPlatform() ? "⌘" : "Ctrl";
  const altKey = isMacPlatform() ? "⌥" : "Alt";
  const verifiedSections = result?.supported ? result.sections : null;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Scramble trainer</h1>
        <p className="text-sm text-muted-foreground">
          Convert a scramble into edge and corner memo, flips, twists, and parity, then check edges, corners, flips, and twists.
        </p>
        <div className="text-sm text-muted-foreground mt-2 flex flex-wrap items-center gap-1">
          <span className="inline-flex items-center rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
            {METHOD_LABELS[method]}
          </span>
          <span className="inline-flex items-baseline rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
            Corner buffer: <span className="font-mono leading-none align-baseline ml-1">{formatStickerLabel("corner", cornerBuffer)}</span>
          </span>
          <span className="inline-flex items-baseline rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
            Edge buffer: <span className="font-mono leading-none align-baseline ml-1">{formatStickerLabel("edge", edgeBuffer)}</span>
          </span>
          <span className="inline-flex items-baseline rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
            Parity swap: <span className="font-mono leading-none align-baseline ml-1">{formatStickerLabel("edge", parityEdgeSwap)}</span>
          </span>
        </div>

      </div>

      <div
        className={`grid gap-6 transition-[grid-template-columns,gap] duration-300 ease-out motion-reduce:transition-none ${
          showSolution && targetInfo
            ? "xl:grid-cols-[minmax(0,1fr)_380px] xl:gap-x-6"
            : "xl:grid-cols-[minmax(0,1fr)_0px] xl:gap-x-0"
        }`}
      >
        {/* Left column: Scramble + Memo input */}
        <div className="space-y-6">
          {/* Scramble Card */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shuffle className="size-4" />
                Scramble
              </CardTitle>
              <CardDescription>
                Memo is traced after orienting the cube white-top, green-front.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1 space-y-4">
                  <div className="rounded-lg border bg-muted/30 p-4 font-mono text-base leading-relaxed min-h-[2.5rem]">
                    {scramble || "Generating scramble…"}
                  </div>

                  {targetError && (
                    <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                      {targetError}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={resetScramble}
                      aria-keyshortcuts={`${altKey}+N`}
                    >
                      <RefreshCcw className="size-4" />
                      New scramble
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => navigator.clipboard.writeText(scramble)}
                    >
                      <Copy className="size-4" />
                      Copy
                    </Button>
                  </div>
                </div>

                <ScrambleCubeNetPanel
                  scramble={scramble}
                  className="mx-auto w-full max-w-60 shrink-0 sm:mx-0 sm:w-52 lg:w-60"
                />
              </div>

              {!supported && (
                <div className="rounded-md border border-dashed bg-muted/40 p-3 text-sm text-muted-foreground">
                  Scramble Trainer verification is currently available for 3-Style only.
                </div>
              )}
            </CardContent>
          </Card>

          {/* Memo Input Card */}
          <Card>
            <CardHeader>
              <CardTitle>Memo input</CardTitle>
              <CardDescription>
                Enter each section separately. Buffer flips and twists are omitted.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="edges-input">Edges</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      ref={edgesRef}
                      id="edges-input"
                      aria-label="Edge memo"
                      value={edgesInput}
                      onChange={(event) =>
                        updateInput(setEdgesInput)(event.target.value)
                      }
                      onKeyDown={handleFieldKeyDown}
                      placeholder="e.g. JV TB AD"
                      autoComplete="off"
                      spellCheck={false}
                      className="min-w-0 flex-1 font-mono uppercase placeholder:normal-case"
                      aria-keyshortcuts="Enter"
                    />
                    {verifiedSections && (
                      <FieldStatus
                        label="Edges"
                        section={verifiedSections.edges}
                      />
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="corners-input">Corners</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      ref={cornersRef}
                      id="corners-input"
                      aria-label="Corner memo"
                      value={cornersInput}
                      onChange={(event) =>
                        updateInput(setCornersInput)(event.target.value)
                      }
                      onKeyDown={handleFieldKeyDown}
                      placeholder="e.g. BA DK WX"
                      autoComplete="off"
                      spellCheck={false}
                      className="min-w-0 flex-1 font-mono uppercase placeholder:normal-case"
                      aria-keyshortcuts="Enter"
                    />
                    {verifiedSections && (
                      <FieldStatus
                        label="Corners"
                        section={verifiedSections.corners}
                      />
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="edge-flips-input">Edge flips</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      ref={flipsRef}
                      id="edge-flips-input"
                      aria-label="Edge flips"
                      value={edgeFlipsInput}
                      onChange={(event) =>
                        updateInput(setEdgeFlipsInput)(event.target.value)
                      }
                      onKeyDown={handleFieldKeyDown}
                      placeholder="e.g. A J"
                      autoComplete="off"
                      spellCheck={false}
                      className="min-w-0 flex-1 font-mono uppercase placeholder:normal-case"
                      aria-keyshortcuts="Enter"
                    />
                    {verifiedSections && (
                      <FieldStatus
                        label="Edge flips"
                        section={verifiedSections.edgeFlips}
                      />
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="corner-twists-input">Corner twists</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      ref={twistsRef}
                      id="corner-twists-input"
                      aria-label="Corner twists"
                      value={cornerTwistsInput}
                      onChange={(event) =>
                        updateInput(setCornerTwistsInput)(event.target.value)
                      }
                      onKeyDown={handleFieldKeyDown}
                      placeholder="e.g. B cw, V ccw"
                      autoComplete="off"
                      spellCheck={false}
                      className="min-w-0 flex-1 font-mono"
                      aria-keyshortcuts="Enter"
                    />
                    {verifiedSections && (
                      <FieldStatus
                        label="Corner twists"
                        section={verifiedSections.cornerTwists}
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Footer row: Actions */}
              <div className="flex flex-wrap gap-2 border-t pt-4">
                <Button
                    type="button"
                    variant="outline"
                    onClick={verifyMemo}
                    disabled={!supported || !targetInfo}
                    aria-keyshortcuts={`Enter, ${modKey}+Enter`}
                  >
                    Verify memo
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!supported || !targetInfo}
                    onClick={toggleSolution}
                    aria-expanded={showSolution}
                    aria-controls="solution-panel"
                    aria-keyshortcuts={`${altKey}+S`}
                  >
                    <Sparkles className="size-4" />
                    {showSolution ? "Hide solution" : "Reveal solution"}
                  </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {showSolution && targetInfo && (
          <div className="space-y-4 xl:sticky xl:top-6 xl:h-full xl:min-h-0">
            <Card
              id="solution-panel"
              className="motion-safe:animate-[solution-panel-enter_450ms_ease-out] border-dashed xl:flex xl:h-full xl:min-h-0 xl:flex-col"
            >
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Sparkles className="size-4" />
                  Solution
                </CardTitle>
                <CardDescription className="text-xs">
                  Press <kbd className="rounded border bg-muted px-1 py-0.5 text-[10px] font-mono">{altKey}+S</kbd> to hide
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 max-h-[70vh] overflow-y-auto xl:min-h-0 xl:max-h-none xl:flex-1">
                <div className="grid gap-3 sm:grid-cols-2">
                  <RevealValue
                    label="Edge memo"
                    value={formatMemoSequence(targetInfo.edges) || "None"}
                  />
                  <RevealValue
                    label="Corner memo"
                    value={formatMemoSequence(targetInfo.corners) || "None"}
                  />
                  <RevealValue
                    label="Edge flips"
                    value={targetInfo.edgeFlips.join(" ") || "None"}
                  />
                  <RevealValue
                    label="Corner twists"
                    value={formatCornerTwists(targetInfo.cornerTwists) || "None"}
                  />
                  <RevealValue
                    label="Parity"
                    value={targetInfo.parity ? "Yes" : "No"}
                  />
                  <RevealValue
                    label="Parity swap"
                    value={
                      targetInfo.parity
                        ? `${formatStickerLabel("edge", targetInfo.buffers.edge)} ↔ ${formatStickerLabel("edge", targetInfo.parityEdgeSwap)}`
                        : "Not triggered"
                    }
                  />
                </div>

                <div className="space-y-4">
                  <div className="text-base font-semibold uppercase tracking-wide text-muted-foreground">
                    Cycle trace
                  </div>
                  <CycleSection
                    title="Corners"
                    cycles={targetInfo.cornerTrace.summary}
                    emptyMessage="No corner cycles."
                  />
                  <CycleSection
                    title="Edges"
                    cycles={targetInfo.edgeTrace.summary}
                    emptyMessage="No edge cycles."
                  />
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

function RevealValue({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </div>
      <div className="font-mono text-sm">{value}</div>
    </div>
  );
}

function CycleSection({
  title,
  cycles,
  emptyMessage,
}: {
  title: string;
  cycles: string[];
  emptyMessage: string;
}) {
  return (
    <div>
      <div className="mb-2 text-sm font-medium">{title}</div>
      <div className="space-y-2">
        {cycles.length > 0 ? (
          cycles.map((cycle, index) => (
            <div
              key={`${title}-${index}`}
              className="w-full rounded-md border bg-background/60 px-3 py-2 font-mono text-xs text-muted-foreground break-words"
            >
              {cycle}
            </div>
          ))
        ) : (
          <div className="w-full rounded-md border border-dashed bg-background/60 px-3 py-2 text-muted-foreground">
            {emptyMessage}
          </div>
        )}
      </div>
    </div>
  );
}

function FieldStatus({
  label,
  section,
}: {
  label: string;
  section: MemoSectionResult;
}) {
  return (
    <HoverCard openDelay={100} closeDelay={50}>
      <HoverCardTrigger asChild>
        <span
          role="img"
          tabIndex={0}
          aria-label={`${label}: ${section.message}`}
          className={`inline-flex shrink-0 cursor-help rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            section.valid
              ? "text-emerald-600 dark:text-emerald-400"
              : "text-destructive"
          }`}
        >
          {section.valid ? (
            <CheckCircle2 className="size-5" />
          ) : (
            <XCircle className="size-5" />
          )}
        </span>
      </HoverCardTrigger>
      <HoverCardContent side="top" align="end" className="w-64">
        <p className="text-sm font-medium">{label}</p>
        <p className="mt-1 text-sm text-muted-foreground">{section.message}</p>
      </HoverCardContent>
    </HoverCard>
  );
}