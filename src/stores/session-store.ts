import { create } from "zustand";
import { persist } from "zustand/middleware";

interface SessionStoreState {
  activeSessionId: string | null;
  setActiveSessionId: (id: string | null) => void;
}

export const useSessionStore = create<SessionStoreState>()(
  persist(
    (set) => ({
      activeSessionId: null,
      setActiveSessionId: (activeSessionId) => set({ activeSessionId }),
    }),
    { name: "blind-cubing-session" },
  ),
);
