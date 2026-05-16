import { Hono } from 'hono'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import type { AppContext } from '../types/index.js'
import { sql } from '../lib/db.js'
import { Errors } from '../lib/errors.js'
import { requireAuth } from '../middleware/auth.js'
import { loginRateLimit } from '../middleware/rate-limit.js'

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

export const authRoutes = new Hono<AppContext>()

// ── POST /auth/login ──────────────────────────────────────────────────────
authRoutes.post('/login', loginRateLimit, zValidator('json', LoginSchema), async (c) => {
  const { email, password } = c.req.valid('json')

  const [user] = await sql`
    SELECT u.id, u.email, u.full_name, u.password_hash, ur.role
    FROM users u
    LEFT JOIN user_roles ur ON ur.user_id = u.id
    WHERE u.email = ${email}
    LIMIT 1
  `

  if (!user) throw Errors.unauthorized('Email ou mot de passe incorrect')

  const valid = await bcrypt.compare(password, user.password_hash as string)
  if (!valid) throw Errors.unauthorized('Email ou mot de passe incorrect')

  const role = (user.role as string) ?? 'employee'
  const token = jwt.sign(
    { userId: user.id, email: user.email, role },
    process.env.JWT_SECRET!,
    { expiresIn: '24h' },
  )

  return c.json({
    access_token: token,
    expires_in: 86400,
    user: { id: user.id, email: user.email, full_name: user.full_name, role },
  })
})

// ── GET /auth/me ──────────────────────────────────────────────────────────
authRoutes.get('/me', requireAuth, async (c) => {
  const user = c.get('user')

  const [profile] = await sql`
    SELECT id, email, full_name, created_at FROM users WHERE id = ${user.id}
  `

  return c.json({ ...user, profile })
})

// ── POST /auth/logout ─────────────────────────────────────────────────────
authRoutes.post('/logout', requireAuth, async (c) => {
  // Avec JWT stateless, le logout est géré côté client (suppression du token)
  return c.json({ success: true })
})

// ── PUT /auth/password ─ Changement de mot de passe ──────────────────────
authRoutes.put(
  '/password',
  requireAuth,
  zValidator('json', z.object({
    current_password: z.string().min(1),
    new_password: z.string().min(8),
  })),
  async (c) => {
    const user = c.get('user')
    const { current_password, new_password } = c.req.valid('json')

    const [row] = await sql`SELECT password_hash FROM users WHERE id = ${user.id}`
    if (!row) throw Errors.notFound('Utilisateur')

    const valid = await bcrypt.compare(current_password, row.password_hash as string)
    if (!valid) throw Errors.unauthorized('Mot de passe actuel incorrect')

    const hash = await bcrypt.hash(new_password, 10)
    await sql`UPDATE users SET password_hash = ${hash} WHERE id = ${user.id}`

    return c.json({ success: true, message: 'Mot de passe mis à jour' })
  },
)
