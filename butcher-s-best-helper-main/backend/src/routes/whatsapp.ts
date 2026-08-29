import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import type { AppContext } from '../types/index.js'
import { SendWhatsAppSchema, BroadcastWhatsAppSchema, PaginationSchema, UuidSchema } from '../schemas/index.js'
import { WhatsAppService } from '../services/whatsapp.js'
import { Errors } from '../lib/errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import { whatsappRateLimit } from '../middleware/rate-limit.js'

export const whatsappRoutes = new Hono<AppContext>()
whatsappRoutes.use('*', requireAuth)
whatsappRoutes.use('*', whatsappRateLimit)

// ── GET /whatsapp/messages ────────────────────────────────────────────────
whatsappRoutes.get('/messages', zValidator('query', PaginationSchema), async (c) => {
  const db = c.get('db')
  const { page, limit } = c.req.valid('query')
  const offset = (page - 1) * limit

  const rows = await db`
    SELECT wm.*,
      json_build_object('id', cu.id, 'full_name', cu.full_name, 'phone', cu.phone) AS customers,
      COUNT(*) OVER() AS _total
    FROM whatsapp_messages wm
    LEFT JOIN customers cu ON cu.id = wm.customer_id
    ORDER BY wm.created_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `

  const total = rows.length > 0 ? Number(rows[0]._total) : 0
  const data = rows.map(({ _total: _, ...r }) => r)
  return c.json({ data, meta: { total, page, limit, pages: Math.ceil(total / limit) } })
})

// ── GET /whatsapp/campaigns ───────────────────────────────────────────────
whatsappRoutes.get('/campaigns', async (c) => {
  const db = c.get('db')
  const data = await db`SELECT * FROM whatsapp_campaigns ORDER BY created_at DESC`
  return c.json(data)
})

// ── POST /whatsapp/send ───────────────────────────────────────────────────
whatsappRoutes.post('/send', requireRole('admin', 'manager'), zValidator('json', SendWhatsAppSchema), async (c) => {
  const db = c.get('db')
  const { customer_id, message, campaign_id } = c.req.valid('json')

  const [customer] = await db`SELECT id, full_name, phone, whatsapp, loyalty_points FROM customers WHERE id = ${customer_id}`
  if (!customer) throw Errors.notFound('Client')

  const phone = (customer.whatsapp ?? customer.phone) as string
  const wa = new WhatsAppService()
  const personalized = wa.personalize(message, customer as any)
  const fallbackUrl = WhatsAppService.waLink(phone, personalized)

  let waMessageId: string | null = null
  let status: 'sent' | 'failed' = 'failed'

  if (wa.isConfigured()) {
    const result = await wa.sendText(phone, personalized)
    waMessageId = result.messageId
    status = result.success ? 'sent' : 'failed'
  }

  await db`
    INSERT INTO whatsapp_messages (customer_id, campaign_id, message, status, sent_at)
    VALUES (${customer_id}, ${campaign_id ?? null}, ${personalized}, ${status}, ${status === 'sent' ? new Date().toISOString() : null})
  `

  return c.json({ success: status === 'sent', wa_message_id: waMessageId, fallback_url: wa.isConfigured() ? null : fallbackUrl, status })
})

// ── POST /whatsapp/broadcast ──────────────────────────────────────────────
whatsappRoutes.post('/broadcast', requireRole('admin', 'manager'), zValidator('json', BroadcastWhatsAppSchema), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const { campaign_name, message_template, segment } = c.req.valid('json')

  const [campaign] = await db`
    INSERT INTO whatsapp_campaigns (name, message_template, segment, created_by)
    VALUES (${campaign_name}, ${message_template}, ${segment}, ${user.id})
    RETURNING *
  `

  const today = new Date()
  const segFilters = []
  segFilters.push(db`phone IS NOT NULL`)
  if (segment === 'vip') segFilters.push(db`total_spent >= 50000`)
  else if (segment === 'inactive_30d') {
    const cutoff = new Date(today); cutoff.setDate(cutoff.getDate() - 30)
    segFilters.push(db`last_visit_at < ${cutoff.toISOString()}`)
  } else if (segment === 'birthday') {
    const mm = String(today.getMonth() + 1).padStart(2, '0')
    segFilters.push(db`TO_CHAR(birthday, 'MM') = ${mm}`)
  } else if (segment === 'high_points') {
    segFilters.push(db`loyalty_points >= 100`)
  }

  const customers = await db`
    SELECT id, full_name, phone, whatsapp, loyalty_points
    FROM customers
    WHERE ${segFilters.reduce((a, b) => db`${a} AND ${b}`)}
  `

  const wa = new WhatsAppService()
  let sent = 0, failed = 0

  for (const customer of customers) {
    const phone = ((customer as any).whatsapp ?? (customer as any).phone) as string
    const msg = wa.personalize(message_template, customer as any)
    let status: 'sent' | 'failed' = 'failed'

    if (wa.isConfigured()) {
      const result = await wa.sendText(phone, msg)
      if (result.success) { sent++; status = 'sent' } else { failed++ }
    } else { failed++ }

    await db`
      INSERT INTO whatsapp_messages (customer_id, campaign_id, message, status, sent_at)
      VALUES (${(customer as any).id}, ${(campaign as any).id}, ${msg}, ${status}, ${status === 'sent' ? new Date().toISOString() : null})
    `
  }

  return c.json({ campaign_id: (campaign as any).id, targeted: customers.length, sent, failed, wa_configured: wa.isConfigured() })
})

