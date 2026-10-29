import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useNavigate } from "react-router";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  NAVIGATION_PAGES,
  type NavigationPage,
} from "@/components/layout/navigation-pages";

export function CommandPalette() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const activeItemRef = useRef<HTMLButtonElement | null>(null);

  const items = useMemo(() => {
    const normalized = query.trim().toLowerCase();

    if (!normalized) return NAVIGATION_PAGES;

    return NAVIGATION_PAGES.filter((page) =>
      `${page.title} ${page.description} ${page.destination}`
        .toLowerCase()
        .includes(normalized),
    );
  }, [query]);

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

  useEffect(() => {
    if (!open) return;

    activeItemRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex, items, open]);

  const selectItem = (item: NavigationPage) => {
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
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[20%] max-w-xl translate-y-0 p-0">
          <DialogHeader className="sr-only">
            <DialogTitle>Search pages</DialogTitle>
            <DialogDescription>Jump to any page or subpage.</DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            aria-label="Search pages"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Search pages..."
            className="h-12 border-0 px-4 shadow-none focus-visible:ring-0"
          />
          <div className="max-h-[min(60vh,28rem)] overflow-y-auto border-t p-2">
            {items.length > 0 ? (
              <ul className="space-y-1">
                {items.map((item, index) => (
                  <li key={item.id}>
                    <button
                      ref={index === activeIndex ? activeItemRef : undefined}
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
              <p className="px-3 py-8 text-center text-sm text-muted-foreground">No matching pages or subpages.</p>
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
