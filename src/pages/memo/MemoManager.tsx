import { Plus, Trash2 } from "lucide-react";
import { Link } from "react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CsvImportDialog } from "@/components/CsvImportDialog";
import { SubsetEditorDialog } from "@/components/SubsetEditorDialog";
import { MemoPairCreateDialog } from "@/components/MemoPairCreateDialog";
import { FilterBuilder } from "@/components/FilterBuilder";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { db, type MemoPair } from "@/db/database";
import { useMemoPairs, useResolvedMemoSubsets } from "@/db/hooks";
import { exportMemoCsv, type MemoCsvRow } from "@/lib/csv/memo-csv";
import {
  formatReviewDue,
  resetReviewState,
} from "@/lib/algorithms/spaced-repetition";
import { filterMemoPairs } from "@/lib/training/filters";
import { activeFiltersToMemoFilters, getFiltersForType, type ActiveFilter } from "@/lib/filters/filter-definitions";
import { useTrainerStore } from "@/stores/trainer-store";

const EMPTY_SUBSET_IDS: string[] = [];

export function MemoManager() {
  const memoPairs = useMemoPairs();
  const pairs = useMemo(() => memoPairs ?? [], [memoPairs]);
  const {
    subsets,
    defaultSubsets,
    loaded: subsetsLoaded,
  } = useResolvedMemoSubsets(pairs);
  const activeSubsetId = useTrainerStore((state) => state.activeSubsetId);
  const setActiveSubsetId = useTrainerStore((state) => state.setActiveSubsetId);
  const [csvDialogOpen, setCsvDialogOpen] = useState(false);
  const [pairCreateOpen, setPairCreateOpen] = useState(false);
  const [subsetEditorOpen, setSubsetEditorOpen] = useState(false);
  const [subsetEditorMode, setSubsetEditorMode] = useState<"create" | "edit">("create");
  const [filters, setFilters] = useState<ActiveFilter[]>([]);
  const activeSubset = subsets.find((item) => item.id === activeSubsetId);

  const memoFilters = useMemo(() => getFiltersForType('memo'), []);

  const subsetItems = useMemo(() => {
    return pairs.map((pair) => ({
      id: pair.id,
      label: pair.id,
      secondaryLabel: pair.word,
    }));
  }, [pairs]);

  useEffect(() => {
    if (activeSubsetId && subsetsLoaded && !activeSubset) {
      setActiveSubsetId(null);
    }
  }, [activeSubset, activeSubsetId, setActiveSubsetId, subsetsLoaded]);

  const pairsInActiveSubset = useMemo(() => {
    if (!activeSubset) return pairs;
    const includedIds = new Set(activeSubset.items);
    return pairs.filter((pair) => includedIds.has(pair.id));
  }, [activeSubset, pairs]);

  const filterObj = useMemo(() => activeFiltersToMemoFilters(filters), [filters]);

  const visiblePairs = useMemo(() => {
    return filterMemoPairs(pairsInActiveSubset, filterObj);
  }, [pairsInActiveSubset, filterObj]);

  const updatePair = async (id: string, patch: Partial<MemoPair>) => {
    try {
      await db.memoPairs.update(id, patch);
    } catch {
      toast.error(`Could not update letter pair ${id}.`);
    }
  };

  const updateMemoWord = async (pair: MemoPair, word: string) => {
    if (word === pair.word) return;
    await updatePair(pair.id, {
      word,
      ...resetReviewState(),
    });
  };

  const saveSubset = async (name: string, selectedIds: string[]) => {
    if (subsetEditorMode === "edit" && activeSubset?.builtIn) return;

    try {
      const normalizedName = name.trim().toLocaleLowerCase();
      const currentSubsets = await db.subsets.where("type").equals("memo").toArray();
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
          type: "memo",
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

  const deletePair = async (id: string) => {
    if (!window.confirm(`Delete letter pair ${id}? This cannot be undone.`)) return;
    try {
      await db.transaction(
        "rw",
        db.memoPairs,
        db.memoReviews,
        db.subsets,
        async () => {
          await db.memoPairs.delete(id);
          await db.memoReviews.where("pairId").equals(id).delete();
          const memoSubsets = await db.subsets
            .where("type")
            .equals("memo")
            .toArray();
          await Promise.all(
            memoSubsets
              .filter((subset) => subset.items.includes(id))
              .map((subset) =>
                db.subsets.update(subset.id, {
                  items: subset.items.filter((item) => item !== id),
                }),
              ),
          );
        },
      );
      toast.success(`Deleted letter pair ${id}`);
    } catch {
      toast.error(`Could not delete letter pair ${id}.`);
    }
  };

  const handleCsvImport = async (rows: MemoCsvRow[], mode: "merge" | "replace") => {
    const rowMap = new Map((await db.memoPairs.toArray()).map((pair) => [pair.id, pair]));

    const nextRows = rows.map((row) => {
      const existing = rowMap.get(row.id);
      return {
        id: row.id,
        word: row.word ?? existing?.word ?? "",
        notes: row.notes ?? existing?.notes ?? "",
        correctCount: existing?.correctCount ?? 0,
        incorrectCount: existing?.incorrectCount ?? 0,
        ...(existing && (row.word === undefined || row.word === existing.word)
          ? {
              status: existing.status,
              lastReviewed: existing.lastReviewed,
              nextReviewAt: existing.nextReviewAt,
              easeFactor: existing.easeFactor,
              interval: existing.interval,
              repetitions: existing.repetitions,
            }
          : resetReviewState()),
      } satisfies MemoPair;
    });

    await db.transaction("rw", db.memoPairs, db.memoReviews, async () => {
      if (mode === "replace") {
        await db.memoPairs.clear();
        await db.memoReviews.clear();
      }
      await db.memoPairs.bulkPut(nextRows);
    });

    toast.success(`Imported ${nextRows.length} memo rows`);
  };

  const exportCsv = async () => {
    const rows = visiblePairs.map((pair) => ({
      id: pair.id,
      word: pair.word ?? "",
      notes: pair.notes ?? "",
    }));

    const csv = exportMemoCsv(rows);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "blindcubing-memo.csv";
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Exported memo CSV");
  };

  return (
    <div className="flex flex-1 flex-col gap-4 sm:gap-6">
      <div className="flex shrink-0 flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Memo manager</h1>
          <p className="text-sm text-muted-foreground">
            Search and update your memo words for each Speffz pair.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border px-2 py-1 text-sm text-muted-foreground">{pairs.length} letter pairs</span>
          <Button asChild>
            <Link to="/memo/train">Train memo pairs</Link>
          </Button>
        </div>
      </div>

      <Card className="flex flex-1 flex-col">
        <CardHeader className="shrink-0 p-4 sm:p-6">
          <CardTitle>Browse and edit</CardTitle>
          <CardDescription>
            {visiblePairs.length} results in {activeSubset?.name ?? "all pairs"}.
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
                  <SelectItem value="all">All pairs</SelectItem>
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

          <FilterBuilder
            availableFilters={memoFilters}
            value={filters}
            onChange={setFilters}
            placeholder="Add filter"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPairCreateOpen(true)}
            >
              <Plus className="size-4" />
              Add letter pair
            </Button>
            <Button type="button" variant="outline" onClick={() => setCsvDialogOpen(true)}>
              Import / Export CSV
            </Button>
          </div>

          <div className="min-h-32 flex-1 overflow-auto rounded-md border [contain:size]">
            <table className="min-w-full border-collapse text-sm">
                <thead className="sticky top-0 z-10 bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 align-middle">Pair</th>
                    <th className="px-3 py-2 align-middle">Word</th>
                    <th className="px-3 py-2 align-middle">Notes</th>
                    <th className="px-3 py-2 align-middle">Stats</th>
                    <th className="px-3 py-2 align-middle">Review status</th>
                    <th className="px-3 py-2 align-middle">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visiblePairs.map((pair) => (
                    <tr key={pair.id} className="border-t">
                      <td className="px-3 py-2 align-middle font-mono text-base font-semibold text-foreground">
                        {pair.id}
                      </td>
                      <td className="px-3 py-2 align-middle">
                        <Input
                          value={pair.word ?? ""}
                          onChange={(event) =>
                            void updateMemoWord(pair, event.target.value)
                          }
                          className="min-w-[12rem]"
                        />
                      </td>
                      <td className="px-3 py-2 align-middle">
                        <Input
                          value={pair.notes ?? ""}
                          onChange={(event) =>
                            void updatePair(pair.id, { notes: event.target.value })
                          }
                          className="min-w-[14rem]"
                        />
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 align-middle text-muted-foreground">
                        {pair.correctCount ?? 0} ✓ / {pair.incorrectCount ?? 0} ✕
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 align-middle text-muted-foreground">
                        <span className="capitalize">{pair.status ?? "new"}</span>
                        {pair.status !== "new" && pair.nextReviewAt !== undefined && (
                          <span className="ml-1">
                            · {formatReviewDue(pair.nextReviewAt)}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 align-middle">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete pair ${pair.id}`}
                          onClick={() => void deletePair(pair.id)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
          </div>

          {visiblePairs.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No memo pairs match the current search.
            </p>
          )}
        </CardContent>
      </Card>

      <SubsetEditorDialog
        open={subsetEditorOpen}
        onOpenChange={setSubsetEditorOpen}
        mode={subsetEditorMode}
        type="memo"
        items={subsetItems}
        startingSubsets={subsets}
        initialName={subsetEditorMode === "edit" ? activeSubset?.name ?? "" : ""}
        initialSelectedIds={
          subsetEditorMode === "edit"
            ? activeSubset?.items ?? EMPTY_SUBSET_IDS
            : EMPTY_SUBSET_IDS
        }
        onSave={saveSubset}
      />

      <CsvImportDialog
        open={csvDialogOpen}
        onOpenChange={setCsvDialogOpen}
        onImport={async (rows, mode) => {
          await handleCsvImport(rows, mode);
        }}
        onExport={() => {
          void exportCsv();
        }}
      />

      <MemoPairCreateDialog
        open={pairCreateOpen}
        onOpenChange={setPairCreateOpen}
      />
    </div>
  );
}
