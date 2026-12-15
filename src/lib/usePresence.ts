import { useEffect, useRef, useState } from "react";

/**
 * Keeps an overlay mounted for its exit animation after `open` flips to false.
 * Returns `{ mounted, closing }` so CSS can play entrance / exit states.
 * `closing` flips on the same render as `open`, so the exit animation starts
 * immediately instead of waiting for an effect tick.
 */
export function usePresence(open: boolean, duration = 220) {
  const [mounted, setMounted] = useState(open);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    window.clearTimeout(timer.current);
    if (open) {
      setMounted(true);
      return;
    }
    if (!mounted) return;
    timer.current = window.setTimeout(() => setMounted(false), duration);
    return () => window.clearTimeout(timer.current);
  }, [open, mounted, duration]);

  return { mounted: mounted || open, closing: !open && mounted };
}
