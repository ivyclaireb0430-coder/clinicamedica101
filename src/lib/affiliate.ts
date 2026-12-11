// Affiliate / referral commission for the online konsulta (Owner, Dec 11 2026: Akass gets 10% of paid konsulta).
// Pure helpers, unit-tested; the campaigns page does the database work.

export type PaidKonsulta = { campaignId: string; amountPhp: number; paidAt: Date };
export type AffiliateTotals = { count: number; php: number; commission: number };

/** Commission in whole pesos, rounded to the nearest peso. No percent set means no commission. */
export function commissionPhp(php: number, pct: number | null | undefined): number {
  if (!pct || pct <= 0) return 0;
  return Math.round((php * pct) / 100);
}

/**
 * Paid konsulta totals per campaign: one entry per konsulta (its chat fee and video add-on together), the pesos
 * collected, and the commission at that campaign's percent. `from`/`to` (Manila day, inclusive start, exclusive end)
 * limit it to a period, e.g. one month for a payout.
 */
export function affiliateTotals(
  rows: (PaidKonsulta & { sessionId: string })[],
  pctOf: Map<string, number | null>,
  range?: { from: Date; to: Date },
): Map<string, AffiliateTotals> {
  const bySession = new Map<string, { campaignId: string; php: number; paidAt: Date }>();
  for (const r of rows) {
    const s = bySession.get(r.sessionId) ?? { campaignId: r.campaignId, php: 0, paidAt: r.paidAt };
    s.php += r.amountPhp;
    if (r.paidAt < s.paidAt) s.paidAt = r.paidAt; // the konsulta counts in the month it was first paid
    bySession.set(r.sessionId, s);
  }
  const out = new Map<string, AffiliateTotals>();
  for (const s of bySession.values()) {
    if (range && (s.paidAt < range.from || s.paidAt >= range.to)) continue;
    const t = out.get(s.campaignId) ?? { count: 0, php: 0, commission: 0 };
    t.count += 1;
    t.php += s.php;
    out.set(s.campaignId, t);
  }
  for (const [id, t] of out) t.commission = commissionPhp(t.php, pctOf.get(id));
  return out;
}
