import {
  Ban,
  CheckCircle2,
  CircleHelp,
  Copy,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { Link } from "react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { SubsetEditorDialog } from "@/components/SubsetEditorDialog";
import { ExternalAlternativesLink } from "@/components/ExternalAlternativesLink";
import { AlgorithmCreateDialog } from "@/components/AlgorithmCreateDialog";
import { AlgorithmCsvImportDialog } from "@/components/AlgorithmCsvImportDialog";
import { AlgorithmHistoryDialog } from "@/components/AlgorithmHistoryDialog";
import { FilterBuilder } from "@/components/FilterBuilder";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db, type AlgorithmStatus, type Algorithm } from "@/db/database";
import { useAlgorithms, useResolvedAlgorithmSubsets } from "@/db/hooks";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import {
  getAlgorithmVerificationState,
  verifyStoredAlgorithm,
  type AlgorithmVerificationState,
  type StoredAlgorithmVerification,
} from "@/lib/algorithms/algorithm-verification";
import { filterAlgorithms } from "@/lib/training/filters";
import { buildBlddbUrl } from "@/lib/cube/community-links";
import { formatDuration } from "@/lib/timer/solve-stats";
import { useTrainerStore } from "@/stores/trainer-store";
import { resetReviewState } from "@/lib/algorithms/spaced-repetition";
import { activeFiltersToAlgorithmFilters, getFiltersForType, type ActiveFilter } from "@/lib/filters/filter-definitions";

const STATUS_LABELS: Record<AlgorithmStatus, string> = {
  new: "New",
  learning: "Learning",
  reviewing: "Reviewing",
  mastered: "Mastered",
};

const VERIFICATION_META: Record<
  AlgorithmVerificationState,
  { label: string; className: string; description: string }
> = {
  valid: {
    label: "Valid",
    className: "text-emerald-600 dark:text-emerald-400",
    description: "Verified against the selected target.",
  },
  invalid: {
    label: "Invalid",
    className: "text-destructive",
    description: "This algorithm did not pass verification.",
  },
  unverified: {
    label: "Unverified",
    className: "text-amber-600 dark:text-amber-400",
    description: "Verify this algorithm against its target.",
  },
  unsupported: {
    label: "Unsupported",
    className: "text-muted-foreground",
    description: "Deep verification is available for 3-Style algorithms only.",
  },
};

function VerificationIcon({ state }: { state: AlgorithmVerificationState }) {
  if (state === "valid") return <CheckCircle2 className="size-3.5" />;
  if (state === "invalid") return <XCircle className="size-3.5" />;
  if (state === "unsupported") return <Ban className="size-3.5" />;
  return <CircleHelp className="size-3.5" />;
}

