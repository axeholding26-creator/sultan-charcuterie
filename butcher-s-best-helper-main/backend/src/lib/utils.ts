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
