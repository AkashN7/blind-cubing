import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { SidebarNav } from "@/components/layout/SidebarNav";
import { sidebarLabelClass } from "@/components/layout/sidebar-label";
import { Button } from "@/components/ui/button";
import { useSettingsStore } from "@/stores/settings-store";
import { cn } from "@/lib/utils";

export function Sidebar() {
  const sidebarCollapsed = useSettingsStore((state) => state.sidebarCollapsed);
  const setSidebarCollapsed = useSettingsStore((state) => state.setSidebarCollapsed);

  return (
    <aside
      className={cn(
        "hidden shrink-0 border-r bg-card transition-[width] duration-200 ease-out motion-reduce:transition-none md:sticky md:top-0 md:h-dvh md:flex md:flex-col md:overflow-hidden",
        sidebarCollapsed ? "w-16" : "w-56",
      )}
    >
      <div className="flex h-14 w-full shrink-0 items-center gap-2 border-b px-4">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
          BC
        </div>
        <div className={sidebarLabelClass(sidebarCollapsed)}>
          <p className="text-sm font-semibold leading-tight">BlindCubing</p>
          <p className="text-xs text-muted-foreground">3BLD trainer</p>
        </div>
      </div>
      <SidebarNav
        collapsed={sidebarCollapsed}
        onExpandSection={() => setSidebarCollapsed(false)}
      />
      <div className="shrink-0 border-t p-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={sidebarCollapsed ? "Expand sidebar" : undefined}
          className={cn(
            "transition-[width,padding] duration-200 ease-out motion-reduce:transition-none",
            sidebarCollapsed
              ? "w-10 justify-start gap-0 px-3"
              : "w-full justify-start",
          )}
        >
          <span className="relative flex size-4 shrink-0 items-center justify-center">
            <PanelLeftClose
              className={cn(
                "absolute size-4 transition-opacity duration-200 ease-out motion-reduce:transition-none",
                sidebarCollapsed ? "opacity-0" : "opacity-100",
              )}
            />
            <PanelLeftOpen
              className={cn(
                "absolute size-4 transition-opacity duration-200 ease-out motion-reduce:transition-none",
                sidebarCollapsed ? "opacity-100" : "opacity-0",
              )}
            />
          </span>
          <span className={cn(sidebarLabelClass(sidebarCollapsed), "text-left")}>
            Collapse
          </span>
        </Button>
      </div>
    </aside>
  );
}
