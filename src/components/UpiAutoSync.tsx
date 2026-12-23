import { useEffect, useRef } from "react";
import { api } from "../lib/api";
import { notifyNewUpiNotifications } from "../lib/upiNotifications";
import type { UpiState } from "../types";

interface SyncResult {
  linked: boolean;
  throttled: boolean;
  added: number;
  autoSaved: number;
  pending: number;
  skipped: number;
  errors: number;
  total: number;
  lastSyncedAt?: string;
}

/** Minimum gap between client-triggered checks (focus + visibility can both fire). */
const MIN_TRIGGER_GAP_MS = 5_000;
const BACKGROUND_SYNC_MS = 120_000;

/**
 * Automatically pulls new bank/UPI alert emails whenever the app is opened,
 * returns to the foreground, regains focus, or comes back online. Also keeps
 * checking in the background while the app stays open and visible.
 */
export default function UpiAutoSync() {
  const inFlight = useRef(false);
  const lastAttempt = useRef(0);
  const runRef = useRef<() => Promise<void>>(async () => {});

  runRef.current = async () => {
    if (inFlight.current || document.visibilityState === "hidden") return;
    const now = Date.now();
    if (now - lastAttempt.current < MIN_TRIGGER_GAP_MS) return;
    inFlight.current = true;
    lastAttempt.current = now;
    try {
      const status = await api.get<{ linked: boolean }>("/email/status");
      if (!status.linked) return;

      const result = await api.post<SyncResult>("/email/sync", { auto: true });
      if (!result.linked || result.throttled) return;

      const changed =
        (result.added ?? 0) > 0 || (result.pending ?? 0) > 0 || (result.autoSaved ?? 0) > 0;
      if (changed) {
        window.dispatchEvent(new CustomEvent("email:synced", { detail: result }));
        window.dispatchEvent(new Event("upi:refresh"));
      }

      // Fire browser notifications even if the user opened the app on a page
      // other than the Dashboard.
      if ((result.autoSaved ?? 0) > 0 || (result.pending ?? 0) > 0) {
        const state = await api.get<UpiState>("/upi").catch(() => null);
        if (state?.notifications?.length) notifyNewUpiNotifications(state.notifications);
      }
    } catch {
      // Auto-sync is best-effort; the app stays usable if it fails.
    } finally {
      inFlight.current = false;
    }
  };

  useEffect(() => {
    const trigger = () => {
      if (document.visibilityState === "visible") void runRef.current();
    };

    trigger();

    const onVisibility = () => {
      if (document.visibilityState === "visible") trigger();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", trigger);
    window.addEventListener("online", trigger);
    const iv = window.setInterval(trigger, BACKGROUND_SYNC_MS);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", trigger);
      window.removeEventListener("online", trigger);
      window.clearInterval(iv);
    };
  }, []);

  return null;
}
