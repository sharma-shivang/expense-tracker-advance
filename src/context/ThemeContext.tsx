import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

type FontScale = "sm" | "md" | "lg";

interface ThemeContextValue {
  fontScale: FontScale;
  setFontScale: (s: FontScale) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  // The app is dark-only; keep the attribute for selectors that depend on it
  // and clear any stale light-theme preference from older versions.
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", "dark");
    try {
      localStorage.removeItem("theme");
    } catch {
      // storage can be unavailable; the page is already dark by default
    }
  }, []);

  const [fontScale, setFontScale] = useState<FontScale>(() => {
    const saved = localStorage.getItem("fontScale");
    if (saved === "sm" || saved === "md" || saved === "lg") return saved;
    return "md";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-font-scale", fontScale);
    localStorage.setItem("fontScale", fontScale);
  }, [fontScale]);

  return (
    <ThemeContext.Provider value={{ fontScale, setFontScale }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
