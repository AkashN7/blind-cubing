import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  DEFAULT_BUFFERS,
  SPEFFZ_LETTERS,
  type BldMethod,
  type SpeffzLetter,
} from "@/lib/cube/speffz";

export type ThemePreference = "light" | "dark" | "system";
export type ScrambleLengthMode = "auto" | "fixed";
export type FlashcardOrder = "random" | "sequential" | "srs";
export type ColorScheme = "wca";

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === "light" || value === "dark" || value === "system";
}

export function isScrambleLengthMode(
  value: unknown,
): value is ScrambleLengthMode {
  return value === "auto" || value === "fixed";
}

export function isFlashcardOrder(value: unknown): value is FlashcardOrder {
  return value === "random" || value === "sequential" || value === "srs";
}

export function isColorScheme(value: unknown): value is ColorScheme {
  return value === "wca";
}

export function isBldMethod(value: unknown): value is BldMethod {
  return value === "op" || value === "m2" || value === "3style";
}

export function isSpeffzLetter(value: unknown): value is SpeffzLetter {
  return typeof value === "string" && (SPEFFZ_LETTERS as readonly string[]).includes(value);
}

export interface SettingsState {
  theme: ThemePreference;
  primaryMethod: BldMethod;
  cornerBuffer: SpeffzLetter;
  edgeBuffer: SpeffzLetter;
  timerHoldDurationMs: number;
  timerMultiPhase: boolean;
  scrambleLengthMode: ScrambleLengthMode;
  scrambleFixedMoves: number;
  flashcardOrder: FlashcardOrder;
  soundEffects: boolean;
  colorScheme: ColorScheme;
  setTheme: (theme: ThemePreference) => void;
  setPrimaryMethod: (method: BldMethod) => void;
  setCornerBuffer: (letter: SpeffzLetter) => void;
  setEdgeBuffer: (letter: SpeffzLetter) => void;
  setTimerHoldDurationMs: (ms: number) => void;
  setTimerMultiPhase: (enabled: boolean) => void;
  setScrambleLengthMode: (mode: ScrambleLengthMode) => void;
  setScrambleFixedMoves: (moves: number) => void;
  setFlashcardOrder: (order: FlashcardOrder) => void;
  setSoundEffects: (enabled: boolean) => void;
  setColorScheme: (scheme: ColorScheme) => void;
  resetSettings: () => void;
}

const defaultSettings = {
  theme: "system" as ThemePreference,
  primaryMethod: "op" as BldMethod,
  cornerBuffer: DEFAULT_BUFFERS.op.corner,
  edgeBuffer: DEFAULT_BUFFERS.op.edge,
  timerHoldDurationMs: 300,
  timerMultiPhase: true,
  scrambleLengthMode: "auto" as ScrambleLengthMode,
  scrambleFixedMoves: 20,
  flashcardOrder: "random" as FlashcardOrder,
  soundEffects: true,
  colorScheme: "wca" as ColorScheme,
};

function applyTheme(theme: ThemePreference) {
  if (typeof document === "undefined") return;
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = theme === "dark" || (theme === "system" && prefersDark);
  document.documentElement.classList.toggle("dark", isDark);
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...defaultSettings,
      setTheme: (theme) => {
        applyTheme(theme);
        set({ theme });
      },
      setPrimaryMethod: (primaryMethod) =>
        set({
          primaryMethod,
          cornerBuffer: DEFAULT_BUFFERS[primaryMethod].corner,
          edgeBuffer: DEFAULT_BUFFERS[primaryMethod].edge,
        }),
      setCornerBuffer: (cornerBuffer) => set({ cornerBuffer }),
      setEdgeBuffer: (edgeBuffer) => set({ edgeBuffer }),
      setTimerHoldDurationMs: (timerHoldDurationMs) =>
        set({ timerHoldDurationMs }),
      setTimerMultiPhase: (timerMultiPhase) => set({ timerMultiPhase }),
      setScrambleLengthMode: (scrambleLengthMode) => set({ scrambleLengthMode }),
      setScrambleFixedMoves: (scrambleFixedMoves) => set({ scrambleFixedMoves }),
      setFlashcardOrder: (flashcardOrder) => set({ flashcardOrder }),
      setSoundEffects: (soundEffects) => set({ soundEffects }),
      setColorScheme: (colorScheme) => set({ colorScheme }),
      resetSettings: () => {
        applyTheme(defaultSettings.theme);
        set(defaultSettings);
      },
    }),
    {
      name: "blind-cubing-settings",
      onRehydrateStorage: () => (state) => {
        applyTheme(state?.theme ?? "system");
      },
    },
  ),
);

export function initThemeListener() {
  applyTheme(useSettingsStore.getState().theme);
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => {
    if (useSettingsStore.getState().theme === "system") {
      applyTheme("system");
    }
  };
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}
