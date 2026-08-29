import type { Sql } from '../lib/db.js'
import type { CreateSalePayload } from '../types/index.js'
import { Errors } from '../lib/errors.js'

type StockInfo = { name: string; stock: number; unit: string }

export class InventoryService {
  constructor(private db: Sql) {}

  async validateStock(items: CreateSalePayload['items']): Promise<Map<string, StockInfo>> {
    const ids = items.map((i) => i.product_id)
    const products = await this.db`
      SELECT id, name, stock_quantity, unit, active
      FROM products
      WHERE id = ANY(${ids}::uuid[])
    `

    const map = new Map<string, StockInfo>()
    for (const item of items) {
      const p = products.find((pr: any) => pr.id === item.product_id)
      if (!p) throw Errors.notFound(`Produit ${item.product_id}`)
      if (!p.active) throw Errors.badRequest(`Produit inactif : ${p.name}`)
      map.set(item.product_id, { name: p.name as string, stock: p.stock_quantity as number, unit: p.unit as string })
    }
    return map
  }

  async deductStock(items: CreateSalePayload['items'], saleId: string, userId: string): Promise<void> {
    for (const item of items) {
      // Mise à jour directe pour autoriser le stock négatif (gestion physique par le gérant)
      await this.db`
        UPDATE products
        SET stock_quantity = stock_quantity - ${item.quantity}::numeric
        WHERE id = ${item.product_id}::uuid
      `
      await this.db`
        INSERT INTO stock_movements (product_id, movement_type, quantity, note, created_by)
        VALUES (${item.product_id}, 'sale', ${-item.quantity}, ${'Vente #' + saleId.slice(-8).toUpperCase()}, ${userId})
      `
    }
  }

  async restoreStock(items: Array<{ product_id: string | null; quantity: number }>, saleId: string, userId: string): Promise<void> {
    for (const item of items) {
      if (!item.product_id) continue // articles shawarma sans produit lié (product_id NULL)
      await this.db`SELECT increment_stock(${item.product_id}::uuid, ${item.quantity}::numeric)`
      await this.db`
        INSERT INTO stock_movements (product_id, movement_type, quantity, note, created_by)
        VALUES (${item.product_id}, 'in', ${item.quantity}, ${'Annulation vente #' + saleId.slice(-8).toUpperCase()}, ${userId})
      `
    }
  }

  async receiveStock(items: Array<{ product_id: string; quantity: number; product_name: string }>, poId: string, userId: string): Promise<void> {
    for (const item of items) {
      if (item.quantity <= 0) continue
      await this.db`SELECT increment_stock(${item.product_id}::uuid, ${item.quantity}::numeric)`
      await this.db`
        INSERT INTO stock_movements (product_id, movement_type, quantity, note, created_by)
        VALUES (${item.product_id}, 'in', ${item.quantity}, ${'Réception BC #' + poId.slice(-8).toUpperCase()}, ${userId})
      `
    }
  }

  async getLowStockProducts() {
    return this.db`
      SELECT id, name, stock_quantity, low_stock_threshold, unit
      FROM products
      WHERE active = true AND stock_quantity <= low_stock_threshold
      ORDER BY stock_quantity ASC
    `
  }

  async getExpiringLots(withinDays = 7) {
    const cutoff = new Date()
    cutoff.setDate(cutoff.getDate() + withinDays)
    return this.db`
      SELECT id, lot_code, animal_type, expiry_date, status
      FROM meat_lots
      WHERE status = 'active' AND expiry_date IS NOT NULL AND expiry_date <= ${cutoff.toISOString().slice(0, 10)}
    `
  }
}
