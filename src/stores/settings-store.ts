import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { MemoTrainingMode } from "@/db/database";
import {
  isCubieTrainingMode,
  type CubieTrainingMode,
} from "@/lib/cube/cubie-trainer";
import {
  DEFAULT_BUFFERS,
  SPEFFZ_LETTERS,
  letterToPiece,
  type BldMethod,
  type SpeffzLetter,
} from "@/lib/cube/speffz";
import { isMemoTrainingMode } from "@/lib/memo/memo-progress";

export type ThemePreference = "light" | "dark" | "system";
export type FlashcardOrder = "random" | "sequential" | "srs";
export type ColorScheme = "wca";

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === "light" || value === "dark" || value === "system";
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

const PARITY_EDGE_SWAP_CANDIDATES: readonly SpeffzLetter[] = [
  "B",
  "A",
  "D",
  "C",
  "J",
  "L",
  "R",
  "T",
  "U",
  "V",
  "W",
  "X",
];

export function isParityEdgeSwap(
  value: unknown,
  edgeBuffer: SpeffzLetter,
): value is SpeffzLetter {
  return (
    isSpeffzLetter(value) &&
    letterToPiece("edge", value) !== letterToPiece("edge", edgeBuffer)
  );
}

export function defaultParityEdgeSwap(edgeBuffer: SpeffzLetter): SpeffzLetter {
  return (
    PARITY_EDGE_SWAP_CANDIDATES.find(
      (letter) =>
        letterToPiece("edge", letter) !== letterToPiece("edge", edgeBuffer),
    ) ?? "B"
  );
}

export interface SettingsState {
  theme: ThemePreference;
  primaryMethod: BldMethod;
  cornerBuffer: SpeffzLetter;
  edgeBuffer: SpeffzLetter;
  parityEdgeSwap: SpeffzLetter;
  timerHoldDurationMs: number;
  timerMultiPhase: boolean;
  flashcardOrder: FlashcardOrder;
  memoTrainingMode: MemoTrainingMode;
  cubieTrainingMode: CubieTrainingMode;
  colorScheme: ColorScheme;
  sidebarCollapsed: boolean;
  setTheme: (theme: ThemePreference) => void;
  toggleTheme: () => void;
  setPrimaryMethod: (method: BldMethod) => void;
  setCornerBuffer: (letter: SpeffzLetter) => void;
  setEdgeBuffer: (letter: SpeffzLetter) => void;
  setParityEdgeSwap: (letter: SpeffzLetter) => void;
  setTimerHoldDurationMs: (ms: number) => void;
  setTimerMultiPhase: (enabled: boolean) => void;
  setFlashcardOrder: (order: FlashcardOrder) => void;
  setMemoTrainingMode: (mode: MemoTrainingMode) => void;
  setCubieTrainingMode: (mode: CubieTrainingMode) => void;
  setColorScheme: (scheme: ColorScheme) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  resetSettings: () => void;
}

const defaultSettings = {
  theme: "system" as ThemePreference,
  primaryMethod: "3style" as BldMethod,
  cornerBuffer: DEFAULT_BUFFERS["3style"].corner,
  edgeBuffer: DEFAULT_BUFFERS["3style"].edge,
  parityEdgeSwap: "B" as SpeffzLetter,
  timerHoldDurationMs: 300,
  timerMultiPhase: true,
  flashcardOrder: "random" as FlashcardOrder,
  memoTrainingMode: "pair-to-word" as MemoTrainingMode,
  cubieTrainingMode: "both" as CubieTrainingMode,
  colorScheme: "wca" as ColorScheme,
  sidebarCollapsed: false,
};

function resolvesToDark(theme: ThemePreference) {
  if (typeof window === "undefined") return false;
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  return theme === "dark" || (theme === "system" && prefersDark);
}

function applyTheme(theme: ThemePreference) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", resolvesToDark(theme));
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...defaultSettings,
      setTheme: (theme) => {
        applyTheme(theme);
        set({ theme });
      },
      toggleTheme: () =>
        set((state) => {
          const theme = resolvesToDark(state.theme) ? "light" : "dark";
          applyTheme(theme);
          return { theme };
        }),
      setPrimaryMethod: (primaryMethod) =>
        set((state) => {
          const edgeBuffer = DEFAULT_BUFFERS[primaryMethod].edge;
          return {
            primaryMethod,
            cornerBuffer: DEFAULT_BUFFERS[primaryMethod].corner,
            edgeBuffer,
            parityEdgeSwap: isParityEdgeSwap(state.parityEdgeSwap, edgeBuffer)
              ? state.parityEdgeSwap
              : defaultParityEdgeSwap(edgeBuffer),
          };
        }),
      setCornerBuffer: (cornerBuffer) => set({ cornerBuffer }),
      setEdgeBuffer: (edgeBuffer) =>
        set((state) => ({
          edgeBuffer,
          parityEdgeSwap: isParityEdgeSwap(state.parityEdgeSwap, edgeBuffer)
            ? state.parityEdgeSwap
            : defaultParityEdgeSwap(edgeBuffer),
        })),
      setParityEdgeSwap: (parityEdgeSwap) =>
        set((state) =>
          isParityEdgeSwap(parityEdgeSwap, state.edgeBuffer)
            ? { parityEdgeSwap }
            : {},
        ),
      setTimerHoldDurationMs: (timerHoldDurationMs) =>
        set({ timerHoldDurationMs }),
      setTimerMultiPhase: (timerMultiPhase) => set({ timerMultiPhase }),
      setFlashcardOrder: (flashcardOrder) => set({ flashcardOrder }),
      setMemoTrainingMode: (memoTrainingMode) => set({ memoTrainingMode }),
      setCubieTrainingMode: (cubieTrainingMode) =>
        set({ cubieTrainingMode }),
      setColorScheme: (colorScheme) => set({ colorScheme }),
      setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
      resetSettings: () => {
        applyTheme(defaultSettings.theme);
        set(defaultSettings);
      },
    }),
    {
      name: "blind-cubing-settings",
      merge: (persistedState, currentState) => {
        const merged = {
          ...currentState,
          ...((persistedState ?? {}) as Partial<SettingsState>),
        };
        const edgeBuffer = isSpeffzLetter(merged.edgeBuffer)
          ? merged.edgeBuffer
          : defaultSettings.edgeBuffer;

        return {
          ...merged,
          memoTrainingMode: isMemoTrainingMode(merged.memoTrainingMode)
            ? merged.memoTrainingMode
            : defaultSettings.memoTrainingMode,
          cubieTrainingMode: isCubieTrainingMode(merged.cubieTrainingMode)
            ? merged.cubieTrainingMode
            : defaultSettings.cubieTrainingMode,
          edgeBuffer,
          parityEdgeSwap: isParityEdgeSwap(merged.parityEdgeSwap, edgeBuffer)
            ? merged.parityEdgeSwap
            : defaultParityEdgeSwap(edgeBuffer),
        };
      },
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
