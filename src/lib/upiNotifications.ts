import { notificationsEnabled } from "../components/Notifier";
import type { UpiNotification } from "../types";

const NOTIFY_SEEN_KEY = "upiSeenNotifications";

function loadSeenIds(): string[] {
  try {
    const raw = localStorage.getItem(NOTIFY_SEEN_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function rememberSeenIds(ids: string[]) {
  try {
    localStorage.setItem(NOTIFY_SEEN_KEY, JSON.stringify(ids.slice(-200)));
  } catch {
    // ignore storage failures
  }
}

function fireAutoSaveNotification(n: UpiNotification) {
  if (!notificationsEnabled()) return;
  try {
    const note = new Notification(n.title, {
      body: n.body,
      tag: `upi-${n._id}`,
      icon: "/icons/icon-192-dark.png",
    });
    note.onclick = () => {
      window.focus();
      note.close();
    };
  } catch {
    // Notification could not be constructed in this environment.
  }
}

/** Fire one browser notification per newly seen unread UPI auto-save. */
export function notifyNewUpiNotifications(notifications: UpiNotification[]) {
  const seen = loadSeenIds();
  const seenSet = new Set(seen);
  let changed = false;
  for (const n of notifications) {
    if (n.read || seenSet.has(n._id)) continue;
    fireAutoSaveNotification(n);
    seenSet.add(n._id);
    seen.push(n._id);
    changed = true;
  }
  if (changed) rememberSeenIds(seen);
}
