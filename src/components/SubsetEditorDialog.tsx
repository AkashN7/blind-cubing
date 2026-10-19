import { useEffect, useMemo, useState } from "react";
import { filterAlgorithms, filterMemoPairs } from "@/lib/training/filters";
import type { Algorithm, MemoPair } from "@/db/database";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FilterBuilder } from "@/components/FilterBuilder";
import { activeFiltersToMemoFilters, activeFiltersToAlgorithmFilters, getFiltersForType } from "@/lib/filters/filter-definitions";
import type { ActiveFilter } from "@/lib/filters/filter-definitions";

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
}

interface SubsetEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "create" | "edit";
  type: "memo" | "algorithm";
  items: SubsetItem[];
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
  initialName,
  initialSelectedIds,
  onSave,
}: SubsetEditorDialogProps) {
  const [name, setName] = useState(initialName);
  const [selectedIds, setSelectedIds] = useState(() => new Set(initialSelectedIds));
  const [saving, setSaving] = useState(false);
  const [filters, setFilters] = useState<ActiveFilter[]>([]);

  const availableFilters = useMemo(() => getFiltersForType(type), [type]);

  useEffect(() => {
    if (!open) return;
    setName(initialName);
    setSelectedIds(new Set(initialSelectedIds));
    setFilters([]);
  }, [open, initialName, initialSelectedIds]);

  const filterObj = useMemo(() => {
    if (type === "memo") {
      return activeFiltersToMemoFilters(filters);
    }
    return activeFiltersToAlgorithmFilters(filters);
  }, [filters, type]);

  const visibleItems = useMemo(() => {
    let filtered = items;
    if (type === "memo") {
      filtered = filterMemoPairs(
        items as unknown as MemoPair[],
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
      const algorithmItems = items.map(item => ({
        ...item,
        target: item.label,
        method: item.methodCode?.toLowerCase(),
        pieceType: item.pieceType?.toLowerCase(),
        status: item.status?.toLowerCase(),
        buffer: item.buffer,
        algorithm: item.algorithm,
        notes: item.notes,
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
        }
      ) as unknown as SubsetItem[];
    }
    return filtered;
  }, [items, filterObj, type]);

  const toggleItem = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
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
            Search the full list and choose which items belong to this subset.
          </DialogDescription>
        </DialogHeader>

        <form className="flex min-h-0 flex-1 flex-col gap-4" onSubmit={handleSubmit}>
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