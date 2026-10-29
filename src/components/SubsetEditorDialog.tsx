import { useEffect, useMemo, useRef, useState } from "react";
import { filterAlgorithms, filterMemoPairs } from "@/lib/training/filters";
import type { Algorithm, MemoPair } from "@/db/database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FilterBuilder } from "@/components/FilterBuilder";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { activeFiltersToMemoFilters, activeFiltersToAlgorithmFilters, getFiltersForType } from "@/lib/filters/filter-definitions";
import type { ActiveFilter } from "@/lib/filters/filter-definitions";

const ALL_ITEMS_START = "__all__";

interface SubsetItem {
  id: string;
  label: string;
  secondaryLabel?: string;
  method?: string;
  methodCode?: string;
  pieceType?: string;
  buffer?: string;
  algorithm?: string;
  notes?: string;
  status?: string;
  verificationStatus?: string;
  verifiedAlgorithm?: string;
}

interface StartingSubset {
  id: string;
  name: string;
  items: readonly string[];
}

interface SubsetEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  type: "memo" | "algorithm";
  items: SubsetItem[];
  startingSubsets?: readonly StartingSubset[];
  initialName: string;
  initialSelectedIds: string[];
  onSave: (name: string, selectedIds: string[]) => Promise<void>;
}

export function SubsetEditorDialog({
  open,
  onOpenChange,
  mode,
  type,
  items,
  startingSubsets = [],
  initialName,
  initialSelectedIds,
  onSave,
}: SubsetEditorDialogProps) {
  const [name, setName] = useState(initialName);
  const [selectedIds, setSelectedIds] = useState(() => new Set(initialSelectedIds));
  const [startingSubsetId, setStartingSubsetId] = useState(ALL_ITEMS_START);
  const [saving, setSaving] = useState(false);
  const [filters, setFilters] = useState<ActiveFilter[]>([]);
  const wasOpen = useRef(false);

  const availableFilters = useMemo(() => getFiltersForType(type), [type]);

  useEffect(() => {
    if (open && !wasOpen.current) {
      setName(initialName);
      setSelectedIds(new Set(initialSelectedIds));
      setStartingSubsetId(ALL_ITEMS_START);
      setFilters([]);
    }
    wasOpen.current = open;
  }, [open, initialName, initialSelectedIds]);

  const startingSubsetIds = useMemo(() => {
    if (startingSubsetId === ALL_ITEMS_START) return null;
    const subset = startingSubsets.find((item) => item.id === startingSubsetId);
    return new Set(subset?.items ?? []);
  }, [startingSubsetId, startingSubsets]);

  const scopedItems = useMemo(() => {
    if (!startingSubsetIds) return items;
    return items.filter((item) => startingSubsetIds.has(item.id));
  }, [items, startingSubsetIds]);

  const filterObj = useMemo(() => {
    if (type === "memo") {
      return activeFiltersToMemoFilters(filters);
    }
    return activeFiltersToAlgorithmFilters(filters);
  }, [filters, type]);

  const visibleItems = useMemo(() => {
    let filtered = scopedItems;
    if (type === "memo") {
      filtered = filterMemoPairs(
        scopedItems as unknown as MemoPair[],
        filterObj as {
          pair?: string;
          firstLetter?: string;
          secondLetter?: string;
          word?: string;
          notes?: string;
          status?: string;
        }
      ) as unknown as SubsetItem[];
    } else {
      const algorithmItems = scopedItems.map(item => ({
        ...item,
        target: item.label,
        method: item.methodCode?.toLowerCase(),
        pieceType: item.pieceType?.toLowerCase(),
        status: item.status?.toLowerCase(),
        buffer: item.buffer,
        algorithm: item.algorithm,
        notes: item.notes,
        verificationStatus: item.verificationStatus,
        verifiedAlgorithm: item.verifiedAlgorithm,
      }));
      filtered = filterAlgorithms(
        algorithmItems as unknown as Algorithm[],
        filterObj as {
          target?: string;
          targetFirstLetter?: string;
          targetSecondLetter?: string;
          buffer?: string;
          algorithm?: string;
          notes?: string;
          method?: string;
          pieceType?: string;
          status?: string;
          verification?: string;
        }
      ) as unknown as SubsetItem[];
    }
    return filtered;
  }, [filterObj, scopedItems, type]);

  const toggleItem = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const applyStartingSubset = (value: string) => {
    setStartingSubsetId(value);
    setSelectedIds(new Set());
  };

  const visibleIds = visibleItems.map((item) => item.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));

  const toggleAllVisible = () => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (allVisibleSelected) {
        visibleIds.forEach((id) => next.delete(id));
      } else {
        visibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      await onSave(name.trim(), [...selectedIds]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] max-w-5xl flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle>{mode === "create" ? "Create" : "Edit"} {type === "memo" ? "memo" : "algorithm"} subset</DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? "Choose a starting subset to narrow the list, then filter and select items."
              : "Search the full list and choose which items belong to this subset."}
          </DialogDescription>
        </DialogHeader>

        <form className="flex min-h-0 flex-1 flex-col gap-4" onSubmit={handleSubmit}>
          <div className={mode === "create" ? "grid gap-3 sm:grid-cols-2" : ""}>
            <label className="space-y-1 text-sm font-medium">
              Subset name
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={type === "memo" ? "e.g. First-letter A" : "e.g. U-layer corners"}
                aria-label="Subset name"
                required
                maxLength={80}
              />
            </label>

            {mode === "create" && (
              <div className="space-y-1 text-sm font-medium">
                <span>Start from subset</span>
                <Select value={startingSubsetId} onValueChange={applyStartingSubset}>
                  <SelectTrigger aria-label="Start from subset">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_ITEMS_START}>
                      All {type === "memo" ? "pairs" : "algorithms"}
                    </SelectItem>
                    {startingSubsets.map((subset) => (
                      <SelectItem key={subset.id} value={subset.id}>
                        {subset.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <FilterBuilder
            availableFilters={availableFilters}
            value={filters}
            onChange={setFilters}
            placeholder="Add filter"
          />

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border">
            <div className="border-b px-3 py-2 text-sm text-muted-foreground">
              {selectedIds.size} selected · {visibleItems.length} shown
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              <table className="min-w-full border-collapse text-sm">
                <thead className="sticky top-0 bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="w-12 px-3 py-2 text-center">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleAllVisible}
                        aria-label={`Select all shown ${type === "memo" ? "pairs" : "algorithms"}`}
                        className="size-4 align-middle"
                      />
                    </th>
                    <th className="px-3 py-2">{type === "memo" ? "Pair" : "Target"}</th>
                    <th className="px-3 py-2">{type === "memo" ? "Word" : "Algorithm"}</th>
                    {type === "algorithm" && (
                      <>
                        <th className="px-3 py-2">Method</th>
                        <th className="px-3 py-2">Piece / Buffer</th>
                      </>
                    )}
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleItems.map((item) => (
                    <tr key={item.id} className="border-t">
                      <td className="px-3 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(item.id)}
                          onChange={() => toggleItem(item.id)}
                          aria-label={`Include ${item.label}`}
                          className="size-4 align-middle"
                        />
                      </td>
                      <td className="px-3 py-2 font-mono font-semibold">{item.label}</td>
                      <td className="px-3 py-2">{item.secondaryLabel || "—"}</td>
                      {type === "algorithm" && (
                        <>
                          <td className="px-3 py-2 text-muted-foreground capitalize">{item.method}</td>
                          <td className="px-3 py-2 text-muted-foreground">{item.pieceType} / {item.buffer}</td>
                        </>
                      )}
                      <td className="px-3 py-2 text-muted-foreground capitalize">{item.status || "—"}</td>
                      <td className="px-3 py-2 text-muted-foreground">{item.notes || "—"}</td>
                    </tr>
                  ))}
                  {visibleItems.length === 0 && (
                    <tr>
                      <td colSpan={type === "memo" ? 5 : 7} className="px-3 py-8 text-center text-muted-foreground">
                        No items match these filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !name.trim() || selectedIds.size === 0}>
              {mode === "create" ? "Create subset" : "Save changes"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}