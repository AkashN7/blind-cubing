import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { KeyboardShortcutHelp } from "@/components/layout/KeyboardShortcutHelp";
import { MobileNavDrawer } from "@/components/layout/MobileNavDrawer";
import { PwaControls } from "@/components/layout/PwaControls";
import { useSettingsStore } from "@/stores/settings-store";

export function Header() {
  const toggleTheme = useSettingsStore((state) => state.toggleTheme);

  return (
    <header className="flex h-14 items-center justify-between border-b px-4 md:px-6">
      <div className="flex min-w-0 items-center gap-1 md:hidden">
        <MobileNavDrawer />
        <p className="truncate text-sm font-medium">BlindCubing</p>
      </div>
      <div className="ml-auto flex items-center gap-1">
        <CommandPalette />
        <KeyboardShortcutHelp />
        <PwaControls />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={toggleTheme}
          aria-label="Toggle theme"
        >
          <Sun className="size-4 dark:hidden" />
          <Moon className="hidden size-4 dark:block" />
        </Button>
      </div>
    </header>
  );
}
