export interface ParsedQuickAdd {
  amount?: number;
  description?: string;
  type: "expense" | "income";
}

const INCOME_HINTS = /\b(?:salary|credited|received|deposit(?:ed)?|refund(?:ed)?|credited by|recvd)\b/i;
const AMOUNT_RE = /(?:₹|rs\.?|inr)\s*([\d][\d,]*(?:\.\d{1,2})?)|([\d][\d,]*(?:\.\d{1,2})?)\s*(?:rupees|rs\.?|inr|rs)/gi;
const DATE_RE = /\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?\b/;

function num(s: string): number {
  return parseFloat(s.replace(/,/g, ""));
}

export function parseQuickAdd(raw: string): ParsedQuickAdd {
  let text = raw
    .replace(/[•·]\s*shared\s+from\s+.*$/i, "")
    .replace(/[•·].*$/i, "")
    .trim();

  const amounts: number[] = [];
  let m;
  AMOUNT_RE.lastIndex = 0;
  while ((m = AMOUNT_RE.exec(text)) !== null) {
    const val = m[1] ?? m[2];
    if (val) amounts.push(num(val));
  }

  const amount = amounts.length ? Math.max(...amounts) : undefined;

  const clean = text
    .replace(AMOUNT_RE, " ")
    .replace(DATE_RE, " ")
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?\b/gi, " ")
    .replace(/\b(?:rupees|rs\.?|inr|₹)\b/gi, " ")
    .replace(
      /\b(?:debited|credited|credited by|received|recvd|paid|spent|spend|at|for|to|of|on|towards|upi|via|payment|payments|dinner|lunch|made|transaction|alert|ref|reference|id|no)\b/gi,
      " "
    )
    .replace(/[•·,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const description = clean
    .split(" ")
    .filter(Boolean)
    .slice(0, 6)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

  const type = INCOME_HINTS.test(raw) ? "income" : "expense";

  return { amount, description: description || undefined, type };
}

/** Does this shared / quick-add text describe a UPI payment? */
export function isUpiText(raw: string): boolean {
  return /\bupi\b|\bvpa\b|@(?:ok(?:hdfc|axis|icici|sbi)|ybl|paytm|apl|ibl|axl)|google\s*pay|phonepe|paytm/i.test(
    raw
  );
}

export function dateFromQuickAdd(raw: string): string | undefined {
  const m = raw.match(DATE_RE);
  if (!m) return undefined;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = m[3]
    ? m[3].length === 2
      ? 2000 + Number(m[3])
      : Number(m[3])
    : new Date().getFullYear();
  if (!Number.isInteger(day) || !Number.isInteger(month) || day < 1 || day > 31 || month < 1 || month > 12) {
    return undefined;
  }
  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const d = new Date(`${iso}T00:00:00`);
  if (isNaN(d.getTime()) || d.getFullYear() !== year || d.getMonth() + 1 !== month || d.getDate() !== day) {
    return undefined;
  }
  return iso;
}