import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Env } from '../types/index.js'

export function createSupabaseAdminClient(env: Env): SupabaseClient {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: { 'x-application-name': 'butchers-best-helper-api' },
    },
  })
}

// Vérifie un JWT Supabase et retourne l'utilisateur via l'API Auth Admin
export async function verifySupabaseToken(
  token: string,
  env: Env,
): Promise<{ userId: string; email: string } | null> {
  try {
    const supabase = createSupabaseAdminClient(env)
    const { data, error } = await supabase.auth.getUser(token)
    if (error || !data.user) return null
    return { userId: data.user.id, email: data.user.email ?? '' }
  } catch {
    return null
  }
}
