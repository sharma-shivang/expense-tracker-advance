import { useEffect, useRef, useState } from "react";

/**
 * Keeps an overlay mounted for its exit animation after `open` flips to false.
 * Returns `{ mounted, closing }` so CSS can play entrance / exit states.
 */
export function usePresence(open: boolean, duration = 220) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    window.clearTimeout(timer.current);
    if (open) {
      setMounted(true);
      setClosing(false);
      return;
    }
    if (!mounted) return;
    setClosing(true);
    timer.current = window.setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, duration);
    return () => window.clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, duration]);

  return { mounted: mounted || open, closing: closing && !open };
}
