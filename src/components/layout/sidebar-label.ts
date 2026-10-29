import { cn } from "@/lib/utils";

export function sidebarLabelClass(collapsed: boolean) {
  return cn(
    "min-w-0 overflow-hidden whitespace-nowrap transition-[max-width,opacity] duration-200 ease-out motion-reduce:transition-none",
    collapsed ? "max-w-0 opacity-0" : "max-w-40 opacity-100",
  );
}
