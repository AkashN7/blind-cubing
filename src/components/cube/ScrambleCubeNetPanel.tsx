import { Maximize2 } from "lucide-react";
import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { ScrambleCubeNet } from "./ScrambleCubeNet";

interface ScrambleCubeNetPanelProps {
  scramble: string;
  className?: string;
  disabled?: boolean;
  onClose?: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}

export function ScrambleCubeNetPanel({
  scramble,
  className,
  disabled = false,
  onClose,
  onCloseAutoFocus,
}: ScrambleCubeNetPanelProps) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) onClose?.();
      }}
    >
      <div
        className={cn(
          "group relative flex cursor-zoom-in items-center justify-center overflow-hidden rounded-xl border border-border/70 bg-[radial-gradient(circle_at_50%_38%,rgba(148,163,184,0.16),transparent_72%)] p-2 shadow-sm transition-colors hover:border-primary/40 hover:bg-muted/20",
          className,
        )}
      >
        <ScrambleCubeNet scramble={scramble} className="w-full" />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-2 top-2 flex size-5 items-center justify-center rounded-md border bg-background/85 text-muted-foreground opacity-70 shadow-sm transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
        >
          <Maximize2 className="size-3" />
        </span>
        <DialogTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label="Expand scramble cube net"
            title="Expand cube net"
            className="absolute inset-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default"
          />
        </DialogTrigger>
      </div>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogHeader>
          <DialogTitle>Scramble diagram</DialogTitle>
        </DialogHeader>
        <div className="rounded-xl border border-border/70 bg-[radial-gradient(circle_at_50%_38%,rgba(148,163,184,0.16),transparent_72%)] p-3 sm:p-5">
          <ScrambleCubeNet scramble={scramble} className="mx-auto w-full" />
        </div>
      </DialogContent>
    </Dialog>
  );
}
