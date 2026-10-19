import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useNavigate } from "react-router";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { db } from "@/db/database";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { isMacPlatform } from "@/lib/platform";

interface PaletteItem {
  id: string;
  title: string;
  description: string;
  destination: string;
}

const ROUTES: PaletteItem[] = [
  { id: "home", title: "Home", description: "Dashboard and quick links", destination: "/" },
  { id: "memo", title: "Memo words", description: "Manage letter-pair words", destination: "/memo" },
  { id: "memo-trainer", title: "Memo trainer", description: "Drill memo words", destination: "/memo/train" },
  { id: "algorithms", title: "Algorithms", description: "Manage algorithms and subsets", destination: "/algorithms" },
  { id: "algorithm-trainer", title: "Algorithm trainer", description: "Practice algorithms", destination: "/algorithms/train" },
  { id: "scramble", title: "Scramble trainer", description: "Practice and verify memo", destination: "/scramble-trainer" },
  { id: "timer", title: "Timer", description: "Time blindfold solves", destination: "/timer" },
  { id: "stats", title: "Statistics", description: "Review solve performance", destination: "/stats" },
  { id: "settings", title: "Settings", description: "Configure the app", destination: "/settings" },
];

export function CommandPalette() {
  const navigate = useNavigate();
  const algorithms = useLiveQuery(() => db.algorithms.toArray(), []);
  const memoPairs = useLiveQuery(() => db.memoPairs.toArray(), []);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const items = useMemo(() => {
    const records: PaletteItem[] = [
      ...(algorithms ?? []).map((algorithm) => ({
        id: `algorithm-${algorithm.id}`,
        title: `${algorithm.target} — ${algorithm.method.toUpperCase()} algorithm`,
        description: `${algorithm.pieceType}, buffer ${algorithm.buffer}: ${algorithm.algorithm}`,
        destination: "/algorithms",
      })),
      ...(memoPairs ?? []).map((pair) => ({
        id: `memo-${pair.id}`,
        title: `${pair.id} — ${pair.word || "No memo word"}`,
        description: "Letter-pair memo",
        destination: "/memo",
      })),
    ];
    const searchable = [...ROUTES, ...records];
    const normalized = query.trim().toLowerCase();

    return (normalized
      ? searchable.filter((item) => `${item.title} ${item.description}`.toLowerCase().includes(normalized))
      : ROUTES
    ).slice(0, 30);
  }, [algorithms, memoPairs, query]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery("");
      setActiveIndex(0);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const selectItem = (item: PaletteItem) => {
    navigate(item.destination);
    setOpen(false);
  };

  const handleInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && items.length > 0) {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % items.length);
    } else if (event.key === "ArrowUp" && items.length > 0) {
      event.preventDefault();
      setActiveIndex((index) => (index - 1 + items.length) % items.length);
    } else if (event.key === "Enter" && items[activeIndex]) {
      event.preventDefault();
      selectItem(items[activeIndex]);
    }
  };

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)} aria-label="Search">
        <Search className="size-4" />
        <span className="hidden sm:inline">Search</span>
        <span className="hidden items-center gap-1 text-[10px] sm:flex">
          <kbd className="rounded border px-1.5 py-0.5">{isMacPlatform() ? "⌘" : "Ctrl"}</kbd>
          <span className="text-muted-foreground">+</span>
          <kbd className="rounded border px-1.5 py-0.5">K</kbd>
        </span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[20%] max-w-xl translate-y-0 p-0">
          <DialogHeader className="sr-only">
            <DialogTitle>Command palette</DialogTitle>
            <DialogDescription>Search pages, algorithms, and letter pairs.</DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Search pages, algorithms, or letter pairs..."
            className="h-12 border-0 px-4 shadow-none focus-visible:ring-0"
          />
          <div className="max-h-[min(60vh,28rem)] overflow-y-auto border-t p-2">
            {items.length > 0 ? (
              <ul className="space-y-1">
                {items.map((item, index) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`w-full rounded-md px-3 py-2 text-left ${index === activeIndex ? "bg-accent text-accent-foreground" : "hover:bg-accent/50"}`}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => selectItem(item)}
                    >
                      <span className="block text-sm font-medium">{item.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">{item.description}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-3 py-8 text-center text-sm text-muted-foreground">No matching pages or training items.</p>
            )}
          </div>
          <div className="border-t px-4 py-2 text-xs text-muted-foreground">
            Use ↑/↓ to navigate, Enter to open, Esc to close
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
