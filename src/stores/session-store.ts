import { create } from "zustand";
import { persist } from "zustand/middleware";

interface SessionStoreState {
  activeSessionId: string | null;
  activeAlgorithmSessionId: string | null;
  setActiveSessionId: (id: string | null) => void;
  setActiveAlgorithmSessionId: (id: string | null) => void;
}

export const useSessionStore = create<SessionStoreState>()(
  persist(
    (set) => ({
      activeSessionId: null,
      activeAlgorithmSessionId: null,
      setActiveSessionId: (activeSessionId) => set({ activeSessionId }),
      setActiveAlgorithmSessionId: (activeAlgorithmSessionId) =>
        set({ activeAlgorithmSessionId }),
    }),
    { name: "blind-cubing-session" },
  ),
);
