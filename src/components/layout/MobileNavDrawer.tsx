import { Menu } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { SidebarNav } from "@/components/layout/SidebarNav";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function MobileNavDrawer() {
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const media = window.matchMedia?.("(min-width: 768px)");
    if (!media) {
      return;
    }

    const closeOnDesktop = () => {
      if (media.matches) {
        setOpen(false);
      }
    };

    closeOnDesktop();
    media.addEventListener("change", closeOnDesktop);
    return () => media.removeEventListener("change", closeOnDesktop);
  }, []);

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => setOpen(true)}
        aria-label="Open navigation"
        aria-haspopup="dialog"
        aria-expanded={open}
        className="-ml-2 md:hidden"
      >
        <Menu className="size-4" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="left-0 top-0 flex h-dvh w-72 max-w-[85vw] translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-y-0 border-l-0 p-0 shadow-xl motion-safe:data-[state=open]:animate-[mobile-nav-enter_220ms_ease-out_both] motion-safe:data-[state=closed]:animate-[mobile-nav-exit_180ms_ease-in_forwards] sm:rounded-none md:hidden">
          <DialogHeader className="flex h-14 shrink-0 flex-row items-center gap-2 border-b px-4 pr-12 text-left">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
              BC
            </div>
            <div className="min-w-0">
              <DialogTitle className="truncate text-sm font-semibold leading-tight">
                Navigation
              </DialogTitle>
              <p className="text-xs text-muted-foreground">BlindCubing</p>
            </div>
            <DialogDescription className="sr-only">
              Choose a page to open.
            </DialogDescription>
          </DialogHeader>
          <SidebarNav collapsed={false} onNavigate={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
