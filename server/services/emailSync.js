import EmailLink from "../models/EmailLink.js";
import Expense from "../models/Expense.js";
import Category from "../models/Category.js";
import {
  refreshAccessToken,
  listMessages,
  getMessage,
  parseTransactionEmail,
  SYNC_QUERY,
} from "./gmail.js";
import { ingestUpiTransaction, isUpiTransaction } from "./upi.js";

/** Minimum gap between automatic background syncs for one user. */
export const AUTO_SYNC_MIN_INTERVAL_MS = 30_000;

const inFlight = new Map();

async function autoCategory(userId) {
  let cat = await Category.findOne({
    user: userId,
    name: { $regex: "^UPI$", $options: "i" },
    type: "expense",
  });
  if (!cat) {
    cat = await Category.create({
      user: userId,
      name: "UPI",
      color: "#22d3ee",
      icon: "🪙",
      type: "expense",
    });
  }
  return cat;
}

function emptyResult(linked, extra = {}) {
  return {
    linked,
    throttled: false,
    added: 0,
    autoSaved: 0,
    pending: 0,
    skipped: 0,
    errors: 0,
    total: 0,
    ...extra,
  };
}

/**
 * Pull new bank / UPI alert emails into the app.
 *
 * Manual syncs always run. Automatic syncs (triggered when the app opens or
 * regains focus) are throttled so multiple tabs / rapid focus changes don't
 * hammer the Gmail API.
 */
export async function syncEmailAccount(userId, options = {}) {
  const key = String(userId);
  if (inFlight.has(key)) return inFlight.get(key);

  const task = runSync(userId, options).finally(() => {
    if (inFlight.get(key) === task) inFlight.delete(key);
  });
  inFlight.set(key, task);
  return task;
}

async function runSync(userId, { auto = false, rescan = false } = {}) {
  const link = await EmailLink.findOne({ user: userId });
  if (!link) {
    if (auto) return emptyResult(false);
    const err = new Error("No email account linked");
    err.status = 400;
    throw err;
  }

  if (
    auto &&
    !rescan &&
    link.lastSyncedAt &&
    Date.now() - new Date(link.lastSyncedAt).getTime() < AUTO_SYNC_MIN_INTERVAL_MS
  ) {
    return emptyResult(true, { throttled: true, lastSyncedAt: link.lastSyncedAt });
  }

  if (rescan) link.lastSyncedAt = null;

  const accessToken = await refreshAccessToken(link.refreshToken);

  const days = link.lastSyncedAt
    ? Math.max(1, Math.ceil((Date.now() - Math.floor(link.lastSyncedAt.getTime())) / 86400000))
    : 90;
  const query = SYNC_QUERY.replace("90d", `${days}d`);

  const messages = await listMessages(accessToken, query, 500);
  const seen = new Set(link.syncedMessageIds || []);

  const category = await autoCategory(userId);

  let added = 0;
  let autoSaved = 0;
  let pending = 0;
  let skipped = 0;
  let errors = 0;

  for (const m of messages) {
    if (seen.has(m.id)) continue;
    let imported = false;
    try {
      const full = await getMessage(accessToken, m.id);
      const parsed = parseTransactionEmail(full.subject, full.text);
      if (parsed.amount) {
        if (isUpiTransaction(full.subject, full.text)) {
          // UPI alerts either auto-save (learned payee + category rule) or
          // wait on the dashboard for the user to pick a category.
          const result = await ingestUpiTransaction(userId, {
            amount: parsed.amount,
            currency: "INR",
            description: parsed.description || full.subject.slice(0, 120) || "UPI payment",
            type: parsed.type ?? "expense",
            date: new Date(full.dateMs),
            source: "email",
            externalId: full.id,
          });
          if (result.duplicate) {
            skipped++;
          } else if (result.autoSaved) {
            added++;
            autoSaved++;
          } else {
            pending++;
          }
          imported = true;
        } else {
          await Expense.create({
            user: userId,
            amount: parsed.amount,
            currency: "INR",
            description: parsed.description || full.subject.slice(0, 120) || "Imported expense",
            category: category?._id ?? undefined,
            type: parsed.type ?? "expense",
            date: new Date(full.dateMs),
            source: "email",
            externalId: full.id,
          });
          added++;
          imported = true;
        }
      } else {
        skipped++;
        imported = false;
      }
    } catch (err) {
      if (err?.code === 11000) {
        skipped++;
        imported = true;
      } else {
        errors++;
        imported = false;
      }
    }
    if (imported) seen.add(m.id);
  }

  const syncedAt = new Date();
  await EmailLink.updateOne(
    { _id: link._id },
    {
      $set: {
        syncedMessageIds: Array.from(seen).slice(-2000),
        lastSyncedAt: syncedAt,
      },
    }
  );

  return {
    linked: true,
    throttled: false,
    added,
    autoSaved,
    pending,
    skipped,
    errors,
    total: messages.length,
    lastSyncedAt: syncedAt,
  };
}
