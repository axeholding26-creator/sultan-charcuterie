import { Errors } from './errors.js'

// Génère un numéro de vente lisible: VNT-20250430-0042
export function generateSaleNumber(createdAt: string | Date, id: string): string {
  const iso = createdAt instanceof Date ? createdAt.toISOString() : String(createdAt)
  const date = iso.slice(0, 10).replace(/-/g, '')
  const suffix = id.slice(-4).toUpperCase()
  return `VNT-${date}-${suffix}`
}

// Génère une référence de commande événementielle: CMD-EVT-XXXX
export function generateOrderReference(): string {
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase()
  return `CMD-EVT-${suffix}`
}

// Génère un code lot: LOT-20250430-XXX
export function generateLotCode(date?: string): string {
  const d = (date ?? new Date().toISOString()).slice(0, 10).replace(/-/g, '')
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase()
  return `LOT-${d}-${suffix}`
}

// Normalise un numéro de téléphone camerounais en format E.164
export function normalizePhone(phone: string): string {
  const cleaned = phone.replace(/[\s\-().+]/g, '')
  if (cleaned.startsWith('237')) return `+${cleaned}`
  if (cleaned.startsWith('6') || cleaned.startsWith('2')) return `+237${cleaned}`
  if (!cleaned.startsWith('+')) return `+${cleaned}`
  return cleaned
}

// Formate un montant FCFA
export function formatXAF(amount: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'decimal',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount) + ' FCFA'
}

// Date locale Cameroun (WAT = UTC+1)
export function nowWAT(): string {
  return new Date(Date.now() + 60 * 60 * 1000).toISOString()
}

// Début/fin de journée WAT
export function dayRangeWAT(dateStr?: string): { from: string; to: string } {
  const date = dateStr ?? new Date().toISOString().slice(0, 10)
  return {
    from: `${date}T00:00:00+01:00`,
    to: `${date}T23:59:59+01:00`,
  }
}

// Date d'une vente saisie a posteriori (coupure de courant, panne…).
// Sans valeur → maintenant. Refuse les dates invalides ou dans le futur.
export function parseSaleDate(raw?: string | null): Date {
  if (!raw) return new Date()
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) throw Errors.badRequest(`Date de vente invalide : ${raw}`)
  if (d.getTime() > Date.now() + 5 * 60 * 1000) throw Errors.badRequest('La date de vente ne peut pas être dans le futur')
  return d
}

// Ramène les paiements reçus au montant réellement encaissé (total de la vente).
// La monnaie rendue sort de la caisse en espèces : l'excédent est retiré
// d'abord des lignes espèces, puis (cas rare) des autres lignes en partant de la fin.
export function normalizePayments(
  payments: Array<{ method: string; amount: number }>,
  total: number,
): Array<{ method: string; amount: number }> {
  const merged = new Map<string, number>()
  for (const p of payments) merged.set(p.method, (merged.get(p.method) ?? 0) + Number(p.amount))
  const lines = [...merged].map(([method, amount]) => ({ method, amount }))

  let excess = lines.reduce((s, p) => s + p.amount, 0) - total
  const order = [...lines.filter((p) => p.method === 'cash'), ...lines.filter((p) => p.method !== 'cash').reverse()]
  for (const line of order) {
    if (excess <= 0) break
    const cut = Math.min(line.amount, excess)
    line.amount -= cut
    excess -= cut
  }
  return lines.filter((p) => p.amount > 0)
}

// Buildeur CSV minimaliste (sans dépendance)
export function buildCsv(headers: string[], rows: string[][]): string {
  const escape = (v: string) => `"${v.replace(/"/g, '""')}"`
  const header = headers.map(escape).join(';')
  const body = rows.map((r) => r.map(escape).join(';')).join('\n')
  return `${header}\n${body}`
}

// Calcule la plage de dates selon une période
export function periodRange(period: 'today' | 'week' | 'month' | 'year' | 'custom', from?: string, to?: string) {
  const now = new Date()
  switch (period) {
    case 'today':
      return dayRangeWAT(now.toISOString().slice(0, 10))
    case 'week': {
      const d = new Date(now)
      d.setDate(d.getDate() - 7)
      return { from: d.toISOString(), to: now.toISOString() }
    }
    case 'month': {
      const d = new Date(now)
      d.setDate(d.getDate() - 30)
      return { from: d.toISOString(), to: now.toISOString() }
    }
    case 'year': {
      const d = new Date(now)
      d.setFullYear(d.getFullYear() - 1)
      return { from: d.toISOString(), to: now.toISOString() }
    }
    case 'custom':
      return { from: from ?? '', to: to ?? now.toISOString() }
  }
}
