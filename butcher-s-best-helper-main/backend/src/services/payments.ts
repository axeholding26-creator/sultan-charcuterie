import { normalizePayments } from '../lib/utils.js'

export type PaymentBreakdownRow = { source: string; payment_method: string; total: number; cnt: number }

// Source de vérité unique pour la ventilation des encaissements par mode de paiement.
//
// - Vente à mode unique : sales.payment_method + sales.total. C'est la valeur que
//   modifie l'édition d'un ticket, donc un changement de mode est toujours pris en compte,
//   et la monnaie rendue n'est jamais comptée (sale_payments stockait le montant reçu).
// - Vente 'mixte' : détail sale_payments ramené au total (monnaie rendue retirée des espèces).
//
// `where` est un fragment SQL portant sur l'alias `s` (table sales), ex. db`WHERE s.flagged = false`.
export async function paymentBreakdown(db: any, where: any): Promise<PaymentBreakdownRow[]> {
  const [single, mixed] = await Promise.all([
    db`
      SELECT s.source, s.payment_method, SUM(s.total)::numeric AS total, COUNT(*)::int AS cnt
      FROM sales s
      ${where}
      AND s.payment_method <> 'mixte'
      GROUP BY s.source, s.payment_method
    `,
    db`
      SELECT s.id, s.source, s.total,
        COALESCE(
          json_agg(json_build_object('method', sp.payment_method, 'amount', sp.amount))
          FILTER (WHERE sp.id IS NOT NULL), '[]'
        ) AS payments
      FROM sales s
      LEFT JOIN sale_payments sp ON sp.sale_id = s.id
      ${where}
      AND s.payment_method = 'mixte'
      GROUP BY s.id
    `,
  ])

  const acc = new Map<string, PaymentBreakdownRow>()
  const add = (source: string, method: string, amount: number) => {
    const key = `${source}|${method}`
    const row = acc.get(key) ?? { source, payment_method: method, total: 0, cnt: 0 }
    row.total += amount
    row.cnt += 1
    acc.set(key, row)
  }

  for (const r of single) {
    acc.set(`${r.source}|${r.payment_method}`, {
      source: r.source, payment_method: r.payment_method, total: Number(r.total), cnt: Number(r.cnt),
    })
  }
  for (const s of mixed) {
    const lines = normalizePayments(
      (s.payments as Array<{ method: string; amount: number }>).map((p) => ({ method: p.method, amount: Number(p.amount) })),
      Number(s.total),
    )
    if (lines.length === 0) { add(s.source, 'mixte', Number(s.total)); continue }
    for (const l of lines) add(s.source, l.method, l.amount)
  }

  return [...acc.values()].sort((a, b) => a.source.localeCompare(b.source) || a.payment_method.localeCompare(b.payment_method))
}
