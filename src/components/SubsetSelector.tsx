import { Plus, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { TrainingSubset } from "@/db/database";

interface SubsetSelectorProps {
  subsets: TrainingSubset[];
  activeSubsetId: string | null;
  selectedIds: string[];
  itemLabel?: string;
  onSelectSubset: (id: string | null) => void;
  onCreateSubset: (name: string) => Promise<void> | void;
  onSaveSubset?: () => Promise<void> | void;
  onDeleteSubset?: (id: string) => Promise<void> | void;
}

export function SubsetSelector({
  subsets,
  activeSubsetId,
  selectedIds,
  itemLabel = "pairs",
  onSelectSubset,
  onCreateSubset,
  onSaveSubset,
  onDeleteSubset,
}: SubsetSelectorProps) {
  const [name, setName] = useState("");

  const subsetOptions = useMemo(
    () => [{ value: "", label: `All ${itemLabel}` }, ...subsets.map((subset) => ({ value: subset.id, label: subset.name }))],
    [itemLabel, subsets],
  );

  const selectedValue = activeSubsetId ?? "";

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="min-w-0 flex-1">
          <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Active subset
          </label>
          <Select
            value={selectedValue}
            onValueChange={(value) => onSelectSubset(value || null)}
          >
            <SelectTrigger>
              <SelectValue placeholder={`All ${itemLabel}`} />
            </SelectTrigger>
            <SelectContent>
              {subsetOptions.map((option) => (
                <SelectItem key={option.value || "all"} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2">
          {!(activeSubsetId && onSaveSubset) && (
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="New subset name"
              className="w-40"
              aria-label="New subset name"
            />
          )}
          <Button
            type="button"
            size="sm"
            variant={activeSubsetId && onSaveSubset ? "default" : "outline"}
            disabled={activeSubsetId && onSaveSubset ? false : !name.trim() || selectedIds.length === 0}
            onClick={() => {
              if (activeSubsetId && onSaveSubset) {
                void onSaveSubset();
                return;
              }
              const nextName = name.trim();
              if (!nextName || selectedIds.length === 0) return;
              void onCreateSubset(nextName);
              setName("");
            }}
          >
            <Plus className="size-4" />
            {activeSubsetId && onSaveSubset ? "Save changes" : "Save as subset"}
          </Button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{selectedIds.length} selected {itemLabel}</span>
        {activeSubsetId && onDeleteSubset && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void onDeleteSubset(activeSubsetId)}
          >
            <X className="size-4" />
            Delete active subset
          </Button>
        )}
      </div>
    </div>
  );
}
