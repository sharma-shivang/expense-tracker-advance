import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Bell, Check, Plus, Smartphone, X } from "lucide-react";
import { api } from "../lib/api";
import { useCategories } from "../hooks/useCategories";
import { formatDate, formatMoney } from "../lib/format";
import { iconLabel } from "../lib/icons";
import { notifyNewUpiNotifications } from "../lib/upiNotifications";
import type { Category, UpiNotification, UpiPending, UpiRule, UpiState } from "../types";

interface Props {
  refreshKey?: number;
  onSaved?: () => void;
}

export default function UpiHomePanel({ refreshKey = 0, onSaved }: Props) {
  const { categories } = useCategories();
  const [pending, setPending] = useState<UpiPending[]>([]);
  const [notifications, setNotifications] = useState<UpiNotification[]>([]);
  const [rules, setRules] = useState<UpiRule[]>([]);
  const [threshold, setThreshold] = useState(3);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [addAmount, setAddAmount] = useState("");
  const [addDesc, setAddDesc] = useState("");
  const [addType, setAddType] = useState<"expense" | "income">("expense");
  const [addBusy, setAddBusy] = useState(false);

  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;
  const knownIds = useRef<Set<string> | null>(null);

  const applyState = useCallback((data: UpiState) => {
    setPending(data.pending ?? []);
    setNotifications(data.notifications ?? []);
    setRules(data.rules ?? []);
    setThreshold(data.threshold ?? 3);
    setSelected((prev) => {
      const next: Record<string, string> = {};
      for (const p of data.pending ?? []) next[p._id] = prev[p._id] ?? "";
      return next;
    });

    const notes = data.notifications ?? [];
    const ids = new Set(notes.map((n) => n._id));
    if (knownIds.current) {
      if (notes.some((n) => !knownIds.current!.has(n._id))) {
        onSavedRef.current?.();
      }
    }
    knownIds.current = ids;

    notifyNewUpiNotifications(notes);
  }, []);

  const load = useCallback(async () => {
    try {
      const data = await api.get<UpiState>("/upi");
      applyState(data);
    } catch {
      // Keep the dashboard usable if the UPI inbox cannot be reached.
    } finally {
      setLoaded(true);
    }
  }, [applyState]);

  useEffect(() => {
    load();
    const iv = window.setInterval(load, 15000);
    const onRefresh = () => load();
    window.addEventListener("upi:refresh", onRefresh);
    return () => {
      window.clearInterval(iv);
      window.removeEventListener("upi:refresh", onRefresh);
    };
  }, [load, refreshKey]);

  useEffect(() => {
    setError("");
    setMessage("");
  }, [refreshKey]);

  const savePending = async (tx: UpiPending) => {
    const catId = selected[tx._id];
    if (!catId) {
      setError("Choose a category first.");
      return;
    }
    setBusyId(tx._id);
    setError("");
    setMessage("");
    try {
      const res = await api.post<{
        expense: unknown;
        category: Category;
        rule: UpiRule;
        autoEnabled: boolean;
      }>(`/upi/pending/${tx._id}/save`, { category: catId });
      const name = res.category?.name || "category";
      if (res.autoEnabled) {
        setMessage(
          `Saved "${tx.description}" as ${name}. Future UPI payments to ${tx.description} will now be auto-saved.`
        );
      } else {
        setMessage(
          `Saved "${tx.description}" as ${name} (${res.rule?.count ?? 1}/${threshold} same-category payments to learn auto-save).`
        );
      }
      await load();
      onSavedRef.current?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const dismissPending = async (tx: UpiPending) => {
    setBusyId(tx._id);
    setError("");
    try {
      await api.post(`/upi/pending/${tx._id}/dismiss`);
      setPending((list) => list.filter((p) => p._id !== tx._id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const recordUpi = async (e: FormEvent) => {
    e.preventDefault();
    const amount = Number(addAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter a valid amount.");
      return;
    }
    if (!addDesc.trim()) {
      setError("Enter the person or payee name.");
      return;
    }
    setAddBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await api.post<{ autoSaved: boolean }>("/upi/ingest", {
        amount,
        currency: "INR",
        description: addDesc.trim(),
        type: addType,
        date: new Date().toISOString(),
        source: "manual",
      });
      setAddAmount("");
      setAddDesc("");
      setAddType("expense");
      setShowAdd(false);
      await load();
      if (res.autoSaved) {
        setMessage("UPI payment auto-saved using the learned category.");
        onSavedRef.current?.();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAddBusy(false);
    }
  };

  const dismissNotification = async (n: UpiNotification) => {
    setBusyId(n._id);
    try {
      await api.post(`/upi/notifications/${n._id}/read`);
      setNotifications((list) => list.filter((x) => x._id !== n._id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  if (!loaded) return null;

  const catsFor = (type: "expense" | "income") => {
    const matching = categories.filter((c) => c.type === type);
    return matching.length ? matching : categories;
  };

  const ruleRows = rules.filter((r) => r.count > 0).slice(0, 4);

  return (
    <section className="card card-pad upi-home-panel reveal reveal-plain" aria-label="UPI transactions">
      <div className="upi-head">
        <div>
          <h3>
            <Smartphone className="lucide-icon inline" /> UPI transactions
          </h3>
          <p className="upi-hint">
            Pick a category to save each payment. Save the same payee with the same category{" "}
            {threshold} times and future payments are auto-saved. Linked Gmail bank alerts are checked
            automatically whenever you open the app.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-outline btn-sm upi-add-toggle"
          onClick={() => {
            setShowAdd((v) => !v);
            setError("");
          }}
          aria-expanded={showAdd}
        >
          {showAdd ? <X className="lucide-icon" /> : <Plus className="lucide-icon" />}
          {showAdd ? "Close" : "Add UPI payment"}
        </button>
      </div>

      {showAdd && (
        <form className="upi-add-form" onSubmit={recordUpi}>
          <input
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            placeholder="Amount (₹)"
            aria-label="UPI amount"
            value={addAmount}
            onChange={(e) => setAddAmount(e.target.value)}
            disabled={addBusy}
            required
          />
          <input
            type="text"
            placeholder="Paid to / received from"
            aria-label="UPI payee"
            value={addDesc}
            onChange={(e) => setAddDesc(e.target.value)}
            disabled={addBusy}
            required
          />
          <select
            aria-label="UPI transaction type"
            value={addType}
            onChange={(e) => setAddType(e.target.value === "income" ? "income" : "expense")}
            disabled={addBusy}
          >
            <option value="expense">Paid</option>
            <option value="income">Received</option>
          </select>
          <button type="submit" className="btn btn-primary btn-sm" disabled={addBusy}>
            <Check className="lucide-icon" /> {addBusy ? "Recording…" : "Record UPI payment"}
          </button>
        </form>
      )}

      {message && (
        <div className="success-banner" role="status">
          {message}
        </div>
      )}
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      {notifications.length > 0 && (
        <div className="upi-notices">
          {notifications.map((n) => (
            <div className="upi-notice-row" key={n._id} role="status">
              <Bell className="lucide-icon" />
              <div className="upi-notice-text">
                <strong>{n.title}</strong>
                <span>{n.body}</span>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => dismissNotification(n)}
                disabled={busyId === n._id}
                aria-label="Dismiss notification"
                title="Dismiss notification"
              >
                <X className="lucide-icon" />
              </button>
            </div>
          ))}
        </div>
      )}

      {pending.length > 0 && (
        <div className="upi-pending-list">
          {pending.map((tx) => {
            const options = catsFor(tx.type);
            const isBusy = busyId === tx._id;
            return (
              <div className="upi-pending-row" key={tx._id}>
                <div className="upi-tx-info">
                  <div className="upi-tx-desc">{tx.description}</div>
                  <div className="upi-tx-meta">
                    {formatDate(tx.date)} · {tx.type === "income" ? "Received" : "Paid"} ·{" "}
                    <strong className={tx.type === "income" ? "amount-income" : "amount-expense"}>
                      {formatMoney(tx.amount, tx.currency)}
                    </strong>
                  </div>
                </div>
                <div className="upi-tx-actions">
                  <select
                    aria-label={`Category for ${tx.description}`}
                    value={selected[tx._id] ?? ""}
                    onChange={(e) =>
                      setSelected((s) => ({ ...s, [tx._id]: e.target.value }))
                    }
                    disabled={isBusy}
                  >
                    <option value="">Select category…</option>
                    {options.map((c) => (
                      <option key={c._id} value={c._id}>
                        {iconLabel(c.icon)}
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => savePending(tx)}
                    disabled={isBusy || !selected[tx._id]}
                  >
                    <Check className="lucide-icon inline" /> {isBusy ? "Saving…" : "Save"}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => dismissPending(tx)}
                    disabled={isBusy}
                    aria-label={`Dismiss ${tx.description}`}
                    title="Dismiss"
                  >
                    <X className="lucide-icon" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {pending.length === 0 && notifications.length === 0 && ruleRows.length === 0 && (
        <p className="upi-empty">
          No UPI payments are waiting for a category. Linked Gmail alerts are checked automatically
          when you open the app, or use “Add UPI payment” / share a UPI alert to try it now.
        </p>
      )}

      {ruleRows.length > 0 && (
        <div className="upi-rules">
          <span className="upi-rules-label">Learning</span>
          {ruleRows.map((r) => {
            const cat = typeof r.category === "object" && r.category ? r.category : null;
            return (
              <span className="upi-rule-pill" key={r._id}>
                {r.payee} → {cat ? `${iconLabel(cat.icon)} ${cat.name}` : "Category"} ({r.count}×)
                {r.count >= threshold ? " · auto" : ""}
              </span>
            );
          })}
        </div>
      )}
    </section>
  );
}
