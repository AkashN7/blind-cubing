import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  defaultParityEdgeSwap,
  isParityEdgeSwap,
  useSettingsStore,
} from "./settings-store";

function stubColorScheme(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockReturnValue({
      matches,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  );
}

describe("parity edge swap settings", () => {
  beforeEach(() => {
    stubColorScheme(false);
    useSettingsStore.getState().resetSettings();
  });

  it("defaults to UR, or the next non-buffer piece", () => {
    expect(defaultParityEdgeSwap("C")).toBe("B");
    expect(defaultParityEdgeSwap("B")).toBe("A");
  });

  it("rejects swaps on the edge buffer piece", () => {
    expect(isParityEdgeSwap("B", "B")).toBe(false);
    expect(isParityEdgeSwap("C", "C")).toBe(false);
    expect(isParityEdgeSwap("B", "C")).toBe(true);
  });

  it("repairs parity when the edge buffer moves onto the selected swap", () => {
    expect(useSettingsStore.getState().parityEdgeSwap).toBe("B");

    useSettingsStore.getState().setEdgeBuffer("B");

    expect(useSettingsStore.getState().parityEdgeSwap).toBe("A");
  });

  it("ignores an invalid parity update and resets on method change", () => {
    useSettingsStore.getState().setEdgeBuffer("B");
    useSettingsStore.getState().setParityEdgeSwap("B");
    expect(useSettingsStore.getState().parityEdgeSwap).toBe("A");

    useSettingsStore.getState().setParityEdgeSwap("U");
    useSettingsStore.getState().setPrimaryMethod("m2");
    expect(useSettingsStore.getState().edgeBuffer).toBe("U");
    expect(useSettingsStore.getState().parityEdgeSwap).toBe("B");
  });
});

describe("theme preference", () => {
  beforeEach(() => {
    stubColorScheme(false);
    useSettingsStore.getState().resetSettings();
  });

  it("toggles to light on the first click when the system is dark", () => {
    stubColorScheme(true);
    useSettingsStore.getState().resetSettings();
    expect(useSettingsStore.getState().theme).toBe("system");
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    useSettingsStore.getState().toggleTheme();

    expect(useSettingsStore.getState().theme).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    useSettingsStore.getState().toggleTheme();

    expect(useSettingsStore.getState().theme).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("toggles to dark on the first click when the system is light", () => {
    expect(useSettingsStore.getState().theme).toBe("system");
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    useSettingsStore.getState().toggleTheme();

    expect(useSettingsStore.getState().theme).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });
});
