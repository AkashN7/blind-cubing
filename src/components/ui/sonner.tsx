import { Toaster as Sonner, type ToasterProps } from "sonner";
import { useSettingsStore } from "@/stores/settings-store";

function Toaster(props: ToasterProps) {
  const theme = useSettingsStore((state) => state.theme);
  const resolved =
    theme === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : theme;

  return (
    <Sonner
      theme={resolved}
      position="bottom-right"
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border",
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
