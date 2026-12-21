import type { BldMethod } from "@/db/database";
import { DEFAULT_BUFFERS, type SpeffzLetter } from "@/lib/cube/speffz";
import { useSettingsStore } from "@/stores/settings-store";

export interface StatsCoverageSettings {
  primaryMethod: BldMethod;
  cornerBuffer: SpeffzLetter;
  edgeBuffer: SpeffzLetter;
}

export function useCoverageSettings(): StatsCoverageSettings {
  const storedPrimaryMethod = useSettingsStore((state) => state.primaryMethod);
  const storedCornerBuffer = useSettingsStore((state) => state.cornerBuffer);
  const storedEdgeBuffer = useSettingsStore((state) => state.edgeBuffer);
  const primaryMethod =
    (storedPrimaryMethod as BldMethod | undefined) ?? "3style";
  const defaults = DEFAULT_BUFFERS[primaryMethod];

  return {
    primaryMethod,
    cornerBuffer:
      (storedCornerBuffer as SpeffzLetter | undefined) ?? defaults.corner,
    edgeBuffer:
      (storedEdgeBuffer as SpeffzLetter | undefined) ?? defaults.edge,
  };
}
