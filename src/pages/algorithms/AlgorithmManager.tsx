import { Plus, Trash2, Copy } from "lucide-react";
import { Link } from "react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { SubsetEditorDialog } from "@/components/SubsetEditorDialog";
import { AlgorithmCreateDialog } from "@/components/AlgorithmCreateDialog";
import { AlgorithmCsvImportDialog } from "@/components/AlgorithmCsvImportDialog";
import { AlgorithmHistoryDialog } from "@/components/AlgorithmHistoryDialog";
import { FilterBuilder } from "@/components/FilterBuilder";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db, type AlgorithmStatus, type Algorithm, type BldMethod } from "@/db/database";
import { useAlgorithms, useSubsets } from "@/db/hooks";
import { verifyAlgorithm, type AlgorithmVerificationResult } from "@/lib/algorithms/algorithm-verifier";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import { filterAlgorithms } from "@/lib/training/filters";
import { formatDuration } from "@/lib/timer/solve-stats";
import { useTrainerStore } from "@/stores/trainer-store";
import { resetReviewState } from "@/lib/algorithms/spaced-repetition";
import { activeFiltersToAlgorithmFilters, getFiltersForType, type ActiveFilter } from "@/lib/filters/filter-definitions";
import { DEFAULT_BUFFERS, type PieceType } from "@/lib/cube/speffz";
import type { ThreeCycleKind } from "@/lib/cube/three-cycle";

const STATUS_LABELS: Record<AlgorithmStatus, string> = {
  new: "New",
  learning: "Learning",
  reviewing: "Reviewing",
  mastered: "Mastered",
};

const DEEP_KIND_LABELS: Record<ThreeCycleKind, string> = {
  standard: "Clean 3-cycle",
  reversed: "Reversed 3-cycle",
  "mismatched-cycle": "Sticker mismatch",
  "wrong-cycle": "Wrong pieces",
  "side-effects": "Side effects",
  "no-op": "No effect",
  "same-piece": "Same-piece target",
};

