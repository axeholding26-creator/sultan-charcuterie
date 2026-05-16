import cron from 'node-cron'
import { sql } from '../lib/db.js'
import { WhatsAppService } from '../services/whatsapp.js'
import { InventoryService } from '../services/inventory.js'
import { formatXAF } from '../lib/utils.js'

export function startCronJobs(): void {
  const inventory = new InventoryService(sql)

  // 07h00 WAT (06:00 UTC) — Alertes expiration + anniversaires
  cron.schedule('0 6 * * *', () => {
    console.log('[CRON] Alertes quotidiennes')
    void runExpiryAlerts(inventory)
    void runBirthdayNotifications()
  })

  // Toutes les 2h — Vérification stock bas
  cron.schedule('0 */2 * * *', () => {
    console.log('[CRON] Vérification stock bas')
    void runLowStockCheck(inventory)
  })

  // Lundi 08h00 WAT (07:00 UTC) — Rapport clients inactifs
  cron.schedule('0 7 * * 1', () => {
    console.log('[CRON] Rapport clients inactifs')
    void runInactiveCustomerReport()
  })

  // 06h30 WAT (05:30 UTC) — Récapitulatif J-1
  cron.schedule('30 5 * * *', () => {
    console.log('[CRON] Récapitulatif ventes')
    void runDailySummaryReport()
  })

  console.log('[CRON] Tâches planifiées démarrées')
}

function getWaService() {
  return new WhatsAppService()
}

async function runExpiryAlerts(inventory: InventoryService) {
  try {
    const lots = await inventory.getExpiringLots(7)
    if (!lots.length) return
    const [settings] = await sql`SELECT whatsapp FROM shop_settings LIMIT 1`
    const wa = getWaService()
    if (settings?.whatsapp && wa.isConfigured()) {
      const lines = lots.map((l: any) => `• ${l.lot_code} (${l.animal_type}) — expire le ${l.expiry_date}`).join('\n')
      await wa.sendText(settings.whatsapp as string, `⚠️ Lots expirant dans 7 jours :\n\n${lines}`)
    }
  } catch (e) { console.error('[CRON][Expiry]', e) }
}

async function runBirthdayNotifications() {
  try {
    const today = new Date()
    const mmdd = `${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    const customers = await sql`
      SELECT id, full_name, phone, whatsapp
      FROM customers
      WHERE TO_CHAR(birthday, 'MM-DD') = ${mmdd} AND phone IS NOT NULL
    `
    if (!customers.length) return
    const wa = getWaService()
    if (!wa.isConfigured()) return
    for (const c of customers) {
      const phone = ((c as any).whatsapp ?? (c as any).phone) as string
      await wa.sendText(phone, `🎂 Joyeux anniversaire ${(c as any).full_name} !\n\nL'équipe de la Boucherie Delba vous souhaite un excellent anniversaire.\n\nBénéficiez de -10% sur votre prochain achat ! 🥩`).catch(console.error)
    }
  } catch (e) { console.error('[CRON][Birthday]', e) }
}

async function runLowStockCheck(inventory: InventoryService) {
  try {
    const lowStock = await inventory.getLowStockProducts()
    const outOfStock = (lowStock as any[]).filter((p) => p.stock_quantity === 0)
    if (!outOfStock.length) return
    const [settings] = await sql`SELECT whatsapp FROM shop_settings LIMIT 1`
    const wa = getWaService()
    if (!settings?.whatsapp || !wa.isConfigured()) return
    const lines = outOfStock.map((p) => `• ${p.name}`).join('\n')
    await wa.sendText(settings.whatsapp as string, `🚨 Produits épuisés :\n\n${lines}`)
  } catch (e) { console.error('[CRON][LowStock]', e) }
}

async function runInactiveCustomerReport() {
  try {
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 30)
    const [{ cnt }] = await sql`SELECT COUNT(*) AS cnt FROM customers WHERE last_visit_at < ${cutoff.toISOString()}`
    if (!cnt || Number(cnt) === 0) return
    const [settings] = await sql`SELECT whatsapp FROM shop_settings LIMIT 1`
    const wa = getWaService()
    if (!settings?.whatsapp || !wa.isConfigured()) return
    await wa.sendText(settings.whatsapp as string, `📊 Rapport hebdo :\n\n${cnt} client(s) inactifs depuis 30 jours.`)
  } catch (e) { console.error('[CRON][Inactive]', e) }
}

async function runDailySummaryReport() {
  try {
    const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1)
    const date = yesterday.toISOString().slice(0, 10)
    const sales = await sql`SELECT total, payment_method FROM sales WHERE created_at >= ${date + 'T00:00:00'} AND created_at <= ${date + 'T23:59:59'}`
    if (!sales.length) return
    const total = sales.reduce((s: number, v: any) => s + v.total, 0)
    const byPayment: Record<string, number> = {}
    for (const s of sales) byPayment[(s as any).payment_method] = (byPayment[(s as any).payment_method] ?? 0) + (s as any).total
    const [settings] = await sql`SELECT whatsapp, shop_name FROM shop_settings LIMIT 1`
    const wa = getWaService()
    if (!settings?.whatsapp || !wa.isConfigured()) return
    const lines = Object.entries(byPayment).map(([m, v]) => `  • ${m}: ${formatXAF(v)}`).join('\n')
    await wa.sendText(settings.whatsapp as string,
      `📈 Récap ${settings.shop_name} — ${date}\n\nVentes : ${sales.length}\nCA : ${formatXAF(total)}\n\nPar mode de paiement :\n${lines}`)
  } catch (e) { console.error('[CRON][DailySummary]', e) }
}
