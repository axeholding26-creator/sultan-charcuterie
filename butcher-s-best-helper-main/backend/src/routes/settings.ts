import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import bcrypt from 'bcryptjs'
import type { AppContext } from '../types/index.js'
import { UpdateSettingsSchema } from '../schemas/index.js'
import { Errors } from '../lib/errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

const CreateUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6, 'Minimum 6 caractères'),
  full_name: z.string().optional(),
  role: z.enum(['admin', 'manager', 'employee', 'shawarma']),
})

const UpdateUserSchema = z.object({
  email: z.string().email().optional(),
  full_name: z.string().optional(),
  role: z.enum(['admin', 'manager', 'employee', 'shawarma']).optional(),
})

export const settingsRoutes = new Hono<AppContext>()
settingsRoutes.use('*', requireAuth)

// ── GET /settings ─────────────────────────────────────────────────────────
settingsRoutes.get('/', async (c) => {
  const db = c.get('db')
  const [data] = await db`SELECT * FROM shop_settings LIMIT 1`
  if (!data) throw Errors.notFound('Paramètres boutique')
  return c.json(data)
})

// ── PUT /settings ─────────────────────────────────────────────────────────
settingsRoutes.put('/', requireRole('admin'), zValidator('json', UpdateSettingsSchema), async (c) => {
  const db = c.get('db')
  const body = c.req.valid('json')
  const [existing] = await db`SELECT id FROM shop_settings LIMIT 1`
  if (!existing) throw Errors.notFound('Paramètres boutique')
  const [data] = await db`UPDATE shop_settings SET ${db(body)} WHERE id = ${existing.id} RETURNING *`
  return c.json(data)
})

// ── GET /settings/users ───────────────────────────────────────────────────
settingsRoutes.get('/users', requireRole('admin'), async (c) => {
  const db = c.get('db')
  const users = await db`
    SELECT u.id, u.email, u.full_name, u.created_at, ur.role
    FROM users u
    LEFT JOIN user_roles ur ON ur.user_id = u.id
    ORDER BY u.created_at ASC
  `
  return c.json(users)
})

// ── POST /settings/users ──────────────────────────────────────────────────
settingsRoutes.post('/users', requireRole('admin'), zValidator('json', CreateUserSchema), async (c) => {
  const db = c.get('db')
  const { email, password, full_name, role } = c.req.valid('json')

  const [existing] = await db`SELECT id FROM users WHERE email = ${email}`
  if (existing) throw Errors.conflict('Cet email est déjà utilisé')

  const hash = await bcrypt.hash(password, 10)
  const [user] = await db`
    INSERT INTO users (email, password_hash, full_name)
    VALUES (${email}, ${hash}, ${full_name ?? null})
    RETURNING id, email, full_name, created_at
  `
  await db`INSERT INTO user_roles (user_id, role) VALUES (${user.id}, ${role})`
  return c.json({ ...user, role }, 201)
})

// ── PUT /settings/users/:id ───────────────────────────────────────────────
settingsRoutes.put('/users/:id', requireRole('admin'), zValidator('json', UpdateUserSchema), async (c) => {
  const db = c.get('db')
  const { email, full_name, role } = c.req.valid('json')
  const id = c.req.param('id')

  if (email !== undefined) {
    const [conflict] = await db`SELECT id FROM users WHERE email = ${email} AND id != ${id}`
    if (conflict) throw Errors.conflict('Cet email est déjà utilisé par un autre compte')
    await db`UPDATE users SET email = ${email} WHERE id = ${id}`
  }
  if (full_name !== undefined) {
    await db`UPDATE users SET full_name = ${full_name} WHERE id = ${id}`
  }
  if (role !== undefined) {
    await db`DELETE FROM user_roles WHERE user_id = ${id}`
    await db`INSERT INTO user_roles (user_id, role) VALUES (${id}, ${role})`
  }

  const [user] = await db`
    SELECT u.id, u.email, u.full_name, u.created_at, ur.role
    FROM users u
    LEFT JOIN user_roles ur ON ur.user_id = u.id
    WHERE u.id = ${id}
  `
  if (!user) throw Errors.notFound('Utilisateur')
  return c.json(user)
})

// ── PUT /settings/users/:id/password ─────────────────────────────────────
settingsRoutes.put('/users/:id/password', requireRole('admin'), zValidator('json', z.object({
  new_password: z.string().min(6, 'Minimum 6 caractères'),
})), async (c) => {
  const db = c.get('db')
  const { new_password } = c.req.valid('json')
  const id = c.req.param('id')
  const hash = await bcrypt.hash(new_password, 10)
  const [user] = await db`UPDATE users SET password_hash = ${hash} WHERE id = ${id} RETURNING id`
  if (!user) throw Errors.notFound('Utilisateur')
  return c.json({ success: true })
})

// ── DELETE /settings/users/:id ────────────────────────────────────────────
settingsRoutes.delete('/users/:id', requireRole('admin'), async (c) => {
  const db = c.get('db')
  const id = c.req.param('id')
  const me = c.get('user')
  if (me.id === id) throw Errors.badRequest('Impossible de supprimer votre propre compte')
  const [deleted] = await db`DELETE FROM users WHERE id = ${id} RETURNING id`
  if (!deleted) throw Errors.notFound('Utilisateur')
  return c.json({ success: true })
})
