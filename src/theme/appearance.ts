import { useEffect, useState } from "react";

export const THEME_OPTIONS = ["Light", "Dark", "Cream"] as const;
export const ART_THEMES = [
  { id: "mileshouse", name: "Mileshouse", background: "/themes/mileshouse.png", scheme: "dark" },
  { id: "pip-boy-terminal", name: "Pip-Boy Terminal", background: "/themes/pip-boy-terminal.png", scheme: "dark" },
  { id: "nainemom", name: "Nainemom", background: "/themes/nainemom.png", scheme: "light" },
  { id: "liminalspacess111", name: "Liminal Spaces 111", background: null, scheme: "light" },
] as const;

const APPEARANCES = [...THEME_OPTIONS, ...ART_THEMES.map(({ id }) => id)];
type Appearance = (typeof APPEARANCES)[number];
const STORAGE_KEY = "crossup.appearance";
const artwork = (value: string) => ART_THEMES.find(({ id }) => id === value);
const isDark = (appearance: Appearance) =>
  appearance === "Dark" || artwork(appearance)?.scheme === "dark";

function readAppearance(): Appearance {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "Gray") return "Dark";
    return APPEARANCES.find((option) => option === saved) ??
      (matchMedia("(prefers-color-scheme: dark)").matches ? "Dark" : "Light");
  } catch {
    return "Light";
  }
}

function applyAppearance(appearance: Appearance) {
  const theme = appearance.toLowerCase();
  const root = document.documentElement;
  const art = artwork(appearance);
  root.dataset.theme = theme;
  root.classList.toggle("dark", isDark(appearance));
  root.classList.toggle("art-theme", Boolean(art));
  if (art?.background) {
    root.style.setProperty("--theme-wallpaper", `url("${art.background}")`);
  } else {
    root.style.removeProperty("--theme-wallpaper");
  }
}

applyAppearance(readAppearance());

export function useAppearance() {
  const [appearance, setAppearance] = useState(readAppearance);

  useEffect(() => applyAppearance(appearance), [appearance]);

  function selectAppearance(value: string) {
    const option = APPEARANCES.find((option) => option === value);
    if (!option) return;
    setAppearance(option);
    try {
      localStorage.setItem(STORAGE_KEY, option);
    } catch {
      // Apply for this session if storage is unavailable.
    }
  }

  return [appearance, selectAppearance] as const;
}
