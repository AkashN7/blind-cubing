import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import { App } from "@/App";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ensureSeedData } from "@/db/seed-data";
import { initThemeListener } from "@/stores/settings-store";
import "@/index.css";

registerSW({ immediate: true });
initThemeListener();

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Root element #root was not found");
}

void ensureSeedData()
  .catch((error: unknown) => {
    console.error("Failed to seed local database", error);
  })
  .finally(() => {
    createRoot(rootElement).render(
      <StrictMode>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </StrictMode>,
    );
  });
