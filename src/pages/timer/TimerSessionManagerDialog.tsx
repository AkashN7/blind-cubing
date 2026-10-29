import { Check, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { Session } from "@/db/database";
import { cn } from "@/lib/utils";

interface TimerSessionManagerDialogProps {
  open: boolean;
  sessions: readonly Session[];
  activeSessionId: string | null;
  onOpenChange: (open: boolean) => void;
  onCreate: (name?: string) => Promise<void>;
  onRename: (sessionId: string, name: string) => Promise<void>;
  onDelete: (sessionId: string) => Promise<void>;
  onSelect: (sessionId: string) => void;
}

function SessionRow({
  session,
  isActive,
  onRename,
  onDelete,
  onSelect,
}: {
  session: Session;
  isActive: boolean;
  onRename: (sessionId: string, name: string) => Promise<void>;
  onDelete: (sessionId: string) => Promise<void>;
  onSelect: (sessionId: string) => void;
}) {
  const [name, setName] = useState(session.name);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(session.name);
  }, [session.name]);

  const trimmed = name.trim();
  const changed = trimmed.length > 0 && trimmed !== session.name;

  const handleRename = async () => {
    if (!changed) return;
    setSaving(true);
    try {
      await onRename(session.id, trimmed);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (
      !window.confirm(
        `Delete session "${session.name}"? This cannot be undone.`,
      )
    ) {
      return;
    }

    setSaving(true);
    try {
      await onDelete(session.id);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={(event) => {
        if (
          !isActive &&
          event.target instanceof Element &&
          !event.target.closest("input, button")
        ) {
          onSelect(session.id);
        }
      }}
      className={cn(
        "flex items-center gap-2 rounded-md border px-2 py-1.5 transition-colors",
        isActive
          ? "border-primary/40 bg-primary/5"
          : "cursor-pointer hover:bg-muted/40",
      )}
    >
      <input
        type="radio"
        name="timer-active-session"
        checked={isActive}
        onChange={() => onSelect(session.id)}
        aria-label={`Use ${session.name}`}
        className="size-4 shrink-0 accent-primary"
      />
      <Input
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void handleRename();
          }
        }}
        aria-label={`Name for ${session.name}`}
        className="h-8 min-w-0 flex-1"
      />
      {isActive && (
        <span className="shrink-0 rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
          Active
        </span>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        title="Save name"
        aria-label={`Save name for ${session.name}`}
        disabled={!changed || saving}
        className={cn(!changed && "invisible")}
        onClick={() => void handleRename()}
      >
        <Check className="size-4" />
      </Button>
      <Button
        type="button"
        variant="destructive"
        size="icon"
        aria-label={`Delete ${session.name}`}
        disabled={saving}
        onClick={() => void handleDelete()}
      >
        <Trash2 className="size-4" />
      </Button>
    </div>
  );
}

export function TimerSessionManagerDialog({
  open,
  sessions,
  activeSessionId,
  onOpenChange,
  onCreate,
  onRename,
  onDelete,
  onSelect,
}: TimerSessionManagerDialogProps) {
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!open) {
      setNewName("");
      setCreating(false);
    }
  }, [open]);

  const handleCreate = async () => {
    setCreating(true);
    try {
      await onCreate(newName.trim() || undefined);
      setNewName("");
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Sessions</DialogTitle>
          <DialogDescription>
            Each timer session keeps its own solves and statistics.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[45dvh] space-y-2 overflow-y-auto pr-1">
          {sessions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No sessions yet. Create one below.
            </p>
          ) : (
            sessions.map((session) => (
              <SessionRow
                key={session.id}
                session={session}
                isActive={session.id === activeSessionId}
                onRename={onRename}
                onDelete={onDelete}
                onSelect={onSelect}
              />
            ))
          )}
        </div>

        <form
          className="flex gap-2 border-t pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleCreate();
          }}
        >
          <Input
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="New session name (optional)"
            aria-label="New session name"
          />
          <Button type="submit" disabled={creating}>
            <Plus className="size-4" />
            New session
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
