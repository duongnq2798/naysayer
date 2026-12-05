"use client";

import { useEffect, useState } from "react";

/** Light is the default (a court record is paper). The choice is remembered on this device only. */
export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.dataset.theme === "dark"), []);
  function toggle() {
    const next = !dark;
    setDark(next);
    if (next) document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    try {
      localStorage.setItem("naysayer-theme", next ? "dark" : "light");
    } catch {
      /* private mode: the choice simply is not remembered */
    }
  }
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={dark}
      aria-label={dark ? "Switch to the light theme" : "Switch to the dark theme"}
      title={dark ? "Light theme" : "Dark theme"}
      className="ml-1 shrink-0 rounded-full border border-line-strong px-2.5 py-1 text-[12px] text-muted hover:text-ink"
    >
      {dark ? "Light" : "Dark"}
    </button>
  );
}