// ── GET /whatsapp/webhook ─────────────────────────────────────────────────
whatsappRoutes.get('/webhook', async (c) => {
  const mode = c.req.query('hub.mode')
  const token = c.req.query('hub.verify_token')
  const challenge = c.req.query('hub.challenge')
  if (mode === 'subscribe' && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    return new Response(challenge ?? '', { status: 200 })
  }
  return c.json({ error: 'Verification failed' }, 403)
})

// ── POST /whatsapp/webhook ────────────────────────────────────────────────
whatsappRoutes.post('/webhook', async (c) => {
  const body = await c.req.json()
  // Log only metadata to avoid storing sensitive data
  console.log('[WA Webhook] Entry:', {
    entry_count: (body.entry as any[])?.length,
    change_type: (body.entry?.[0]?.changes?.[0]?.field),
    timestamp: (body.entry?.[0]?.time)
  })
  return c.json({ status: 'received' })
})

// ── POST /whatsapp/campaigns (créer) ──────────────────────────────────────
whatsappRoutes.post('/campaigns', requireRole('admin', 'manager'), zValidator('json', z.object({
  name: z.string().min(1).max(100),
  message_template: z.string().min(1).max(4096),
  segment: z.enum(['all', 'vip', 'inactive_30d', 'birthday', 'high_points']),
})), async (c) => {
  const db = c.get('db')
  const user = c.get('user')
  const body = c.req.valid('json')

  const [campaign] = await db`
    INSERT INTO whatsapp_campaigns (name, message_template, segment, created_by)
    VALUES (${body.name}, ${body.message_template}, ${body.segment}, ${user.id})
    RETURNING *
  `
  return c.json(campaign, 201)
})

// ── PUT /whatsapp/campaigns/:id (éditer) ──────────────────────────────────
whatsappRoutes.put('/campaigns/:id', requireRole('admin', 'manager'), zValidator('param', z.object({ id: UuidSchema })), zValidator('json', z.object({
  name: z.string().min(1).max(100).optional(),
  message_template: z.string().min(1).max(4096).optional(),
  segment: z.enum(['all', 'vip', 'inactive_30d', 'birthday', 'high_points']).optional(),
})), async (c) => {
  const db = c.get('db')
  const { id } = c.req.valid('param')
  const body = c.req.valid('json')

  const [existing] = await db`SELECT id FROM whatsapp_campaigns WHERE id = ${id}`
  if (!existing) throw Errors.notFound('Campagne WhatsApp')

  const [campaign] = await db`
    UPDATE whatsapp_campaigns
    SET
      name = COALESCE(${body.name ?? null}, name),
      message_template = COALESCE(${body.message_template ?? null}, message_template),
      segment = COALESCE(${body.segment ?? null}, segment)
    WHERE id = ${id}
    RETURNING *
  `
  return c.json(campaign)
})

// ── DELETE /whatsapp/campaigns/:id (supprimer) ────────────────────────────
whatsappRoutes.delete('/campaigns/:id', requireRole('admin', 'manager'), zValidator('param', z.object({ id: UuidSchema })), async (c) => {
  const db = c.get('db')
  const { id } = c.req.valid('param')

  const [existing] = await db`SELECT id FROM whatsapp_campaigns WHERE id = ${id}`
  if (!existing) throw Errors.notFound('Campagne WhatsApp')

  await db`DELETE FROM whatsapp_campaigns WHERE id = ${id}`
  return c.json({ success: true })
})
