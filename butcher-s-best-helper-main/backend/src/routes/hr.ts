import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import type { AppContext } from '../types/index.js'
import { Errors } from '../lib/errors.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

export const hrRoutes = new Hono<AppContext>()
hrRoutes.use('*', requireAuth)
hrRoutes.use('*', requireRole('admin'))

const DateField = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable()

const EmployeeSchema = z.object({
  full_name:          z.string().min(1).max(200),
  employee_code:      z.string().min(1).max(50).optional(),
  role:               z.enum(['admin', 'manager', 'employee', 'shawarma', 'other']).default('employee'),
  department:         z.enum(['boucherie', 'shawarma', 'alimentation', 'admin', 'general']).default('general'),
  contract_type:      z.enum(['cdi', 'cdd', 'part_time', 'intern', 'day_worker']).default('cdi'),
  base_salary:        z.number().min(0).default(0),
  hire_date:          DateField,
  birth_date:         DateField,
  phone:              z.string().max(30).optional().nullable(),
  email:              z.string().email().optional().nullable(),
  address:            z.string().max(300).optional().nullable(),
  emergency_contact:  z.string().max(100).optional().nullable(),
  emergency_phone:    z.string().max(30).optional().nullable(),
  status:             z.enum(['active', 'on_leave', 'terminated', 'suspended']).default('active'),
  notes:              z.string().max(1000).optional().nullable(),
})

const SalarySchema = z.object({
  employee_id:     z.string().uuid(),
  period_month:    z.number().int().min(1).max(12),
  period_year:     z.number().int().min(2020).max(2100),
  base_amount:     z.number().min(0),
  bonuses:         z.number().min(0).default(0),
  deductions:      z.number().min(0).default(0),
  payment_date:    DateField,
  payment_method:  z.enum(['cash', 'transfer', 'mtn_momo', 'orange_money']).default('cash'),
  status:          z.enum(['pending', 'paid', 'partial']).default('pending'),
  notes:           z.string().max(500).optional().nullable(),
})

const LeaveSchema = z.object({
  employee_id:    z.string().uuid(),
  leave_type:     z.enum(['annual', 'sick', 'maternity', 'paternity', 'unpaid', 'other']).default('annual'),
  start_date:     z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date:       z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  days_requested: z.number().int().min(1),
  reason:         z.string().max(500).optional().nullable(),
})

// ── Summary ───────────────────────────────────────────────────────────────
hrRoutes.get('/summary', async (c) => {
  const db = c.get('db')
  const now = new Date()
  const month = now.getMonth() + 1
  const year  = now.getFullYear()

  const [row] = await db`
    SELECT
      (SELECT COUNT(*) FROM employees WHERE status = 'active')::int AS active_count,
      (SELECT COUNT(*) FROM employees WHERE status = 'on_leave')::int AS on_leave_count,
      (SELECT COUNT(*) FROM employees WHERE status = 'terminated')::int AS terminated_count,
      (SELECT COALESCE(SUM(base_salary),0) FROM employees WHERE status = 'active') AS salary_mass,
      (SELECT COUNT(*) FROM leave_requests WHERE status = 'pending')::int AS pending_leaves,
      (SELECT COALESCE(SUM(net_amount),0) FROM salary_payments
        WHERE status = 'paid' AND period_month = ${month} AND period_year = ${year}) AS paid_this_month,
      (SELECT COALESCE(SUM(net_amount),0) FROM salary_payments
        WHERE status != 'paid' AND period_month = ${month} AND period_year = ${year}) AS pending_this_month
  `

  return c.json({
    active_employees:  Number(row.active_count),
    on_leave:          Number(row.on_leave_count),
    terminated:        Number(row.terminated_count),
    salary_mass:       Number(row.salary_mass),
    pending_leaves:    Number(row.pending_leaves),
    paid_this_month:   Number(row.paid_this_month),
    pending_this_month: Number(row.pending_this_month),
  })
})

// ── GET /hr/employees ─────────────────────────────────────────────────────
hrRoutes.get('/employees', async (c) => {
  const db   = c.get('db')
  const status = c.req.query('status')
  const dept   = c.req.query('department')

  const conditions: any[] = []
  if (status) conditions.push(db`status = ${status}`)
  if (dept)   conditions.push(db`department = ${dept}`)
  const where = conditions.length > 0
    ? db`WHERE ${conditions.reduce((a, b) => db`${a} AND ${b}`)}`
    : db``

  const rows = await db`SELECT * FROM employees ${where} ORDER BY full_name ASC`
  return c.json({ data: rows })
})

