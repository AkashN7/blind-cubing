import { Keyboard } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isMacPlatform } from "@/lib/platform";
import { useSettingsStore } from "@/stores/settings-store";
import { getShortcutGuide } from "./keyboard-shortcuts";

function isEditableTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement
    && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

export function KeyboardShortcutHelp() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const timerMultiPhase = useSettingsStore((state) => state.timerMultiPhase);
  const guide = getShortcutGuide(pathname, {
    isMac: isMacPlatform(),
    timerMultiPhase,
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "?" || event.altKey || event.ctrlKey || event.metaKey || isEditableTarget(event.target)) {
        return;
      }

      event.preventDefault();
      setOpen(true);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        aria-label={`Keyboard shortcuts for ${guide.pageLabel}`}
      >
        <Keyboard className="size-4" />
        <span className="hidden sm:inline">Shortcuts</span>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[min(85vh,40rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{guide.pageLabel} shortcuts</DialogTitle>
            <DialogDescription>
              {guide.groups[0]?.title === "On this page"
                ? `Keyboard shortcuts available on the ${guide.pageLabel} page.`
                : "No page-specific shortcuts. These global shortcuts work here."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-5">
            {guide.groups.map((group) => (
              <section key={group.title} className="space-y-2">
                <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {group.title}
                </h3>
                <ul className="space-y-3">
                  {group.shortcuts.map(({ keys, combo, action }) => (
                    <li
                      key={action}
                      className="flex items-center justify-between gap-4 text-sm"
                    >
                      <span>{action}</span>
                      <span className="flex shrink-0 items-center gap-1">
                        {keys.map((key, index) => (
                          <Fragment key={key}>
                            {combo && index > 0 && (
                              <span className="text-muted-foreground">+</span>
                            )}
                            <kbd className="rounded border bg-muted px-2 py-1 font-mono text-xs">
                              {key}
                            </kbd>
                          </Fragment>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
