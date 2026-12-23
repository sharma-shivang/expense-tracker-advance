import crypto from "crypto";
import Expense from "../models/Expense.js";
import Category from "../models/Category.js";
import UpiPending from "../models/UpiPending.js";
import UpiRule from "../models/UpiRule.js";
import UpiNotification from "../models/UpiNotification.js";

/** Number of manual, same-payee + same-category saves before auto-save kicks in. */
export const AUTO_SAVE_THRESHOLD = 3;

export function normalizePayee(text) {
  const raw = String(text || "").trim();
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9@]+/g, " ")
    .replace(/\b(?:upi|payment|payments|paid|sent|received|from|to|via|using|ref|txn|transaction|id)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || raw.toLowerCase().replace(/\s+/g, " ") || "unknown";
}

export function isUpiTransaction(...parts) {
  const text = parts.filter(Boolean).join("\n");
  return /\bupi\b|\bvpa\b|@(?:ok(?:hdfc|axis|icici|sbi)|ybl|paytm|apl|ibl|axl)|google\s*pay|phonepe|paytm/i.test(
    text
  );
}

function parseDate(value) {
  const d = value ? new Date(value) : new Date();
  return isNaN(d.getTime()) ? new Date() : d;
}

function formatAmount(amount, currency) {
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currency || "INR",
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency || "INR"} ${amount}`;
  }
}

function httpError(message, status) {
  const err = new Error(message);
  err.status = status;
  return err;
}

/**
 * Ingest an incoming UPI transaction.
 *
 * - If the payee already has a learned rule (same payee + same category saved
 *   at least AUTO_SAVE_THRESHOLD times), the expense is created immediately
 *   and a notification is recorded.
 * - Otherwise the transaction is parked as pending so the user can pick a
 *   category on the homepage.
 */
export async function ingestUpiTransaction(userId, payload) {
  const amount = Number(payload.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw httpError("A valid amount is required", 400);
  }
  const description = String(payload.description || payload.payee || "").trim();
  if (!description) throw httpError("A payee or description is required", 400);

  const currency = String(payload.currency || "INR").toUpperCase();
  const type = payload.type === "income" ? "income" : "expense";
  const date = parseDate(payload.date);
  const payeeKey = normalizePayee(payload.payee || description);
  const source = String(payload.source || "upi").slice(0, 40);
  const externalId = payload.externalId
    ? String(payload.externalId)
    : `upi:${crypto.randomUUID()}`;

  // Idempotency: email sync / share ingestion can retry the same transaction.
  const existingExpense = await Expense.findOne({ user: userId, externalId }).populate(
    "category",
    "name color icon"
  );
  if (existingExpense) {
    return { autoSaved: true, duplicate: true, expense: existingExpense };
  }
  const existingPending = await UpiPending.findOne({ user: userId, externalId });
  if (existingPending) {
    return { autoSaved: false, duplicate: true, pending: existingPending };
  }

  const categories = await Category.find({
    user: userId,
    ...(type ? { type } : {}),
  }).select("_id");
  const categoryIds = categories.map((c) => c._id);
  const rule = categoryIds.length
    ? await UpiRule.findOne({
        user: userId,
        payeeKey,
        category: { $in: categoryIds },
        count: { $gte: AUTO_SAVE_THRESHOLD },
      }).sort({ count: -1, lastUsedAt: -1 })
    : null;
  const category = rule
    ? await Category.findOne({ _id: rule.category, user: userId })
    : null;

  if (rule && category) {
    const expense = await Expense.create({
      user: userId,
      amount,
      currency,
      description,
      category: category._id,
      type,
      date,
      source: "upi",
      externalId,
    });

    rule.count += 1;
    rule.autoSaved = (rule.autoSaved || 0) + 1;
    rule.payee = description;
    rule.lastUsedAt = new Date();
    await rule.save();

    const action = type === "income" ? "Received from" : "Paid to";
    const notification = await UpiNotification.create({
      user: userId,
      type: "upi_auto_saved",
      title: "UPI transaction auto-saved",
      body: `${action} ${description} · ${formatAmount(amount, currency)} auto-saved as ${category.name}`,
      amount,
      currency,
      description,
      category: category._id,
      expense: expense._id,
    });

    return {
      autoSaved: true,
      expense,
      category,
      rule,
      notification,
    };
  }

  try {
    const pending = await UpiPending.create({
      user: userId,
      amount,
      currency,
      description,
      type,
      date,
      payeeKey,
      source,
      externalId,
    });
    return { autoSaved: false, pending };
  } catch (err) {
    if (err?.code === 11000) {
      const pending = await UpiPending.findOne({ user: userId, externalId });
      if (pending) return { autoSaved: false, duplicate: true, pending };
    }
    throw err;
  }
}

export async function savePendingUpi(userId, pendingId, categoryId) {
  if (!categoryId) throw httpError("Category is required", 400);
  const pending = await UpiPending.findOne({ _id: pendingId, user: userId, status: "pending" });
  if (!pending) throw httpError("Pending UPI transaction not found", 404);

  const category = await Category.findOne({ _id: categoryId, user: userId });
  if (!category) throw httpError("Category not found", 404);
  if (category.type && category.type !== pending.type) {
    throw httpError(`Choose a category for this ${pending.type} transaction`, 400);
  }

  const existingExpense = pending.externalId
    ? await Expense.findOne({ user: userId, externalId: pending.externalId })
    : null;
  const expense =
    existingExpense ||
    (await Expense.create({
      user: userId,
      amount: pending.amount,
      currency: pending.currency,
      description: pending.description,
      category: category._id,
      type: pending.type,
      date: pending.date,
      source: "upi",
      externalId: pending.externalId,
    }));

  const rule = await UpiRule.findOneAndUpdate(
    { user: userId, payeeKey: pending.payeeKey, category: category._id },
    {
      $inc: { count: 1 },
      $set: { payee: pending.description, lastUsedAt: new Date() },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  pending.status = "saved";
  pending.expense = expense._id;
  pending.resolvedCategory = category._id;
  pending.resolvedAt = new Date();
  await pending.save();

  return {
    expense,
    category,
    rule,
    autoEnabled: rule.count >= AUTO_SAVE_THRESHOLD,
  };
}

export async function dismissPendingUpi(userId, pendingId) {
  const pending = await UpiPending.findOneAndUpdate(
    { _id: pendingId, user: userId, status: "pending" },
    { $set: { status: "dismissed", resolvedAt: new Date() } },
    { new: true }
  );
  if (!pending) throw httpError("Pending UPI transaction not found", 404);
  return pending;
}

export async function markUpiNotificationRead(userId, notificationId) {
  const notification = await UpiNotification.findOneAndUpdate(
    { _id: notificationId, user: userId },
    { $set: { read: true } },
    { new: true }
  );
  if (!notification) throw httpError("Notification not found", 404);
  return notification;
}

export async function getUpiState(userId) {
  const [pending, notifications, rules] = await Promise.all([
    UpiPending.find({ user: userId, status: "pending" }).sort({ date: -1, createdAt: -1 }).limit(50).lean(),
    UpiNotification.find({ user: userId, read: false })
      .populate("category", "name color icon")
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
    UpiRule.find({ user: userId, count: { $gt: 0 } })
      .populate("category", "name color icon")
      .sort({ count: -1, lastUsedAt: -1 })
      .limit(30)
      .lean(),
  ]);
  return { pending, notifications, rules, threshold: AUTO_SAVE_THRESHOLD };
}
