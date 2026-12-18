import { useEffect, useState } from "react";

export const THEME_OPTIONS = ["System", "Light", "Dark", "Gray", "Cream"] as const;
type Appearance = (typeof THEME_OPTIONS)[number];
const STORAGE_KEY = "crossup.appearance";

function readAppearance(): Appearance {
  try {
    return THEME_OPTIONS.find((option) => localStorage.getItem(STORAGE_KEY) === option) ?? "System";
  } catch {
    return "System";
  }
}

function applyAppearance(appearance: Appearance, systemDark: boolean) {
  const theme = appearance === "System" ? (systemDark ? "dark" : "light") : appearance.toLowerCase();
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle("dark", theme === "dark" || theme === "gray");
}

applyAppearance(readAppearance(), matchMedia("(prefers-color-scheme: dark)").matches);

export function useAppearance() {
  const [appearance, setAppearance] = useState(readAppearance);
  const [systemDark, setSystemDark] = useState(() => matchMedia("(prefers-color-scheme: dark)").matches);

  useEffect(() => {
    const system = matchMedia("(prefers-color-scheme: dark)");
    const sync = () => {
      setSystemDark(system.matches);
      applyAppearance(appearance, system.matches);
    };
    sync();
    system.addEventListener("change", sync);
    return () => system.removeEventListener("change", sync);
  }, [appearance]);

  function selectAppearance(value: string) {
    const option = THEME_OPTIONS.find((option) => option === value);
    if (!option) return;
    setAppearance(option);
    try {
      localStorage.setItem(STORAGE_KEY, option);
    } catch {
      // Apply for this session if storage is unavailable.
    }
  }

  const dark = appearance === "Dark" || appearance === "Gray" || (appearance === "System" && systemDark);
  return [appearance, selectAppearance, dark] as const;
}