export function AlgorithmManager() {
  const algorithms = useAlgorithms();
  const subsetQuery = useSubsets("algorithm");
  const subsets = useMemo(() => subsetQuery ?? [], [subsetQuery]);
  const activeSubsetId = useTrainerStore((state) => state.activeAlgorithmSubsetId);
  const setActiveSubsetId = useTrainerStore((state) => state.setActiveAlgorithmSubsetId);

  const [validatorMethod, setValidatorMethod] = useState<BldMethod>("3style");
  const [validatorPieceType, setValidatorPieceType] = useState<PieceType>("corner");
  const [validatorTarget, setValidatorTarget] = useState("AB");
  const [validatorSequence, setValidatorSequence] = useState("[R' B' R : [R D R' , U']]");
  const [validatorResult, setValidatorResult] = useState<AlgorithmVerificationResult | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [subsetEditorOpen, setSubsetEditorOpen] = useState(false);
  const [subsetEditorMode, setSubsetEditorMode] = useState<"create" | "edit">("create");
  const [algorithmCreateOpen, setAlgorithmCreateOpen] = useState(false);
  const [csvDialogOpen, setCsvDialogOpen] = useState(false);
  const [historyAlgorithm, setHistoryAlgorithm] = useState<Algorithm | null>(null);
  const [filters, setFilters] = useState<ActiveFilter[]>([]);

  const algorithmFilters = useMemo(() => getFiltersForType('algorithm'), []);

  useEffect(() => {
    let cancelled = false;
    void verifyAlgorithm(
      validatorSequence,
      validatorTarget,
      validatorMethod,
      validatorPieceType,
    ).then((result) => {
      if (!cancelled) setValidatorResult(result);
    });
    return () => {
      cancelled = true;
    };
  }, [validatorMethod, validatorPieceType, validatorSequence, validatorTarget]);

  useEffect(() => {
    if (activeSubsetId && subsetQuery && !subsets.some((subset) => subset.id === activeSubsetId)) {
      setActiveSubsetId(null);
    }
  }, [activeSubsetId, setActiveSubsetId, subsetQuery, subsets]);

  const filterObj = useMemo(() => activeFiltersToAlgorithmFilters(filters), [filters]);

  const visibleAlgorithms = useMemo(() => {
    const subset = activeSubsetId ? subsets.find((item) => item.id === activeSubsetId) : null;
    const subsetIds = subset ? new Set(subset.items) : null;
    return filterAlgorithms(algorithms ?? [], filterObj, subsetIds ?? undefined);
  }, [activeSubsetId, algorithms, filterObj, subsets]);

  const activeSubset = subsets.find((s) => s.id === activeSubsetId);

  const handleCopy = async (algorithm: { algorithm: string; target: string }) => {
    try {
      await navigator.clipboard.writeText(algorithm.algorithm);
      setCopiedId(algorithm.target);
      window.setTimeout(() => setCopiedId((current) => (current === algorithm.target ? null : current)), 1200);
    } catch {
      // Ignore clipboard permission issues gracefully.
    }
  };

  const deleteAlgorithm = async (id: string) => {
    if (!window.confirm(`Delete algorithm ${id}? This cannot be undone.`)) return;
    try {
      await db.transaction("rw", db.algorithms, db.subsets, async () => {
        await db.algorithms.delete(id);
        const algoSubsets = await db.subsets.where("type").equals("algorithm").toArray();
        await Promise.all(
          algoSubsets
            .filter((subset) => subset.items.includes(id))
            .map((subset) =>
              db.subsets.update(subset.id, {
                items: subset.items.filter((item) => item !== id),
              }),
            ),
        );
      });
      toast.success(`Deleted algorithm ${id}`);
    } catch {
      toast.error(`Could not delete algorithm ${id}.`);
    }
  };

  const updateAlgorithm = async (id: string, patch: Partial<{ algorithm: string; notes: string }>) => {
    try {
      await db.algorithms.update(id, {
        ...patch,
        ...resetReviewState(),
      });
    } catch {
      toast.error(`Could not update algorithm ${id}.`);
    }
  };

  const saveSubset = async (name: string, selectedIds: string[]) => {
    try {
      const normalizedName = name.trim().toLocaleLowerCase();
      const currentSubsets = await db.subsets.where("type").equals("algorithm").toArray();
      const duplicate = currentSubsets.find(
        (subset) =>
          subset.id !== (subsetEditorMode === "edit" ? activeSubset?.id : undefined) &&
          subset.name.trim().toLocaleLowerCase() === normalizedName,
      );
      if (duplicate) {
        toast.error(`A subset named “${duplicate.name}” already exists.`);
        return;
      }

      if (subsetEditorMode === "edit" && activeSubset) {
        await db.subsets.update(activeSubset.id, {
          name,
          items: Array.from(new Set(selectedIds)),
        });
        toast.success(`Updated subset “${name}”`);
      } else {
        const id = crypto.randomUUID();
        await db.subsets.add({
          id,
          name,
          type: "algorithm",
          items: Array.from(new Set(selectedIds)),
          createdAt: Date.now(),
        });
        setActiveSubsetId(id);
        toast.success(`Created subset “${name}”`);
      }
      setSubsetEditorOpen(false);
    } catch {
      toast.error(
        `Could not ${subsetEditorMode === "edit" ? "update" : "create"} subset “${name}”.`,
      );
    }
  };

  const deleteSubset = async (id: string) => {
    const subset = subsets.find((item) => item.id === id);
    if (!window.confirm(`Delete subset “${subset?.name ?? id}”? This cannot be undone.`)) return;
    try {
      await db.subsets.delete(id);
      if (activeSubsetId === id) setActiveSubsetId(null);
      toast.success("Subset deleted");
    } catch {
      toast.error("Could not delete the subset.");
    }
  };

  const subsetItems = useMemo(() => {
    return (algorithms ?? []).map((alg) => ({
      id: alg.id,
      label: alg.target,
      secondaryLabel: alg.algorithm,
      method: METHOD_LABELS[alg.method],
      methodCode: alg.method,
      pieceType: alg.pieceType,
      buffer: alg.buffer,
      algorithm: alg.algorithm,
      notes: alg.notes,
    }));
  }, [algorithms]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Algorithm manager</h1>
          <p className="text-sm text-muted-foreground">
            Quick lookups for method-specific letter-pair algorithms.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border px-2 py-1 text-sm text-muted-foreground">{visibleAlgorithms.length} algorithms</span>
          <Button asChild>
            <Link to="/algorithms/train">Train algorithms</Link>
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Browse and edit</CardTitle>
          <CardDescription>
            {visibleAlgorithms.length} results in {activeSubset?.name ?? "all algorithms"}.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1 space-y-1">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Active subset
              </label>
              <Select
                value={activeSubsetId ?? "all"}
                onValueChange={(value) => setActiveSubsetId(value === "all" ? null : value)}
              >
                <SelectTrigger aria-label="Active subset">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All algorithms</SelectItem>
                  {subsets.map((subset) => (
                    <SelectItem key={subset.id} value={subset.id}>
                      {subset.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSubsetEditorMode("create");
                  setSubsetEditorOpen(true);
                }}
              >
                <Plus className="size-4" />
                Create new subset
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!activeSubset}
                onClick={() => {
                  setSubsetEditorMode("edit");
                  setSubsetEditorOpen(true);
                }}
              >
                Edit current subset
              </Button>
              {activeSubset && (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => void deleteSubset(activeSubset.id)}
                >
                  Delete subset
                </Button>
              )}
            </div>
          </div>

          <FilterBuilder
            availableFilters={algorithmFilters}
            value={filters}
            onChange={setFilters}
            placeholder="Add filter"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAlgorithmCreateOpen(true)}
            >
              <Plus className="size-4" />
              Add algorithm
            </Button>
            <Button type="button" variant="outline" onClick={() => setCsvDialogOpen(true)}>
              Import / Export CSV
            </Button>
          </div>

          <div className="overflow-hidden rounded-md border">
            <div className="max-h-[70vh] overflow-auto">
              <table className="min-w-full border-collapse text-sm">
                <thead className="sticky top-0 z-10 bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 align-middle w-20">Target</th>
                    <th className="px-3 py-2 align-middle min-w-[18rem] max-w-[36rem]">Algorithm</th>
                    <th className="px-3 py-2 align-middle min-w-[14rem]">Notes</th>
                    <th className="px-3 py-2 align-middle">Method</th>
                    <th className="px-3 py-2 align-middle">Piece / Buffer</th>
                    <th className="px-3 py-2 align-middle">Status</th>
                    <th className="px-3 py-2 align-middle">Best / Last</th>
                    <th className="px-3 py-2 align-middle">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleAlgorithms.map((algorithm) => (
                    <tr key={algorithm.id} className="border-t">
                      <td className="whitespace-nowrap px-3 py-2 align-middle font-mono text-base font-semibold">{algorithm.target}</td>
                      <td className="px-3 py-2 align-middle">
                        <Input
                          value={algorithm.algorithm}
                          onChange={(event) => void updateAlgorithm(algorithm.id, { algorithm: event.target.value })}
                          className="min-w-[18rem] max-w-[36rem] font-mono text-xs"
                          aria-label={`Algorithm for ${algorithm.target}`}
                        />
                      </td>
                      <td className="px-3 py-2 align-middle">
                        <Input
                          value={algorithm.notes ?? ""}
                          onChange={(event) => void updateAlgorithm(algorithm.id, { notes: event.target.value })}
                          className="min-w-[14rem]"
                          aria-label={`Notes for ${algorithm.target}`}
                        />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 align-middle text-muted-foreground">{METHOD_LABELS[algorithm.method]}</td>
                      <td className="whitespace-nowrap px-3 py-2 align-middle text-muted-foreground">{algorithm.pieceType} / {algorithm.buffer}</td>
                      <td className="whitespace-nowrap px-3 py-2 align-middle">{STATUS_LABELS[algorithm.status]}</td>
                      <td className="whitespace-nowrap px-3 py-2 align-middle text-muted-foreground">
                        <button
                          type="button"
                          className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          onClick={() => setHistoryAlgorithm(algorithm)}
                          aria-label={`Show attempt history for ${algorithm.target}`}
                        >
                          {algorithm.bestTimeMs === undefined
                            ? "—"
                            : formatDuration(algorithm.bestTimeMs)}{" "}
                          /{" "}
                          {algorithm.lastTimeMs === undefined
                            ? "—"
                            : formatDuration(algorithm.lastTimeMs)}
                        </button>
                      </td>
                      <td className="px-3 py-2 align-middle">
                        <div className="flex items-center gap-1">
                          <Button type="button" variant="ghost" size="icon" onClick={() => void handleCopy(algorithm)} aria-label={`Copy algorithm ${algorithm.target}`}>
                            {copiedId === algorithm.target ? <span className="text-xs">Copied</span> : <Copy className="size-4" />}
                          </Button>
                          <Button type="button" variant="ghost" size="icon" onClick={() => void deleteAlgorithm(algorithm.id)} aria-label={`Delete algorithm ${algorithm.target}`}>
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {visibleAlgorithms.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No algorithms match the current search.
            </p>
          )}
        </CardContent>
      </Card>

      <SubsetEditorDialog
        open={subsetEditorOpen}
        onOpenChange={setSubsetEditorOpen}
        mode={subsetEditorMode}
        type="algorithm"
        items={subsetItems}
        initialName={subsetEditorMode === "edit" ? activeSubset?.name ?? "" : ""}
        initialSelectedIds={subsetEditorMode === "edit" ? activeSubset?.items ?? [] : []}
        onSave={saveSubset}
      />

      <AlgorithmCreateDialog open={algorithmCreateOpen} onOpenChange={setAlgorithmCreateOpen} />

      <AlgorithmCsvImportDialog open={csvDialogOpen} onOpenChange={setCsvDialogOpen} />

      <AlgorithmHistoryDialog
        algorithm={historyAlgorithm}
        open={historyAlgorithm !== null}
        onOpenChange={(open) => {
          if (!open) setHistoryAlgorithm(null);
        }}
      />

      <Card>
        <CardHeader>
          <CardTitle>Algorithm validator</CardTitle>
          <CardDescription>Check whether a custom move sequence matches the target and method.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className={`grid gap-3 ${validatorMethod === "3style" ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
            <div className="space-y-2">
              <label className="text-sm font-medium">Method</label>
              <Select value={validatorMethod} onValueChange={(value) => setValidatorMethod(value as BldMethod)}>
                <SelectTrigger aria-label="Method"><SelectValue placeholder="Method" /></SelectTrigger>
                <SelectContent>
                  {Object.entries(METHOD_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {validatorMethod === "3style" && (
              <div className="space-y-2">
                <label className="text-sm font-medium">Piece type</label>
                <Select value={validatorPieceType} onValueChange={(value) => setValidatorPieceType(value as PieceType)}>
                  <SelectTrigger aria-label="Piece type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="corner">Corners · buffer {DEFAULT_BUFFERS["3style"].corner}</SelectItem>
                    <SelectItem value="edge">Edges · buffer {DEFAULT_BUFFERS["3style"].edge}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-2">
              <label className="text-sm font-medium">Target</label>
              <Input
                value={validatorTarget}
                onChange={(event) => setValidatorTarget(event.target.value.trim())}
                placeholder="AB"
                aria-label="Target"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Sequence</label>
            <textarea
              value={validatorSequence}
              onChange={(event) => setValidatorSequence(event.target.value)}
              placeholder="R U R' U'"
              aria-label="Sequence"
              className="min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            />
          </div>

          {validatorResult && (
            <>
              <div className={`rounded-md border p-3 text-sm ${
                validatorResult.valid
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-100"
              }`}>
                <div className="font-medium">{validatorResult.valid ? "Sequence looks valid" : "Issues found"}</div>
                <div className="mt-1 text-xs opacity-80">
                  Moves: {validatorResult.moveCount}
                  {validatorResult.deepCheck
                    ? ` • ${DEEP_KIND_LABELS[validatorResult.deepCheck.kind]}`
                    : validatorMethod !== "3style"
                      ? " • Deep check: 3-Style only"
                      : ""}
                </div>
              </div>

              {validatorResult.issues.length > 0 && (
                <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                  {validatorResult.issues.map((issue) => (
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