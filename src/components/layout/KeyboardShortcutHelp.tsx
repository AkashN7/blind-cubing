import { Fragment, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { isMacPlatform } from "@/lib/platform";

interface Shortcut {
  keys: string[];
  combo?: boolean;
  action: string;
}

function getShortcuts(isMac: boolean): Shortcut[] {
  return [
    { keys: ["?"], action: "Show this shortcut guide" },
    { keys: [isMac ? "⌘" : "Ctrl", "K"], combo: true, action: "Open the command palette" },
    { keys: ["Space"], action: "Hold, then release to start; press to stop the algorithm timer" },
    { keys: ["Tab"], action: "Reveal the memo word or the full algorithm (uses a hint)" },
    { keys: ["←", "→"], action: "Reveal or hide one algorithm move (uses a hint)" },
    {
      keys: [isMac ? "⌥" : "Alt", "←/→"],
      combo: true,
      action: "Go to the previous or next letter pair",
    },
    { keys: ["Esc"], action: "Reset the algorithm timer without recording" },
  ];
}

function isEditableTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement
    && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

export function KeyboardShortcutHelp() {
  const [open, setOpen] = useState(false);
  const shortcuts = getShortcuts(isMacPlatform());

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
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        Shortcuts <kbd className="ml-1 rounded border px-1.5 py-0.5 text-[10px]">?</kbd>
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Keyboard shortcuts</DialogTitle>
            <DialogDescription>Shortcuts available in the current app experience.</DialogDescription>
          </DialogHeader>
          <ul className="space-y-3">
            {shortcuts.map(({ keys, combo, action }) => (
              <li key={action} className="flex items-center justify-between gap-4 text-sm">
                <span>{action}</span>
                <span className="flex shrink-0 items-center gap-1">
                  {keys.map((key, index) => (
                    <Fragment key={key}>
                      {combo && index > 0 && <span className="text-muted-foreground">+</span>}
                      <kbd className="rounded border bg-muted px-2 py-1 font-mono text-xs">
                        {key}
                      </kbd>
                    </Fragment>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
