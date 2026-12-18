import { Bookmark, Check, ChevronDown, Pencil, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  deleteSavedView,
  isStarterSavedView,
  loadSavedViews,
  renameSavedView,
  saveView,
  serializeStatsSearchParams,
  type SavedStatsView,
  type StatsFilterState,
} from "@/lib/stats/global-filters";

export function SavedViewsMenu({
  filters,
}: {
  filters: StatsFilterState;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [views, setViews] = useState<SavedStatsView[]>(() => loadSavedViews());
  const [menuOpen, setMenuOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [viewName, setViewName] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        menuRef.current &&
        event.target instanceof Node &&
        !menuRef.current.contains(event.target)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const openMenu = () => {
    setViews(loadSavedViews());
    setMenuOpen((open) => !open);
  };

  const applyView = (view: SavedStatsView) => {
    const params = serializeStatsSearchParams(view.state);
    const search = params.toString();
    navigate(
      {
        pathname: location.pathname,
        search: search ? `?${search}` : "",
      },
      { replace: true },
    );
    setMenuOpen(false);
  };

  const openSaveDialog = () => {
    setMenuOpen(false);
    setViewName("");
    setSaveOpen(true);
  };

  const openManageDialog = () => {
    setMenuOpen(false);
    setDrafts({});
    setViews(loadSavedViews());
    setManageOpen(true);
  };

  const handleSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const saved = saveView(viewName, filters);
    const next = loadSavedViews();
    setViews(next.map((view) => (view.id === saved.id ? saved : view)));
    setSaveOpen(false);
    setViewName("");
  };

  const handleRename = (view: SavedStatsView) => {
    const nextName = drafts[view.id] ?? view.name;
    if (!nextName.trim()) return;
    setViews(renameSavedView(view.id, nextName));
    setDrafts((current) => {
      const next = { ...current };
      delete next[view.id];
      return next;
    });
  };

  const handleDelete = (view: SavedStatsView) => {
    setViews(deleteSavedView(view.id));
    setDrafts((current) => {
      const next = { ...current };
      delete next[view.id];
      return next;
    });
  };

  const customViews = views.filter((view) => !isStarterSavedView(view.id));

  return (
    <div className="relative" ref={menuRef}>
      <Button
        type="button"
        variant="outline"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={openMenu}
      >
        <Bookmark className="size-4" />
        Saved views
        <ChevronDown className="size-4" />
      </Button>

      {menuOpen && (
        <div
          role="menu"
          aria-label="Saved views"
          className="absolute right-0 z-40 mt-2 w-64 rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md"
        >
          {views.length === 0 ? (
            <p className="px-2 py-2 text-xs text-muted-foreground">
              No saved views yet.
            </p>
          ) : (
            views.map((view) => (
              <button
                key={view.id}
                type="button"
                role="menuitem"
                className="flex w-full items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:bg-accent"
                onClick={() => applyView(view)}
              >
                <span className="truncate">{view.name}</span>
                {isStarterSavedView(view.id) && (
                  <span className="shrink-0 text-[10px] uppercase tracking-wide text-muted-foreground">
                    Starter
                  </span>
                )}
              </button>
            ))
          )}
          <div className="my-1 border-t" />
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:bg-accent"
            onClick={openSaveDialog}
          >
            <Check className="size-3.5" />
            Save current view…
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:bg-accent"
            onClick={openManageDialog}
          >
            <Pencil className="size-3.5" />
            Manage views…
          </button>
        </div>
      )}

      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save current view</DialogTitle>
            <DialogDescription>
              Save the current tab, range, compare window, and filters as a
              reusable view.
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={handleSave}>
            <div className="space-y-2">
              <Label htmlFor="saved-view-name">View name</Label>
              <Input
                id="saved-view-name"
                value={viewName}
                onChange={(event) => setViewName(event.target.value)}
                placeholder="e.g. Weekly focus"
                autoFocus
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSaveOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={!viewName.trim()}>
                Save view
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={manageOpen} onOpenChange={setManageOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Manage saved views</DialogTitle>
            <DialogDescription>
              Rename or delete your custom saved views. Starter views stay
              available.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-80 space-y-2 overflow-y-auto">
            {customViews.length === 0 ? (
              <p className="py-3 text-sm text-muted-foreground">
                No custom saved views yet.
              </p>
            ) : (
              customViews.map((view) => {
                const draft = drafts[view.id] ?? view.name;
                return (
                  <div
                    key={view.id}
                    className="flex flex-wrap items-center gap-2 rounded-md border p-2"
                  >
                    <Input
                      aria-label={`Rename ${view.name}`}
                      className="min-w-0 flex-1"
                      value={draft}
                      onChange={(event) =>
                        setDrafts((current) => ({
                          ...current,
                          [view.id]: event.target.value,
                        }))
                      }
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!draft.trim()}
                      onClick={() => handleRename(view)}
                    >
                      Rename
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Delete ${view.name}`}
                      onClick={() => handleDelete(view)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                );
              })
            )}
          </div>
          <div className="flex justify-end">
            <Button type="button" variant="outline" onClick={() => setManageOpen(false)}>
              Done
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
