"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { Tip } from "./web3";

const subscribe = (cb: () => void) => {
  window.addEventListener("themechange", cb);
  return () => window.removeEventListener("themechange", cb);
};
const isDark = () => document.documentElement.classList.contains("dark");

export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, isDark, () => true);

  function toggle() {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {
      // storage unavailable; theme just won't persist
    }
    window.dispatchEvent(new Event("themechange"));
  }

  return (
    <Tip label={dark ? "Switch to light mode" : "Switch to dark mode"}>
      <button
        type="button"
        onClick={toggle}
        aria-label="Toggle theme"
        className="flex size-9 items-center justify-center rounded-full border border-line bg-surface-2 text-muted transition hover:bg-surface-3 hover:text-foreground"
      >
        {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
      </button>
    </Tip>
  );
}
