import { Moon, Sun } from "lucide-react";
import { useTheme } from "../context/ThemeContext";

/**
 * Theme toggle with a crossfading, rotating icon stack so switching themes
 * feels like a single continuous control rather than an icon swap.
 */
export default function ThemeToggle({ className = "" }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      type="button"
      className={`theme-toggle ${className}`.trim()}
      onClick={toggleTheme}
      title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      data-mode={theme}
    >
      <span className="theme-icon-stack" aria-hidden="true">
        <Sun className="lucide-icon theme-icon theme-icon-sun" />
        <Moon className="lucide-icon theme-icon theme-icon-moon" />
      </span>
    </button>
  );
}
