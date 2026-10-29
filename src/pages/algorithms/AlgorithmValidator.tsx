import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { BufferSelect } from "@/components/BufferSelect";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { BldMethod } from "@/db/database";
import {
  verifyAlgorithm,
  type AlgorithmVerificationResult,
} from "@/lib/algorithms/algorithm-verifier";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import {
  type PieceType,
  type SpeffzLetter,
} from "@/lib/cube/speffz";
import type { ThreeCycleKind } from "@/lib/cube/three-cycle";
import { useSettingsStore } from "@/stores/settings-store";

const DEEP_KIND_LABELS: Record<ThreeCycleKind, string> = {
  standard: "Clean 3-cycle",
  reversed: "Reversed 3-cycle",
  "mismatched-cycle": "Sticker mismatch",
  "wrong-cycle": "Wrong pieces",
  "side-effects": "Side effects",
  "no-op": "No effect",
  "same-piece": "Same-piece target",
};

export function AlgorithmValidator() {
  const cornerBufferSetting = useSettingsStore((state) => state.cornerBuffer);
  const edgeBufferSetting = useSettingsStore((state) => state.edgeBuffer);

  const [method, setMethod] = useState<BldMethod>("3style");
  const [pieceType, setPieceType] = useState<PieceType>("corner");
  const [buffer, setBuffer] = useState<SpeffzLetter>(cornerBufferSetting);
  const [target, setTarget] = useState("");
  const [sequence, setSequence] = useState("");
  const [result, setResult] = useState<AlgorithmVerificationResult | null>(null);

  useEffect(() => {
    const nextTarget = target.trim();
    const nextSequence = sequence.trim();
    if (!nextTarget || !nextSequence) {
      setResult(null);
      return;
    }

    let cancelled = false;
    void verifyAlgorithm(
      nextSequence,
      nextTarget,
      method,
      pieceType,
      method === "3style" ? buffer : undefined,
    ).then((nextResult) => {
      if (!cancelled) setResult(nextResult);
    });
    return () => {
      cancelled = true;
    };
  }, [buffer, method, pieceType, sequence, target]);

  useEffect(() => {
    setBuffer(pieceType === "corner" ? cornerBufferSetting : edgeBufferSetting);
  }, [cornerBufferSetting, edgeBufferSetting, pieceType]);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <div className="space-y-2">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link to="/algorithms">
            <ArrowLeft className="size-4" />
            Back to algorithms
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Algorithm validator</h1>
        <p className="text-sm text-muted-foreground">
          Check whether a custom move sequence matches the target and method.
          3-Style deep-checks any A–X buffer; outer commutator brackets are
          optional.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Check a sequence</CardTitle>
          <CardDescription>
            Choose the method, target, and buffer, then enter the algorithm.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className={`grid gap-3 ${method === "3style" ? "md:grid-cols-4" : "md:grid-cols-2"}`}>
            <div className="space-y-2">
              <label className="text-sm font-medium">Method</label>
              <Select value={method} onValueChange={(value) => setMethod(value as BldMethod)}>
                <SelectTrigger aria-label="Method"><SelectValue placeholder="Method" /></SelectTrigger>
                <SelectContent>
                  {Object.entries(METHOD_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {method === "3style" && (
              <>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Piece type</label>
                  <Select value={pieceType} onValueChange={(value) => setPieceType(value as PieceType)}>
                    <SelectTrigger aria-label="Piece type"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="corner">Corners</SelectItem>
                      <SelectItem value="edge">Edges</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Buffer</label>
                  <BufferSelect
                    pieceType={pieceType}
                    value={buffer}
                    onChange={setBuffer}
                    ariaLabel="Buffer"
                  />
                </div>
              </>
            )}
            <div className="space-y-2">
              <label className="text-sm font-medium">Target</label>
              <Input
                value={target}
                onChange={(event) => setTarget(event.target.value)}
                placeholder={method === "3style" ? "AB" : "A"}
                aria-label="Target"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Sequence</label>
            <textarea
              value={sequence}
              onChange={(event) => setSequence(event.target.value)}
              placeholder="R U R' U'"
              aria-label="Sequence"
              className="min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            />
            <p className="text-xs text-muted-foreground">
              Regular notation: <span className="font-mono">R U R' U'</span>.
              Commutator notation: <span className="font-mono">[R D R', U']</span>.
              Combined notation:{" "}
              <span className="font-mono">[R' B' R : [R D R' , U']]</span>.
            </p>
          </div>

          {result && (
            <>
              <div className={`rounded-md border p-3 text-sm ${
                result.valid
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-100"
              }`}>
                <div className="font-medium">{result.valid ? "Sequence looks valid" : "Issues found"}</div>
                <div className="mt-1 text-xs opacity-80">
                  Moves: {result.moveCount}
                  {result.deepCheck
                    ? ` • ${DEEP_KIND_LABELS[result.deepCheck.kind]}`
                    : method !== "3style"
                      ? " • Deep check: 3-Style only"
                      : ""}
                </div>
                {result.normalizedSequence && (
                  <div className="mt-1 text-xs opacity-80">
                    Interpreted as: <span className="font-mono">{result.normalizedSequence}</span>
                  </div>
                )}
              </div>

              {result.issues.length > 0 && (
                <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                  {result.issues.map((issue) => (
                    <li key={`${issue.type}-${issue.message}`}>{issue.message}</li>
                  ))}
                </ul>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
