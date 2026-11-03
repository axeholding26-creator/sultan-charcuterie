import type { MiddlewareHandler } from 'hono'
import jwt from 'jsonwebtoken'
import type { AppContext, AuthUser } from '../types/index.js'
import { sql } from '../lib/db.js'
import { Errors } from '../lib/errors.js'

interface JwtPayload {
  userId: string
  email: string
  role: AuthUser['role']
}

export const requireAuth: MiddlewareHandler<AppContext> = async (c, next) => {
  const authorization = c.req.header('Authorization')
  if (!authorization?.startsWith('Bearer ')) throw Errors.unauthorized()

  const token = authorization.slice(7)

  let payload: JwtPayload
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET!) as JwtPayload
  } catch {
    throw Errors.unauthorized('Token invalide ou expiré')
  }

  const user: AuthUser = {
    id: payload.userId,
    email: payload.email,
    role: payload.role,
  }

  c.set('user', user)
  // Une connexion déjà fournie (tests d'intégration en transaction annulée) est conservée
  if (!c.get('db')) c.set('db', sql)
  c.set('requestId', crypto.randomUUID())

  await next()
}

export const requireRole =
  (...roles: AuthUser['role'][]): MiddlewareHandler<AppContext> =>
  async (c, next) => {
    const user = c.get('user')
    if (!user) throw Errors.unauthorized()
    if (!roles.includes(user.role)) throw Errors.forbidden()
    await next()
  }