function VerificationIndicator({ algorithm }: { algorithm: Algorithm }) {
  const state = getAlgorithmVerificationState(algorithm);
  const meta = VERIFICATION_META[state];
  const detail =
    state === "valid" || state === "invalid"
      ? algorithm.verificationMessage
      : undefined;

  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium ${meta.className}`}
      title={detail ?? meta.description}
    >
      <VerificationIcon state={state} />
      {meta.label}
    </span>
  );
}

function EditableTableInput({
  value,
  ariaLabel,
  className,
  onCommit,
}: {
  value: string;
  ariaLabel: string;
  className?: string;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setDraft(value);
  }, [value]);

  return (
    <Input
      value={draft}
      onChange={(event) => {
        const next = event.target.value;
        setDraft(next);
        onCommit(next);
      }}
      onFocus={() => {
        focused.current = true;
      }}
      onBlur={() => {
        focused.current = false;
      }}
      className={className}
      aria-label={ariaLabel}
    />
  );
}

export function AlgorithmManager() {
  const algorithms = useAlgorithms();
  const algorithmList = useMemo(() => algorithms ?? [], [algorithms]);
  const {
    subsets,
    defaultSubsets,
    loaded: subsetsLoaded,
  } = useResolvedAlgorithmSubsets(algorithmList);
  const activeSubsetId = useTrainerStore((state) => state.activeAlgorithmSubsetId);
  const setActiveSubsetId = useTrainerStore((state) => state.setActiveAlgorithmSubsetId);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [verifyingIds, setVerifyingIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [verifyingAll, setVerifyingAll] = useState(false);

  const [subsetEditorOpen, setSubsetEditorOpen] = useState(false);
  const [subsetEditorMode, setSubsetEditorMode] = useState<"create" | "edit">("create");
  const [algorithmCreateOpen, setAlgorithmCreateOpen] = useState(false);
  const [csvDialogOpen, setCsvDialogOpen] = useState(false);
  const [historyAlgorithm, setHistoryAlgorithm] = useState<Algorithm | null>(null);
  const [filters, setFilters] = useState<ActiveFilter[]>([]);

  const algorithmFilters = useMemo(() => getFiltersForType('algorithm'), []);

  useEffect(() => {
    if (
      activeSubsetId &&
      subsetsLoaded &&
      !subsets.some((subset) => subset.id === activeSubsetId)
    ) {
      setActiveSubsetId(null);
    }
  }, [activeSubsetId, setActiveSubsetId, subsetsLoaded, subsets]);

  const filterObj = useMemo(() => activeFiltersToAlgorithmFilters(filters), [filters]);

  const visibleAlgorithms = useMemo(() => {
    const subset = activeSubsetId ? subsets.find((item) => item.id === activeSubsetId) : null;
    const subsetIds = subset ? new Set(subset.items) : null;
    return filterAlgorithms(algorithmList, filterObj, subsetIds ?? undefined);
  }, [activeSubsetId, algorithmList, filterObj, subsets]);

  const activeSubset = subsets.find((s) => s.id === activeSubsetId);
  const verifiableAlgorithms = useMemo(
    () =>
      visibleAlgorithms.filter((algorithm) => algorithm.method === "3style"),
    [visibleAlgorithms],
  );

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
        ...(patch.algorithm !== undefined
          ? { verificationStatus: "unverified" as const }
          : {}),
        ...resetReviewState(),
      });
    } catch {
      toast.error(`Could not update algorithm ${id}.`);
    }
  };

  const setAlgorithmVerifying = (id: string, active: boolean) => {
    setVerifyingIds((current) => {
      const next = new Set(current);
      if (active) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const verifyOne = async (algorithm: Algorithm) => {
    setAlgorithmVerifying(algorithm.id, true);
    try {
      const current = await db.algorithms.get(algorithm.id);
      if (!current) {
        toast.error(`Could not verify algorithm ${algorithm.target}.`);
        return;
      }
      const { result, patch } = await verifyStoredAlgorithm(current);
      await db.algorithms.update(current.id, patch);

      if (result.valid) {
        toast.success(`Algorithm ${current.target} is valid.`, {
          description: patch.verificationMessage,
        });
      } else {
        toast.error(`Algorithm ${current.target} is invalid.`, {
          description: patch.verificationMessage,
        });
      }
    } catch {
      toast.error(`Could not verify algorithm ${algorithm.target}.`);
    } finally {
      setAlgorithmVerifying(algorithm.id, false);
    }
  };

  const verifyAll = async () => {
    if (verifyingAll || verifiableAlgorithms.length === 0) return;

    const targets = [...verifiableAlgorithms];
    let valid = 0;
    let invalid = 0;
    let failed = 0;
    setVerifyingAll(true);

    try {
      const results = await Promise.all(
        targets.map(async (algorithm) => {
          try {
            return {
              algorithm,
              ...(await verifyStoredAlgorithm(algorithm)),
            };
          } catch {
            return { algorithm, failed: true as const };
          }
        }),
      );

      const updates: Array<{
        id: string;
        patch: StoredAlgorithmVerification["patch"];
      }> = [];

      for (const item of results) {
        if ("failed" in item) {
          failed += 1;
          continue;
        }

        const { algorithm, result, patch } = item;
        if (result.valid) valid += 1;
        else invalid += 1;

        const unchanged =
          getAlgorithmVerificationState(algorithm) ===
            patch.verificationStatus &&
          (result.valid ||
            algorithm.verificationMessage === patch.verificationMessage);
        if (!unchanged) updates.push({ id: algorithm.id, patch });
      }

      if (updates.length > 0) {
        await db.transaction("rw", db.algorithms, async () => {
          await Promise.all(
            updates.map(({ id, patch }) => db.algorithms.update(id, patch)),
          );
        });
      }

      if (invalid === 0 && failed === 0) {
        toast.success(`Verified ${valid} algorithms.`);
      } else {
        toast.error(
          `Verification finished: ${valid} valid, ${invalid} invalid${
            failed > 0 ? `, ${failed} failed` : ""
          }.`,
        );
      }
    } catch {
      toast.error("Could not verify all algorithms.");
    } finally {
      setVerifyingAll(false);
    }
  };

  const saveSubset = async (name: string, selectedIds: string[]) => {
    if (subsetEditorMode === "edit" && activeSubset?.builtIn) return;

    try {
      const normalizedName = name.trim().toLocaleLowerCase();
      const currentSubsets = await db.subsets.where("type").equals("algorithm").toArray();
      const duplicate = [...defaultSubsets, ...currentSubsets].find(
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
    if (!subset || subset.builtIn) return;
    if (!window.confirm(`Delete subset “${subset.name}”? This cannot be undone.`)) return;
    try {
      await db.subsets.delete(id);
      if (activeSubsetId === id) setActiveSubsetId(null);
      toast.success("Subset deleted");
    } catch {
      toast.error("Could not delete the subset.");
    }
  };

  const subsetItems = useMemo(() => {
    return algorithmList.map((alg) => ({
      id: alg.id,
      label: alg.target,
      secondaryLabel: alg.algorithm,
      method: METHOD_LABELS[alg.method],
      methodCode: alg.method,
      pieceType: alg.pieceType,
      buffer: alg.buffer,
      algorithm: alg.algorithm,
      notes: alg.notes,
      status: alg.status,
      verificationStatus: alg.verificationStatus,
      verifiedAlgorithm: alg.verifiedAlgorithm,
    }));
  }, [algorithmList]);

  return (
    <div className="flex flex-1 flex-col gap-4 sm:gap-6">
      <div className="flex shrink-0 flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Algorithm manager</h1>
          <p className="text-sm text-muted-foreground">
            Quick lookups for method-specific letter-pair algorithms.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border px-2 py-1 text-sm text-muted-foreground">{visibleAlgorithms.length} algorithms</span>
          <Button variant="outline" asChild>
            <Link to="/algorithms/validator">
              <ShieldCheck className="size-4" />
              Validate algorithms
            </Link>
          </Button>
          <Button asChild>
            <Link to="/algorithms/train">Train algorithms</Link>
          </Button>
        </div>
      </div>

      <Card className="flex flex-1 flex-col">
        <CardHeader className="shrink-0 p-4 sm:p-6">
          <CardTitle>Browse and edit</CardTitle>
          <CardDescription>
            {visibleAlgorithms.length} results in {activeSubset?.name ?? "all algorithms"}.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-1 flex-col gap-3 p-4 pt-0 sm:gap-4 sm:p-6 sm:pt-0">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Active subset
                </label>
                {(!activeSubsetId || activeSubset?.builtIn) && (
                  <span className="rounded-full border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    Default
                  </span>
                )}
              </div>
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
                disabled={!activeSubset || activeSubset.builtIn}
                title={
                  activeSubset?.builtIn
                    ? "Default subsets cannot be edited."
                    : undefined
                }
                onClick={() => {
                  setSubsetEditorMode("edit");
                  setSubsetEditorOpen(true);
                }}
              >
                Edit current subset
              </Button>
              {activeSubset && !activeSubset.builtIn && (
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

          <div className="flex flex-wrap items-start justify-between gap-2">
            <FilterBuilder
              availableFilters={algorithmFilters}
              value={filters}
              onChange={setFilters}
              placeholder="Add filter"
              className="w-auto"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={verifyingAll || verifiableAlgorithms.length === 0}
                onClick={() => void verifyAll()}
                title="Verify the visible 3-Style algorithms. OP and M2 are unsupported."
              >
                {verifyingAll ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <ShieldCheck className="size-4" />
                )}
                {verifyingAll
                  ? "Verifying…"
                  : `Verify all (${verifiableAlgorithms.length})`}
              </Button>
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
          </div>

          <div className="min-h-32 flex-1 overflow-auto rounded-md border [contain:size]">
            <table className="min-w-full border-collapse text-sm">
                <thead className="sticky top-0 z-10 bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 align-middle w-20">Target</th>
                    <th className="px-3 py-2 align-middle min-w-[18rem] max-w-[36rem]">Algorithm</th>
                    <th className="px-3 py-2 align-middle min-w-[14rem]">Notes</th>
                    <th className="px-3 py-2 align-middle">Method</th>
                    <th className="px-3 py-2 align-middle">Piece / Buffer</th>
                    <th className="px-3 py-2 align-middle">Verification</th>
                    <th className="px-3 py-2 align-middle">Status</th>
                    <th className="px-3 py-2 align-middle">Best / Last</th>
                    <th className="px-3 py-2 align-middle">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleAlgorithms.map((algorithm) => {
                    const blddbUrl =
                      algorithm.method === "3style"
                        ? buildBlddbUrl(
                            algorithm.pieceType,
                            algorithm.buffer,
                            algorithm.target,
                          )
                        : null;
                    return (
                    <tr key={algorithm.id} className="border-t">
                      <td className="whitespace-nowrap px-3 py-2 align-middle font-mono text-base font-semibold">
                        {blddbUrl ? (
                          <ExternalAlternativesLink
                            href={blddbUrl}
                            label={algorithm.target}
                            source="BLDDB"
                            description="Find alternative algorithms"
                          />
                        ) : (
                          algorithm.target
                        )}
                      </td>
                      <td className="px-3 py-2 align-middle">
                        <EditableTableInput
                          value={algorithm.algorithm}
                          onCommit={(value) => void updateAlgorithm(algorithm.id, { algorithm: value })}
                          className="min-w-[18rem] max-w-[36rem] font-mono text-xs"
                          ariaLabel={`Algorithm for ${algorithm.target}`}
                        />
                      </td>
                      <td className="px-3 py-2 align-middle">
                        <EditableTableInput
                          value={algorithm.notes ?? ""}
                          onCommit={(value) => void updateAlgorithm(algorithm.id, { notes: value })}
                          className="min-w-[14rem]"
                          ariaLabel={`Notes for ${algorithm.target}`}
                        />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 align-middle text-muted-foreground">{METHOD_LABELS[algorithm.method]}</td>
                      <td className="whitespace-nowrap px-3 py-2 align-middle text-muted-foreground">{algorithm.pieceType} / {algorithm.buffer}</td>
                      <td className="whitespace-nowrap px-3 py-2 align-middle">
                        <VerificationIndicator algorithm={algorithm} />
                      </td>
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
                          {algorithm.method === "3style" && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              disabled={verifyingAll || verifyingIds.has(algorithm.id)}
                              onClick={() => void verifyOne(algorithm)}
                              aria-label={`Verify algorithm ${algorithm.target}`}
                              title={`Verify algorithm ${algorithm.target}`}
                            >
                              {verifyingIds.has(algorithm.id) ? (
                                <Loader2 className="size-4 animate-spin" />
                              ) : (
                                <ShieldCheck className="size-4" />
                              )}
                            </Button>
                          )}
                          <Button type="button" variant="ghost" size="icon" onClick={() => void handleCopy(algorithm)} aria-label={`Copy algorithm ${algorithm.target}`}>
                            {copiedId === algorithm.target ? <span className="text-xs">Copied</span> : <Copy className="size-4" />}
                          </Button>
                          <Button type="button" variant="ghost" size="icon" onClick={() => void deleteAlgorithm(algorithm.id)} aria-label={`Delete algorithm ${algorithm.target}`}>
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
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
        startingSubsets={subsets}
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
    </div>
  );
}