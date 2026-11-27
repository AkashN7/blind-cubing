import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { Layout } from "@/components/layout/Layout";
import { Toaster } from "@/components/ui/sonner";
import { AlgorithmManager } from "@/pages/algorithms/AlgorithmManager";
import { AlgorithmTrainer } from "@/pages/algorithms/AlgorithmTrainer";
import { AlgorithmValidator } from "@/pages/algorithms/AlgorithmValidator";
import { CubieTrainer } from "@/pages/cubie/CubieTrainer";
import { HomePage } from "@/pages/Home";
import { LearnIndex } from "@/pages/learn/LearnIndex";
import { MemoManager } from "@/pages/memo/MemoManager";
import { MemoTrainer } from "@/pages/memo/MemoTrainer";
import { ScrambleTrainer } from "@/pages/scramble/ScrambleTrainer";
import { SettingsPage } from "@/pages/settings/SettingsPage";
import { TimerPage } from "@/pages/timer/TimerPage";

const StatsPage = lazy(() => import("@/pages/stats/StatsPage"));

function StatsPageFallback() {
  return (
    <div className="flex min-h-80 items-center justify-center text-sm text-muted-foreground">
      Loading statistics...
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="learn" element={<LearnIndex />} />
          <Route path="memo" element={<MemoManager />} />
          <Route path="memo/train" element={<MemoTrainer />} />
          <Route path="algorithms" element={<AlgorithmManager />} />
          <Route path="algorithms/train" element={<AlgorithmTrainer />} />
          <Route path="algorithms/validator" element={<AlgorithmValidator />} />
          <Route path="cubie-trainer" element={<CubieTrainer />} />
          <Route path="scramble-trainer" element={<ScrambleTrainer />} />
          <Route path="timer" element={<TimerPage />} />
          <Route
            path="stats"
            element={
              <Suspense fallback={<StatsPageFallback />}>
                <StatsPage />
              </Suspense>
            }
          />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      <Toaster />
    </BrowserRouter>
  );
}
