import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function PwaControls() {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isOffline, setIsOffline] = useState(() => !navigator.onLine);

  useEffect(() => {
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => setInstallPrompt(null);
    const updateOnlineStatus = () => setIsOffline(!navigator.onLine);

    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    window.addEventListener("online", updateOnlineStatus);
    window.addEventListener("offline", updateOnlineStatus);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
      window.removeEventListener("online", updateOnlineStatus);
      window.removeEventListener("offline", updateOnlineStatus);
    };
  }, []);

  const installApp = async () => {
    if (!installPrompt) return;

    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") {
        toast.success("BlindCubing installed.");
      }
      setInstallPrompt(null);
    } catch (error) {
      console.error("Failed to start PWA installation", error);
      toast.error("Could not start installation. Try your browser's install option.");
      setInstallPrompt(null);
    }
  };

  return (
    <div className="flex items-center gap-2">
      {isOffline && (
        <span role="status" className="hidden rounded-full border px-2 py-1 text-xs text-muted-foreground sm:inline">
          Offline
        </span>
      )}
      {installPrompt && (
        <Button type="button" variant="outline" size="sm" onClick={() => void installApp()}>
          Install app
        </Button>
      )}
    </div>
  );
}
