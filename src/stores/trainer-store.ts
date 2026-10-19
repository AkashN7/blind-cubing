import { create } from "zustand";

interface TrainerStoreState {
  activeSubsetId: string | null;
  activeAlgorithmSubsetId: string | null;
  setActiveSubsetId: (id: string | null) => void;
  setActiveAlgorithmSubsetId: (id: string | null) => void;
}

export const useTrainerStore = create<TrainerStoreState>((set) => ({
  activeSubsetId: null,
  activeAlgorithmSubsetId: null,
  setActiveSubsetId: (activeSubsetId) => set({ activeSubsetId }),
  setActiveAlgorithmSubsetId: (activeAlgorithmSubsetId) => set({ activeAlgorithmSubsetId }),
}));
