"use client";

import { useEffect, useState } from "react";

type Theme = "light" | "dark" | "system";
const OPTIONS: { value: Theme; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

// Light / Dark / System. The choice lives in this browser's localStorage; the layout's inline script
// applies it before paint, and System removes data-theme so the CSS follows the OS.
export function ThemePicker() {
  const [theme, setTheme] = useState<Theme>("system");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("theme");
      if (saved === "light" || saved === "dark") setTheme(saved);
    } catch {}
  }, []);

  function choose(next: Theme) {
    setTheme(next);
    const root = document.documentElement;
    if (next === "system") delete root.dataset.theme;
    else root.dataset.theme = next;
    try {
      if (next === "system") localStorage.removeItem("theme");
      else localStorage.setItem("theme", next);
    } catch {}
  }

  return (
    <fieldset className="theme-picker" aria-label="Color theme">
      {OPTIONS.map((o) => (
        <label key={o.value}>
          <input type="radio" name="theme" value={o.value} checked={theme === o.value} onChange={() => choose(o.value)} />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}
