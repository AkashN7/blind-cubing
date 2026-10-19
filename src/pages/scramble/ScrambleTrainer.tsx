import { Copy, RefreshCcw, Shuffle, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildExpectedLettersFromScramble, type ScrambleMemoTarget } from "@/lib/cube/scramble-trainer";
import { DEFAULT_BUFFERS, type BldMethod } from "@/lib/cube/speffz";
import { generateScramble } from "@/lib/cube/wca-scramble";
import { verifyMemoTarget } from "@/lib/verification/verifier";

export function ScrambleTrainer() {
  const [method, setMethod] = useState<BldMethod>("3style");
  const [scramble, setScramble] = useState("");
  const [targetInfo, setTargetInfo] = useState<ScrambleMemoTarget | null>(null);
  const [memoInput, setMemoInput] = useState("");
  const [showSolution, setShowSolution] = useState(false);
  const [cycleIndex, setCycleIndex] = useState(0);
  const [result, setResult] = useState<{ message: string; tone: "success" | "warning" | "muted" } | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    let cancelled = false;

    void generateScramble(18).then((next) => {
      if (!cancelled) setScramble(next);
    });

    return () => {
      cancelled = true;
    };
  }, [refreshToken]);

  useEffect(() => {
    if (!scramble) {
      setTargetInfo(null);
      return;
    }

    let cancelled = false;

    void buildExpectedLettersFromScramble(scramble, method)
      .then((target) => {
        if (!cancelled) setTargetInfo(target);
      })
      .catch(() => {
        if (!cancelled) setTargetInfo(null);
      });

    return () => {
      cancelled = true;
    };
  }, [method, scramble]);

  const verification = useMemo(
    () => (targetInfo ? verifyMemoTarget(memoInput || targetInfo.summary, method, targetInfo) : null),
    [memoInput, method, targetInfo],
  );

  const solutionSteps = useMemo(
    () => [
      ...(verification?.cycleSummary.corners ?? []).map((step) => `Corner: ${step}`),
      ...(verification?.cycleSummary.edges ?? []).map((step) => `Edge: ${step}`),
    ],
    [verification],
  );

  useEffect(() => {
    if (!showSolution || solutionSteps.length === 0) {
      setCycleIndex(0);
      return undefined;
    }

    const timer = window.setInterval(() => {
      setCycleIndex((current) => (current + 1) % solutionSteps.length);
    }, 1400);

    return () => window.clearInterval(timer);
  }, [showSolution, solutionSteps.length]);

  const resetScramble = () => {
    setRefreshToken((current) => current + 1);
    setMemoInput("");
    setShowSolution(false);
    setCycleIndex(0);
    setResult(null);
  };

  const verifyMemo = () => {
    if (!verification) return;

    const matched = verification.expected.length - verification.missing.length;

    if (verification.valid) {
      setResult({
        message: `Correct — you captured ${matched}/${verification.expected.length} targets in the scramble memo.`,
        tone: "success",
      });
      return;
    }

    setResult({
      message: `Close — matched ${matched}/${verification.expected.length} targets. Missing: ${verification.missing.join(" ") || "none"}. Extras: ${verification.extras.join(" ") || "none"}.`,
      tone: "warning",
    });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Scramble trainer</h1>
          <p className="text-sm text-muted-foreground">
            Convert a scramble into a letter-based memo and check whether your target set lines up.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" onClick={resetScramble}>
            <RefreshCcw className="size-4" />
            New scramble
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Method</CardTitle>
          </CardHeader>
          <CardContent>
            <Select value={method} onValueChange={(value) => setMethod(value as BldMethod)}>
              <SelectTrigger>
                <SelectValue placeholder="Method" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="op">Old Pochmann</SelectItem>
                <SelectItem value="m2">M2</SelectItem>
                <SelectItem value="3style">3-Style</SelectItem>
              </SelectContent>
            </Select>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Buffer</CardTitle>
          </CardHeader>
          <CardContent>
            <Input value={DEFAULT_BUFFERS[method].edge} readOnly />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Target count</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-semibold">{targetInfo?.letters.length ?? 0}</CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shuffle className="size-4" />
            Scramble
          </CardTitle>
          <CardDescription>Trace the moved stickers and build the memo.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border bg-muted/30 p-4 font-mono text-base leading-relaxed">
            {scramble || "Generating scramble…"}
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => navigator.clipboard.writeText(scramble)}>
              <Copy className="size-4" />
              Copy
            </Button>
            <Button type="button" variant="secondary" onClick={() => setShowSolution((value) => !value)}>
              <Sparkles className="size-4" />
              {showSolution ? "Hide solution" : "Reveal solution"}
            </Button>
          </div>

          {showSolution && (
            <div className="space-y-4 rounded-md border border-dashed bg-muted/50 p-4 text-sm">
              <div>
                <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Correct target letters</div>
                <div className="font-mono text-base font-medium">{targetInfo?.summary || "Generating targets…"}</div>
              </div>

              <div>
                <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Cycle teaching reveal</div>
                <div className="grid gap-2 md:grid-cols-2">
                  {solutionSteps.length > 0 ? (
                    solutionSteps.map((step, index) => (
                      <div
                        key={`${step}-${index}`}
                        className={`rounded-md border px-3 py-2 font-mono text-xs transition-all ${
                          index === cycleIndex
                            ? "border-primary bg-primary/10 text-foreground shadow-sm ring-2 ring-primary/20"
                            : "border-muted-foreground/20 bg-background/60 text-muted-foreground"
                        }`}
                      >
                        {step}
                      </div>
                    ))
                  ) : (
                    <div className="rounded-md border border-dashed bg-background/60 px-3 py-2 text-muted-foreground md:col-span-2">
                      No cycle trace available for this scramble.
                    </div>
                  )}
                </div>
              </div>

              <div className="grid gap-2 text-xs text-muted-foreground md:grid-cols-2">
                <div>
                  Corner trace: {verification?.cycleSummary.corners.join(" • ") || "No corner cycle trace"}
                </div>
                <div>
                  Edge trace: {verification?.cycleSummary.edges.join(" • ") || "No edge cycle trace"}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Memo input</CardTitle>
          <CardDescription>Enter the memorized target letters, separated by spaces or as letter pairs.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <textarea
            value={memoInput}
            onChange={(event) => setMemoInput(event.target.value)}
            placeholder="Example: A B C D or AB CD EF"
            className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          />

          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={verifyMemo}>Verify memo</Button>
            <Button type="button" variant="outline" disabled={!targetInfo} onClick={() => setMemoInput(targetInfo?.summary ?? "")}>
              Fill with answer
            </Button>
          </div>

          {result && (
            <div
              className={`rounded-md border p-3 text-sm ${
                result.tone === "success"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100"
                  : result.tone === "warning"
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-100"
                    : "border-muted bg-muted/40 text-muted-foreground"
              }`}
            >
              {result.message}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
