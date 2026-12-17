import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { BufferSelect } from "@/components/BufferSelect";
import { EdgePieceSelect } from "@/components/EdgePieceSelect";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { resetAllUserData } from "@/db/seed-data";
import { exportLocalBackup, importLocalBackup } from "@/lib/db/backup";
import { cn } from "@/lib/utils";
import { METHOD_LABELS } from "@/lib/algorithms/method-labels";
import type { BldMethod } from "@/lib/cube/speffz";
import {
  useSettingsStore,
  type FlashcardOrder,
  type ThemePreference,
} from "@/stores/settings-store";

export function SettingsPage() {
  const settings = useSettingsStore();
  const [busy, setBusy] = useState(false);

  const exportData = async () => {
    setBusy(true);
    try {
      const rawJson = await exportLocalBackup();
      const blob = new Blob([rawJson], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "blindcubing-data.json";
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Exported local data");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Export failed");
    } finally {
      setBusy(false);
    }
  };

  const importData = async (file: File) => {
    setBusy(true);
    try {
      await importLocalBackup(await file.text());
      toast.success("Imported local data");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Import failed");
    } finally {
      setBusy(false);
    }
  };

  const resetData = async () => {
    const confirmed = window.confirm(
      "Reset all local data and restore default letter pairs and algorithms?",
    );
    if (!confirmed) return;
    setBusy(true);
    try {
      settings.resetSettings();
      await resetAllUserData();
      toast.success("Reset complete");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Reset failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-4 sm:gap-6">
      <div className="flex shrink-0 flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
          <p className="text-sm text-muted-foreground">
            Preferences are stored on this device. Changing method updates default
            buffers.
          </p>
        </div>
      </div>

      <Card className="flex flex-1 flex-col">
        <CardContent className="flex flex-1 flex-col gap-4 sm:gap-6 p-4 sm:p-6">
          <div className="space-y-4 sm:space-y-6">
            <div>
              <h3 className="text-lg font-semibold text-foreground mb-4">
                Appearance
              </h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Theme">
                  <Select
                    value={settings.theme}
                    onValueChange={(value) =>
                      settings.setTheme(value as ThemePreference)
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="system">System</SelectItem>
                      <SelectItem value="light">Light</SelectItem>
                      <SelectItem value="dark">Dark</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Cube orientation">
                  <Select value={settings.colorScheme} disabled>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="wca">WCA standard</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            </div>

            <div className="pt-6 border-t">
              <h3 className="text-lg font-semibold text-foreground mb-4">
                Solving
              </h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Primary method">
                  <Select
                    value={settings.primaryMethod}
                    onValueChange={(value) =>
                      settings.setPrimaryMethod(value as BldMethod)
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(METHOD_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Corner buffer">
                  <BufferSelect
                    pieceType="corner"
                    value={settings.cornerBuffer}
                    onChange={settings.setCornerBuffer}
                  />
                </Field>
                <Field label="Edge buffer">
                  <BufferSelect
                    pieceType="edge"
                    value={settings.edgeBuffer}
                    onChange={settings.setEdgeBuffer}
                  />
                </Field>
                {settings.primaryMethod === "3style" && (
                  <Field label="Parity edge swap">
                    <EdgePieceSelect
                      value={settings.parityEdgeSwap}
                      onChange={settings.setParityEdgeSwap}
                      excludeLetters={[settings.edgeBuffer]}
                      ariaLabel="Parity edge swap"
                    />
                  </Field>
                )}
              </div>
            </div>

            <div className="pt-6 border-t">
              <h3 className="text-lg font-semibold text-foreground mb-4">
                Timer & training
              </h3>
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="hold">Hold-to-start duration</Label>
                    <div className="flex items-center gap-2">
                      <span className="text-sm tabular-nums text-muted-foreground w-16">
                        {settings.timerHoldDurationMs}ms
                      </span>
                      <Input
                        id="hold-input"
                        type="number"
                        min={0}
                        max={1000}
                        step={1}
                        value={settings.timerHoldDurationMs}
                        onChange={(event) => {
                          const value = Math.max(0, Math.min(1000, parseInt(event.target.value) || 0));
                          settings.setTimerHoldDurationMs(value);
                        }}
                        className="w-20"
                      />
                    </div>
                  </div>
                  <Slider
                    id="hold"
                    min={0}
                    max={1000}
                    step={50}
                    value={[settings.timerHoldDurationMs]}
                    onValueChange={([value]) =>
                      settings.setTimerHoldDurationMs(value ?? 300)
                    }
                  />
                </div>
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <Label htmlFor="split">Memo / exec split</Label>
                    <p className="text-sm text-muted-foreground">
                      Space marks the memo-to-execution split
                    </p>
                  </div>
                  <Switch
                    id="split"
                    checked={settings.timerMultiPhase}
                    onCheckedChange={settings.setTimerMultiPhase}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Flashcard order">
                    <Select
                      value={settings.flashcardOrder}
                      onValueChange={(value) =>
                        settings.setFlashcardOrder(value as FlashcardOrder)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="random">Random</SelectItem>
                        <SelectItem value="sequential">Sequential</SelectItem>
                        <SelectItem value="srs">SRS-scheduled</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
              </div>
            </div>

            <div className="pt-6 border-t">
              <h3 className="text-lg font-semibold text-foreground mb-4">
                Data
              </h3>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" disabled={busy} onClick={exportData}>
                  Export JSON
                </Button>
                <label className={cn(buttonVariants({ variant: "outline" }), "cursor-pointer", busy && "pointer-events-none opacity-50")}>
                  Import JSON
                  <input
                    type="file"
                    accept="application/json,.json"
                    className="sr-only"
                    disabled={busy}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void importData(file);
                      event.currentTarget.value = "";
                    }}
                  />
                </label>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy}
                  onClick={() => void resetData()}
                >
                  Reset all data
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}