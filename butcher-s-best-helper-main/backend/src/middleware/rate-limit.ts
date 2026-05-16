import type { MiddlewareHandler } from 'hono'
import type { AppContext } from '../types/index.js'
import { Errors } from '../lib/errors.js'

// In-memory rate limiter (remplace Cloudflare KV)
const store = new Map<string, { count: number; resetAt: number }>()

function rateLimit(maxRequests: number, windowMs: number): MiddlewareHandler<AppContext> {
  return async (c, next) => {
    const ip = c.req.header('x-forwarded-for') ?? c.req.header('cf-connecting-ip') ?? 'local'
    const key = `${ip}:${c.req.path}`
    const now = Date.now()

    const entry = store.get(key)
    if (!entry || entry.resetAt < now) {
      store.set(key, { count: 1, resetAt: now + windowMs })
    } else {
      entry.count++
      if (entry.count > maxRequests) {
        c.header('X-RateLimit-Limit', String(maxRequests))
        c.header('X-RateLimit-Remaining', '0')
        throw Errors.rateLimited()
      }
    }

    const current = store.get(key)!
    c.header('X-RateLimit-Limit', String(maxRequests))
    c.header('X-RateLimit-Remaining', String(Math.max(0, maxRequests - current.count)))
    await next()
  }
}

export const loginRateLimit = rateLimit(10, 15 * 60 * 1000)
export const whatsappRateLimit = rateLimit(30, 60 * 1000)

// Nettoyage périodique des entrées expirées
setInterval(() => {
  const now = Date.now()
  for (const [key, entry] of store) {
    if (entry.resetAt < now) store.delete(key)
  }
}, 5 * 60 * 1000)