// ── POST /hr/employees ────────────────────────────────────────────────────
hrRoutes.post('/employees', requireRole('admin', 'manager'), zValidator('json', EmployeeSchema), async (c) => {
  const db   = c.get('db')
  const body = c.req.valid('json')
  const code = body.employee_code ?? `EMP-${Date.now().toString(36).toUpperCase()}`

  try {
    const [emp] = await db`
      INSERT INTO employees (
        employee_code, full_name, role, department, contract_type, base_salary,
        hire_date, birth_date, phone, email, address,
        emergency_contact, emergency_phone, status, notes
      ) VALUES (
        ${code}, ${body.full_name}, ${body.role}, ${body.department}, ${body.contract_type}, ${body.base_salary},
        ${body.hire_date ?? null}, ${body.birth_date ?? null}, ${body.phone ?? null},
        ${body.email ?? null}, ${body.address ?? null},
        ${body.emergency_contact ?? null}, ${body.emergency_phone ?? null},
        ${body.status}, ${body.notes ?? null}
      ) RETURNING *
    `
    return c.json(emp, 201)
  } catch (e: any) {
    if (e.code === '23505') throw Errors.conflict('Code employé déjà utilisé')
    throw e
  }
})

// ── GET /hr/employees/:id ─────────────────────────────────────────────────
hrRoutes.get('/employees/:id', async (c) => {
  const db = c.get('db')
  const { id } = c.req.param()

  const [emp] = await db`SELECT * FROM employees WHERE id = ${id}::uuid`
  if (!emp) throw Errors.notFound('Employé')

  const [payments, leaves] = await Promise.all([
    db`SELECT * FROM salary_payments WHERE employee_id = ${id}::uuid ORDER BY period_year DESC, period_month DESC LIMIT 24`,
    db`SELECT * FROM leave_requests WHERE employee_id = ${id}::uuid ORDER BY created_at DESC LIMIT 20`,
  ])

  return c.json({ ...emp, salary_payments: payments, leave_requests: leaves })
})

// ── PUT /hr/employees/:id ─────────────────────────────────────────────────
hrRoutes.put('/employees/:id', requireRole('admin', 'manager'), zValidator('json', EmployeeSchema.partial()), async (c) => {
  const db   = c.get('db')
  const { id } = c.req.param()
  const body = c.req.valid('json')

  const [existing] = await db`SELECT id FROM employees WHERE id = ${id}::uuid`
  if (!existing) throw Errors.notFound('Employé')

  const [updated] = await db`
    UPDATE employees SET
      full_name         = COALESCE(${body.full_name         ?? null}, full_name),
      role              = COALESCE(${body.role              ?? null}, role),
      department        = COALESCE(${body.department        ?? null}, department),
      contract_type     = COALESCE(${body.contract_type     ?? null}, contract_type),
      base_salary       = COALESCE(${body.base_salary       ?? null}, base_salary),
      hire_date         = COALESCE(${body.hire_date         ?? null}, hire_date),
      birth_date        = COALESCE(${body.birth_date        ?? null}, birth_date),
      phone             = COALESCE(${body.phone             ?? null}, phone),
      email             = COALESCE(${body.email             ?? null}, email),
      address           = COALESCE(${body.address           ?? null}, address),
      emergency_contact = COALESCE(${body.emergency_contact ?? null}, emergency_contact),
      emergency_phone   = COALESCE(${body.emergency_phone   ?? null}, emergency_phone),
      status            = COALESCE(${body.status            ?? null}, status),
      notes             = COALESCE(${body.notes             ?? null}, notes),
      updated_at        = NOW()
    WHERE id = ${id}::uuid
    RETURNING *
  `
  return c.json(updated)
})

// ── DELETE /hr/employees/:id ──────────────────────────────────────────────
hrRoutes.delete('/employees/:id', requireRole('admin'), async (c) => {
  const db = c.get('db')
  const { id } = c.req.param()
  const [existing] = await db`SELECT id FROM employees WHERE id = ${id}::uuid`
  if (!existing) throw Errors.notFound('Employé')
  await db`DELETE FROM employees WHERE id = ${id}::uuid`
  return c.body(null, 204)
})

// ── GET /hr/salary-payments ───────────────────────────────────────────────
hrRoutes.get('/salary-payments', async (c) => {
  const db    = c.get('db')
  const empId = c.req.query('employee_id')
  const month = c.req.query('month')
  const year  = c.req.query('year')
  const status = c.req.query('status')

  const conditions: any[] = []
  if (empId)  conditions.push(db`sp.employee_id = ${empId}::uuid`)
  if (month)  conditions.push(db`sp.period_month = ${Number(month)}`)
  if (year)   conditions.push(db`sp.period_year  = ${Number(year)}`)
  if (status) conditions.push(db`sp.status = ${status}`)
  const where = conditions.length > 0
    ? db`WHERE ${conditions.reduce((a, b) => db`${a} AND ${b}`)}`
    : db``

  const rows = await db`
    SELECT sp.*, e.full_name, e.employee_code, e.department
    FROM salary_payments sp
    JOIN employees e ON e.id = sp.employee_id
    ${where}
    ORDER BY sp.period_year DESC, sp.period_month DESC, e.full_name ASC
  `
  return c.json({ data: rows })
})

