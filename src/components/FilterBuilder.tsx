import { useMemo, useState } from "react";
import { Plus, X, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { FilterDefinition } from "@/lib/filters/filter-definitions";
import type { ActiveFilter } from "@/lib/filters/filter-definitions";
import { getFilterDefinition } from "@/lib/filters/filter-definitions";
import { cn } from "@/lib/utils";

interface FilterBuilderProps {
  availableFilters: FilterDefinition[];
  value: ActiveFilter[];
  onChange: (filters: ActiveFilter[]) => void;
  placeholder?: string;
  className?: string;
}

export function FilterBuilder({
  availableFilters,
  value,
  onChange,
  placeholder = "Add filter",
  className,
}: FilterBuilderProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const filteredDefinitions = useMemo(() => {
    return availableFilters.filter((f) =>
      f.label.toLowerCase().includes(searchQuery.toLowerCase()) &&
      !value.some((v) => v.key === f.key)
    );
  }, [availableFilters, searchQuery, value]);

  const hasTextFilter = value.some((filter) => {
    const type = getFilterDefinition(filter.key)?.type;
    return type === "text" || type === "single-letter";
  });

  const addFilter = (filter: FilterDefinition) => {
    const newFilter: ActiveFilter = {
      key: filter.key,
      value: '',
    };
    onChange([...value, newFilter]);
    setDialogOpen(false);
    setSearchQuery('');
  };

  const removeFilter = (index: number) => {
    onChange(value.filter((_, i) => i !== index));
  };

  const updateFilterValue = (index: number, newValue: string) => {
    onChange(value.map((f, i) => (i === index ? { ...f, value: newValue } : f)));
  };

  return (
    <div className={cn("w-full", className)}>
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogTrigger asChild>
          <Button
            variant="outline"
            className="justify-start gap-2"
            aria-label="Add filter"
          >
            <Plus className="size-4" />
            <span>{placeholder}</span>
          </Button>
        </DialogTrigger>
        <DialogContent className="w-72 p-4">
          <DialogHeader>
            <DialogTitle>Add Filter</DialogTitle>
            <DialogDescription>Search and select a filter to add</DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <div className="rounded-md border border-border bg-background">
              <label className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
                <Search className="size-4 text-muted-foreground" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search filters..."
                  className="flex-1 h-7 rounded-md border-none bg-transparent px-2 text-sm focus:outline-none"
                />
              </label>
              <div className="border-t border-border max-h-60 overflow-y-auto">
              {filteredDefinitions.length === 0 ? (
                <p className="px-3 py-3 text-xs text-muted-foreground text-center">
                  No filters match
                </p>
              ) : (
                filteredDefinitions.map((filter) => {
                  const isAlreadyAdded = value.some((v) => v.key === filter.key);
                  return (
                    <button
                      key={filter.key}
                      type="button"
                      disabled={isAlreadyAdded}
                      className="w-full flex items-center justify-between px-3 py-2 text-sm hover:bg-accent rounded-md transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      onClick={() => addFilter(filter)}
                    >
                      <span>{filter.label}</span>
                      {isAlreadyAdded && <span className="text-xs text-muted-foreground">Added</span>}
                    </button>
                  );
                })
              )}
            </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {value.length > 0 && (
        <div className="flex flex-wrap gap-2 mt-2">
          {value.map((filter, index) => {
            const def = getFilterDefinition(filter.key);
            const isSelect = def?.type === 'select';

            return (
              <div
                key={`${filter.key}-${index}`}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-xs"
                )}
              >
                <span className="font-medium text-muted-foreground">
                  {def?.label ?? filter.key}
                </span>
                {isSelect && def?.options ? (
                  <Select
                    value={filter.value}
                    onValueChange={(newValue) => updateFilterValue(index, newValue)}
                  >
                    <SelectTrigger
                      className="w-[160px] h-6"
                      aria-label={def?.label ?? filter.key}
                    >
                      <SelectValue placeholder={def?.placeholder} />
                    </SelectTrigger>
                    <SelectContent>
                      {def.options.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    value={filter.value}
                    onChange={(e) => updateFilterValue(index, e.target.value)}
                    placeholder={def?.placeholder}
                    className="w-32 h-6 text-xs"
                  />
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-5 w-5 p-0 text-muted-foreground hover:text-foreground"
                  onClick={() => removeFilter(index)}
                  aria-label={`Remove ${def?.label ?? filter.key} filter`}
                >
                  <X className="size-3" />
                </Button>
              </div>
            );
          })}
        </div>
      )}

      {hasTextFilter && (
        <p className="mt-1 text-[11px] text-muted-foreground">
          Separate values with commas to match any.
        </p>
      )}
    </div>
  );

  }