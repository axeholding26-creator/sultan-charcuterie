const API_BASE = import.meta.env.VITE_API_URL ? `${import.meta.env.VITE_API_URL}/api/v1` : '/api/v1'

export interface AuthUser {
  id: string
  email: string
  full_name: string | null
  role: 'admin' | 'manager' | 'employee' | 'shawarma'
}

function getToken(): string | null {
  return localStorage.getItem('auth_token')
}

export function getStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem('auth_user')
    return raw ? (JSON.parse(raw) as AuthUser) : null
  } catch {
    return null
  }
}

export function setAuth(token: string, user: AuthUser): void {
  localStorage.setItem('auth_token', token)
  localStorage.setItem('auth_user', JSON.stringify(user))
  window.dispatchEvent(new Event('auth-changed'))
}

export function clearAuth(): void {
  localStorage.removeItem('auth_token')
  localStorage.removeItem('auth_user')
  window.dispatchEvent(new Event('auth-changed'))
}

async function apiFetch<T = unknown>(path: string, options?: RequestInit): Promise<T> {
  const token = getToken()
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options?.headers ?? {}),
    },
  })

  if (res.status === 401) {
    clearAuth()
    window.location.href = '/login'
    throw new Error('Session expirée')
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as Record<string, unknown>
    let msg: string
    if (typeof body.error === 'string') {
      msg = body.error
    } else if (body.error && typeof body.error === 'object') {
      const issues = (body.error as { issues?: Array<{ message: string; path?: (string | number)[] }> }).issues
      msg = issues?.length
        ? issues.map((i) => (i.path?.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join(', ')
        : `Erreur de validation (${res.status})`
    } else {
      msg = `HTTP ${res.status}`
    }
    throw new Error(msg)
  }

  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

function qs(params?: Record<string, unknown>): string {
  if (!params) return ''
  const filtered = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
  if (!filtered.length) return ''
  return '?' + new URLSearchParams(filtered.map(([k, v]) => [k, String(v)])).toString()
}

// ── Auth ──────────────────────────────────────────────────────────────────
export const auth = {
  login: (email: string, password: string) =>
    apiFetch<{ access_token: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  me: () => apiFetch<AuthUser & { profile: AuthUser }>('/auth/me'),
  logout: () => apiFetch('/auth/logout', { method: 'POST' }).finally(clearAuth),
  changePassword: (current_password: string, new_password: string) =>
    apiFetch('/auth/password', { method: 'PUT', body: JSON.stringify({ current_password, new_password }) }),
}

// ── Produits ──────────────────────────────────────────────────────────────
export const products = {
  list: (params?: Record<string, unknown>) => apiFetch<{ data: unknown[]; meta: PaginatedMeta }>(`/products${qs(params)}`),
  categories: () => apiFetch<string[]>('/products/categories'),
  get: (id: string) => apiFetch(`/products/${id}`),
  create: (data: unknown) => apiFetch('/products', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: unknown) => apiFetch(`/products/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => apiFetch(`/products/${id}`, { method: 'DELETE' }),
}

// ── Clients ───────────────────────────────────────────────────────────────
export const customers = {
  list: (params?: Record<string, unknown>) => apiFetch<{ data: unknown[]; meta: PaginatedMeta }>(`/customers${qs(params)}`),
  get: (id: string) => apiFetch(`/customers/${id}`),
  create: (data: unknown) => apiFetch('/customers', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: unknown) => apiFetch(`/customers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => apiFetch(`/customers/${id}`, { method: 'DELETE' }),
  loyalty: (id: string, params?: Record<string, unknown>) => apiFetch(`/customers/${id}/loyalty${qs(params)}`),
  adjustLoyalty: (id: string, data: unknown) =>
    apiFetch(`/customers/${id}/loyalty/adjust`, { method: 'POST', body: JSON.stringify(data) }),
  sales: (id: string, params?: Record<string, unknown>) => apiFetch(`/customers/${id}/sales${qs(params)}`),
}

// ── Ventes ────────────────────────────────────────────────────────────────
export const sales = {
  list: (params?: Record<string, unknown>) => apiFetch<{ data: unknown[]; meta: PaginatedMeta }>(`/sales${qs(params)}`),
  get: (id: string) => apiFetch(`/sales/${id}`),
  create: (data: unknown) => apiFetch('/sales', { method: 'POST', body: JSON.stringify(data) }),
  delete: (id: string) => apiFetch(`/sales/${id}`, { method: 'DELETE' }),
  dailySummary: (date?: string) => apiFetch(`/sales/summary/daily${date ? `?date=${date}` : ''}`),
}

// ── Fournisseurs ──────────────────────────────────────────────────────────
export const suppliers = {
  list: (params?: Record<string, unknown>) => apiFetch<{ data: unknown[]; meta: PaginatedMeta }>(`/suppliers${qs(params)}`),
  get: (id: string) => apiFetch(`/suppliers/${id}`),
  create: (data: unknown) => apiFetch('/suppliers', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: unknown) => apiFetch(`/suppliers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => apiFetch(`/suppliers/${id}`, { method: 'DELETE' }),
  expiringCerts: () => apiFetch('/suppliers/expiring-certs'),
}

// ── Stock ─────────────────────────────────────────────────────────────────
export const stock = {
  movements: (params?: Record<string, unknown>) => apiFetch(`/stock/movements${qs(params)}`),
  overview: () => apiFetch('/stock/overview'),
  adjust: (data: unknown) => apiFetch('/stock/adjustment', { method: 'POST', body: JSON.stringify(data) }),
}

// ── Lots ──────────────────────────────────────────────────────────────────
export const lots = {
  list: (params?: Record<string, unknown>) => apiFetch<{ data: unknown[]; meta: PaginatedMeta }>(`/lots${qs(params)}`),
  get: (id: string) => apiFetch(`/lots/${id}`),
  expiring: (days?: number) => apiFetch(`/lots/expiring${days ? `?days=${days}` : ''}`),
  create: (data: unknown) => apiFetch('/lots', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: unknown) => apiFetch(`/lots/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  addCutting: (id: string, data: unknown) => apiFetch(`/lots/${id}/cuttings`, { method: 'POST', body: JSON.stringify(data) }),
}

// ── Bons de commande ──────────────────────────────────────────────────────
export const purchaseOrders = {
  list: (params?: Record<string, unknown>) => apiFetch<{ data: unknown[]; meta: PaginatedMeta }>(`/purchase-orders${qs(params)}`),
  get: (id: string) => apiFetch(`/purchase-orders/${id}`),
  create: (data: unknown) => apiFetch('/purchase-orders', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: unknown) => apiFetch(`/purchase-orders/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  receive: (id: string, data: unknown) => apiFetch(`/purchase-orders/${id}/receive`, { method: 'POST', body: JSON.stringify(data) }),
}

// ── Commandes événementielles ─────────────────────────────────────────────
export const customerOrders = {
  list: (params?: Record<string, unknown>) => apiFetch<{ data: unknown[]; meta: PaginatedMeta }>(`/customer-orders${qs(params)}`),
  get: (id: string) => apiFetch(`/customer-orders/${id}`),
  upcoming: () => apiFetch('/customer-orders/upcoming'),
  create: (data: unknown) => apiFetch('/customer-orders', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: unknown) => apiFetch(`/customer-orders/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => apiFetch(`/customer-orders/${id}`, { method: 'DELETE' }),
}

// ── Rapports ──────────────────────────────────────────────────────────────
export const reports = {
  dashboard: () => apiFetch('/reports/dashboard'),
  sales: (params?: Record<string, unknown>) => apiFetch(`/reports/sales${qs(params)}`),
  stockValue: () => apiFetch('/reports/stock-value'),
  exportCsv: (params?: Record<string, unknown>) =>
    fetch(`${API_BASE}/reports/export/csv${qs(params)}`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    }),
}

// ── Paramètres ────────────────────────────────────────────────────────────
export const settings = {
  get: () => apiFetch('/settings'),
  update: (data: unknown) => apiFetch('/settings', { method: 'PUT', body: JSON.stringify(data) }),
  users: () => apiFetch('/settings/users'),
  createUser: (data: unknown) => apiFetch('/settings/users', { method: 'POST', body: JSON.stringify(data) }),
  updateUser: (id: string, data: unknown) => apiFetch(`/settings/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  resetPassword: (id: string, new_password: string) => apiFetch(`/settings/users/${id}/password`, { method: 'PUT', body: JSON.stringify({ new_password }) }),
  deleteUser: (id: string) => apiFetch(`/settings/users/${id}`, { method: 'DELETE' }),
}

// ── WhatsApp ──────────────────────────────────────────────────────────────
export const whatsapp = {
  messages: (params?: Record<string, unknown>) => apiFetch(`/whatsapp/messages${qs(params)}`),
  campaigns: () => apiFetch('/whatsapp/campaigns'),
  send: (data: unknown) => apiFetch('/whatsapp/send', { method: 'POST', body: JSON.stringify(data) }),
  broadcast: (data: unknown) => apiFetch('/whatsapp/broadcast', { method: 'POST', body: JSON.stringify(data) }),
}

export interface PaginatedMeta {
  total: number
  page: number
  limit: number
  pages: number
}

// ── Commandes gérant ──────────────────────────────────────────────────────
export const shopOrders = {
  list: (status?: string) => apiFetch<unknown[]>(`/shop-orders${status ? `?status=${status}` : ''}`),
  create: (data: unknown) => apiFetch('/shop-orders', { method: 'POST', body: JSON.stringify(data) }),
  delete: (id: string) => apiFetch(`/shop-orders/${id}`, { method: 'DELETE' }),
  checkout: (id: string, payment_method?: string) =>
    apiFetch(`/shop-orders/${id}/checkout`, { method: 'POST', body: JSON.stringify({ payment_method }) }),
  // Alias pour compatibilité
  customers: { list: (params?: Record<string, unknown>) => apiFetch<{ data: unknown[] }>(`/customers${qs(params)}`) },
}

// ── Shawarma ──────────────────────────────────────────────────────────────
export const shawarma = {
  menu: () => apiFetch('/shawarma/menu'),
  createMenuItem: (data: unknown) => apiFetch('/shawarma/menu', { method: 'POST', body: JSON.stringify(data) }),
  updateMenuItem: (id: string, data: unknown) => apiFetch(`/shawarma/menu/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteMenuItem: (id: string) => apiFetch(`/shawarma/menu/${id}`, { method: 'DELETE' }),
  orders: (date?: string) => apiFetch(`/shawarma/orders${date ? `?date=${date}` : ''}`),
  createOrder: (data: unknown) => apiFetch('/shawarma/orders', { method: 'POST', body: JSON.stringify(data) }),
  updateOrder: (id: string, status: string, payment_method?: string) => apiFetch(`/shawarma/orders/${id}`, { method: 'PUT', body: JSON.stringify({ status, ...(payment_method ? { payment_method } : {}) }) }),
  checkout: (id: string, payment_method?: string) => apiFetch(`/shawarma/orders/${id}/checkout`, { method: 'POST', body: JSON.stringify({ payment_method }) }),
  deleteOrder: (id: string) => apiFetch(`/shawarma/orders/${id}`, { method: 'DELETE' }),
  summary: (date?: string) => apiFetch(`/shawarma/summary${date ? `?date=${date}` : ''}`),
}

export const api = {
  auth,
  products,
  customers,
  sales,
  suppliers,
  stock,
  lots,
  purchaseOrders,
  customerOrders,
  reports,
  settings,
  whatsapp,
  shawarma,
  shopOrders,
}
