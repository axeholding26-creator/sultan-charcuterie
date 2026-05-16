import type { Sql } from '../lib/db.js'
import type { ShopSettings } from '../types/index.js'
import { Errors } from '../lib/errors.js'

export class LoyaltyService {
  constructor(
    private db: Sql,
    private settings: ShopSettings,
  ) {}

  calculatePointsEarned(totalPaid: number): number {
    if (totalPaid <= 0) return 0
    const { loyalty_unit_amount, loyalty_points_per_unit } = this.settings
    return Math.floor(totalPaid / loyalty_unit_amount) * loyalty_points_per_unit
  }

  calculatePointsValue(points: number): number {
    return points * this.settings.loyalty_point_value
  }

  async getCustomerPoints(customerId: string): Promise<number> {
    const [row] = await this.db`SELECT loyalty_points FROM customers WHERE id = ${customerId}`
    return (row?.loyalty_points as number) ?? 0
  }

  async awardPoints(customerId: string, saleId: string, points: number, reason = 'Achat', note?: string): Promise<void> {
    if (points <= 0) return
    await this.db`SELECT increment_loyalty_points(${customerId}::uuid, ${points}::integer)`
    await this.db`
      INSERT INTO loyalty_transactions (customer_id, sale_id, points, reason, note)
      VALUES (${customerId}, ${saleId}, ${points}, ${reason}, ${note ?? null})
    `
  }

  async redeemPoints(customerId: string, points: number): Promise<void> {
    if (points <= 0) return
    const current = await this.getCustomerPoints(customerId)
    if (current < points) throw Errors.insufficientPoints()
    await this.db`SELECT decrement_loyalty_points(${customerId}::uuid, ${points}::integer)`
  }

  async manualAdjust(customerId: string, points: number, reason: string, note?: string): Promise<void> {
    if (points < 0) {
      const current = await this.getCustomerPoints(customerId)
      if (current < Math.abs(points)) throw Errors.insufficientPoints()
      await this.db`SELECT decrement_loyalty_points(${customerId}::uuid, ${Math.abs(points)}::integer)`
    } else {
      await this.db`SELECT increment_loyalty_points(${customerId}::uuid, ${points}::integer)`
    }

    await this.db`
      INSERT INTO loyalty_transactions (customer_id, sale_id, points, reason, note)
      VALUES (${customerId}, NULL, ${points}, ${reason}, ${note ?? null})
    `
  }
}
