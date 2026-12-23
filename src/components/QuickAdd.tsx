import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { parseQuickAdd, dateFromQuickAdd, isUpiText } from "../lib/quickadd";
import { api } from "../lib/api";

/**
 * Handles:
 *  - Web Share Target (GET):  /?text=...&title=...&url=...
 *  - Manual quick-add:        /?qa=<text>
 * Redirects to /expenses?new=1&amount=..&desc=..&type=..&dt=.. so the add form can pre-fill.
 */
export default function QuickAdd() {
  const location = useLocation();
  const navigate = useNavigate();
  const handledRef = useRef<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const qa = params.get("qa");
    const text = params.get("text");
    const title = params.get("title");
    const url = params.get("url");

    const raw = qa ?? [text, title, url].filter(Boolean).join(" ").trim();
    if (!raw) {
      // clean up any stale quick-add params on expenses page
      if (params.get("new") && !params.get("amount") && !params.get("desc")) {
        navigate(location.pathname, { replace: true });
      }
      return;
    }

    // React StrictMode runs effects twice in development. Only handle each
    // incoming URL once so a UPI share isn't ingested twice.
    const signature = `${location.key}:${location.search}`;
    if (handledRef.current === signature) return;
    handledRef.current = signature;

    const parsed = parseQuickAdd(raw);
    const dt = dateFromQuickAdd(raw);

    // Shared UPI alert / confirmation → send to the homepage UPI inbox,
    // where it's either auto-saved by a learned rule or waits for a category.
    if (isUpiText(raw) && parsed.amount !== undefined) {
      (async () => {
        try {
          await api.post("/upi/ingest", {
            amount: parsed.amount,
            currency: "INR",
            description: parsed.description || raw.slice(0, 120),
            type: parsed.type,
            date: dt,
            source: "share",
          });
          window.dispatchEvent(new Event("upi:refresh"));
          navigate("/", { replace: true });
        } catch {
          const next = new URLSearchParams({
            new: "1",
            type: parsed.type,
            ...(parsed.amount !== undefined ? { amount: String(parsed.amount) } : {}),
            ...(parsed.description ? { desc: parsed.description } : {}),
          });
          if (dt) next.set("date", dt);
          navigate(`/expenses?${next.toString()}`, { replace: true });
        }
      })();
      return;
    }

    const next = new URLSearchParams({
      new: "1",
      type: parsed.type,
      ...(parsed.amount !== undefined ? { amount: String(parsed.amount) } : {}),
      ...(parsed.description ? { desc: parsed.description } : {}),
    });
    if (dt) next.set("dt", dt);

    navigate(`/expenses?${next.toString()}`, { replace: true });
  }, [location, navigate]);

  return null;
}