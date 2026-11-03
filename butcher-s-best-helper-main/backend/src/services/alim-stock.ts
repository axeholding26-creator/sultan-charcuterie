import { Errors } from '../lib/errors.js'

// Stock alimentation — toujours exprimé dans l'unité de vente du produit (base_unit : bouteille, pièce, kg…).
// Les conditionnements (carton, palette) ne sont que des multiplicateurs :
//   1 carton  = units_per_carton unités
//   1 palette = cartons_per_pallet cartons
//
// Le contrôle (refus du stock négatif, déduction à la vente) ne s'applique qu'aux produits
// dont le suivi est activé (track_stock). Les autres gardent le comportement historique.

export type Packaging = { units_per_carton: number | null; cartons_per_pallet: number | null }
export type MovementType = 'entry' | 'entry_reversal' | 'sale' | 'sale_reversal' | 'inventory' | 'adjustment' | 'loss'

const round3 = (n: number) => Math.round(n * 1000) / 1000

// Nombre d'unités de vente contenues dans 1 « unit » (palette, carton, ou unité de base).
// `strict` : erreur si le conditionnement demandé n'est pas configuré sur le produit.
export function unitFactor(p: Packaging, unit: string | null | undefined, strict = false): number {
  const u = (unit ?? '').trim().toLowerCase()
  if (u === 'palette' || u === 'palettes') {
    if (p.units_per_carton && p.cartons_per_pallet) return p.units_per_carton * p.cartons_per_pallet
    if (strict) throw Errors.badRequest('Conditionnement palette non configuré pour ce produit (cartons par palette / unités par carton)')
    return 1
  }
  if (u === 'carton' || u === 'cartons') {
    if (p.units_per_carton) return p.units_per_carton
    if (strict) throw Errors.badRequest('Conditionnement carton non configuré pour ce produit (unités par carton)')
    return 1
  }
  return 1
}

export function toBaseUnits(p: Packaging, qty: { pallets?: number; cartons?: number; units?: number }): number {
  return round3(
    (qty.pallets ?? 0) * unitFactor(p, 'palette', (qty.pallets ?? 0) > 0) +
    (qty.cartons ?? 0) * unitFactor(p, 'carton', (qty.cartons ?? 0) > 0) +
    (qty.units ?? 0),
  )
}

// Décompose une quantité en palettes / cartons / unités (affichage).
export function breakdown(p: Packaging, total: number): { pallets: number; cartons: number; units: number } {
  let rest = round3(Math.max(0, total))
  const perPallet = p.units_per_carton && p.cartons_per_pallet ? p.units_per_carton * p.cartons_per_pallet : 0
  const pallets = perPallet ? Math.floor(rest / perPallet) : 0
  rest = round3(rest - pallets * perPallet)
  const cartons = p.units_per_carton ? Math.floor(rest / p.units_per_carton) : 0
  rest = round3(rest - cartons * (p.units_per_carton ?? 0))
  return { pallets, cartons, units: rest }
}

type MoveInput = {
  productId: string
  delta: number            // signé, en unités de base
  type: MovementType
  saleId?: string | null
  entryId?: string | null
  note?: string | null
  userId?: string | null
}

export class AlimStockService {
  constructor(private tx: any) {}

  // Applique un mouvement de stock (ligne verrouillée → pas de double vente concurrente).
  async move(m: MoveInput): Promise<{ stock_after: number; tracked: boolean }> {
    const [p] = await this.tx`
      SELECT id, name, stock_quantity, track_stock, base_unit
      FROM alimentation_products WHERE id = ${m.productId} FOR UPDATE
    `
    if (!p) throw Errors.notFound('Produit alimentation')
    const current = Number(p.stock_quantity)
    let next = round3(current + m.delta)

    if (next < 0) {
      if (p.track_stock) {
        throw Errors.badRequest(
          `Stock insuffisant pour « ${p.name} » : ${current} ${p.base_unit} disponible(s), ${round3(-m.delta)} demandé(s)`,
        )
      }
      next = 0 // comportement historique des produits non suivis
    }

    await this.tx`UPDATE alimentation_products SET stock_quantity = ${next}, updated_at = NOW() WHERE id = ${m.productId}`
    await this.tx`
      INSERT INTO alimentation_stock_movements
        (product_id, movement_type, quantity, stock_after, sale_id, entry_id, note, created_by, created_at)
      VALUES (${m.productId}, ${m.type}, ${round3(next - current)}, ${next},
              ${m.saleId ?? null}, ${m.entryId ?? null}, ${m.note ?? null}, ${m.userId ?? null}, clock_timestamp())
    `
    return { stock_after: next, tracked: !!p.track_stock }
  }

  // Ramène le stock à une quantité comptée (inventaire).
  async setCounted(productId: string, counted: number, note: string | null, userId: string | null) {
    if (counted < 0) throw Errors.badRequest('La quantité comptée ne peut pas être négative')
    const [p] = await this.tx`SELECT stock_quantity FROM alimentation_products WHERE id = ${productId} FOR UPDATE`
    if (!p) throw Errors.notFound('Produit alimentation')
    return this.move({ productId, delta: round3(counted - Number(p.stock_quantity)), type: 'inventory', note, userId })
  }

  // Déduit les articles d'une vente (produits suivis uniquement).
  async deductSale(items: Array<{ alimentation_product_id: string | null; quantity: number }>, saleId: string, userId: string | null) {
    for (const [productId, qty] of aggregate(items)) {
      if (!(await this.isTracked(productId))) continue
      await this.move({ productId, delta: -qty, type: 'sale', saleId, userId })
    }
  }

  // Réintègre les articles d'une vente (annulation / avant modification).
  async restoreSale(items: Array<{ alimentation_product_id: string | null; quantity: number }>, saleId: string, userId: string | null, note: string) {
    for (const [productId, qty] of aggregate(items)) {
      if (!(await this.isTracked(productId))) continue
      await this.move({ productId, delta: qty, type: 'sale_reversal', saleId, note, userId })
    }
  }

  private async isTracked(productId: string): Promise<boolean> {
    const [p] = await this.tx`SELECT track_stock FROM alimentation_products WHERE id = ${productId}`
    return !!p?.track_stock
  }
}

function aggregate(items: Array<{ alimentation_product_id: string | null; quantity: number }>): Map<string, number> {
  const m = new Map<string, number>()
  for (const i of items) {
    if (!i.alimentation_product_id) continue
    m.set(i.alimentation_product_id, round3((m.get(i.alimentation_product_id) ?? 0) + Number(i.quantity)))
  }
  return m
}