// ── POST /hr/salary-payments ──────────────────────────────────────────────
hrRoutes.post('/salary-payments', requireRole('admin', 'manager'), zValidator('json', SalarySchema), async (c) => {
  const db   = c.get('db')
  const body = c.req.valid('json')
  const net  = body.base_amount + body.bonuses - body.deductions

  const [row] = await db`
    INSERT INTO salary_payments (
      employee_id, period_month, period_year, base_amount, bonuses, deductions, net_amount,
      payment_date, payment_method, status, notes
    ) VALUES (
      ${body.employee_id}::uuid, ${body.period_month}, ${body.period_year},
      ${body.base_amount}, ${body.bonuses}, ${body.deductions}, ${net},
      ${body.payment_date ?? null}, ${body.payment_method}, ${body.status}, ${body.notes ?? null}
    ) RETURNING *
  `
  return c.json(row, 201)
})

// ── PATCH /hr/salary-payments/:id/status ─────────────────────────────────
hrRoutes.patch('/salary-payments/:id/status', requireRole('admin', 'manager'), async (c) => {
  const db = c.get('db')
  const { id } = c.req.param()
  const { status, payment_date } = await c.req.json() as { status: string; payment_date?: string }

  const [row] = await db`
    UPDATE salary_payments SET
      status       = ${status},
      payment_date = COALESCE(${payment_date ?? null}, payment_date)
    WHERE id = ${id}::uuid
    RETURNING *
  `
  if (!row) throw Errors.notFound('Paiement')
  return c.json(row)
})

// ── DELETE /hr/salary-payments/:id ───────────────────────────────────────
hrRoutes.delete('/salary-payments/:id', requireRole('admin'), async (c) => {
  const db = c.get('db')
  const { id } = c.req.param()
  await db`DELETE FROM salary_payments WHERE id = ${id}::uuid`
  return c.body(null, 204)
})

// ── GET /hr/leave-requests ────────────────────────────────────────────────
hrRoutes.get('/leave-requests', async (c) => {
  const db    = c.get('db')
  const empId  = c.req.query('employee_id')
  const status = c.req.query('status')

  const conditions: any[] = []
  if (empId)  conditions.push(db`lr.employee_id = ${empId}::uuid`)
  if (status && status !== 'all') conditions.push(db`lr.status = ${status}`)
  const where = conditions.length > 0
    ? db`WHERE ${conditions.reduce((a, b) => db`${a} AND ${b}`)}`
    : db``

  const rows = await db`
    SELECT lr.*, e.full_name, e.employee_code, e.department
    FROM leave_requests lr
    JOIN employees e ON e.id = lr.employee_id
    ${where}
    ORDER BY lr.created_at DESC
  `
  return c.json({ data: rows })
})

// ── POST /hr/leave-requests ───────────────────────────────────────────────
hrRoutes.post('/leave-requests', requireRole('admin', 'manager'), zValidator('json', LeaveSchema), async (c) => {
  const db   = c.get('db')
  const body = c.req.valid('json')

  const [row] = await db`
    INSERT INTO leave_requests (employee_id, leave_type, start_date, end_date, days_requested, reason)
    VALUES (
      ${body.employee_id}::uuid, ${body.leave_type},
      ${body.start_date}::date, ${body.end_date}::date,
      ${body.days_requested}, ${body.reason ?? null}
    ) RETURNING *
  `
  return c.json(row, 201)
})

// ── PATCH /hr/leave-requests/:id/status ──────────────────────────────────
hrRoutes.patch('/leave-requests/:id/status', requireRole('admin', 'manager'), async (c) => {
  const db = c.get('db')
  const { id } = c.req.param()
  const { status, notes } = await c.req.json() as { status: string; notes?: string }
  const userId = c.get('user').id

  const [row] = await db`
    UPDATE leave_requests SET
      status      = ${status},
      notes       = COALESCE(${notes ?? null}, notes),
      approved_by = CASE WHEN ${status} IN ('approved', 'rejected') THEN ${userId}::uuid ELSE approved_by END,
      updated_at  = NOW()
    WHERE id = ${id}::uuid
    RETURNING *
  `
  if (!row) throw Errors.notFound('Demande de congé')
  return c.json(row)
})

// ── DELETE /hr/leave-requests/:id ────────────────────────────────────────
hrRoutes.delete('/leave-requests/:id', requireRole('admin', 'manager'), async (c) => {
  const db = c.get('db')
  const { id } = c.req.param()
  await db`DELETE FROM leave_requests WHERE id = ${id}::uuid`
  return c.body(null, 204)
})
