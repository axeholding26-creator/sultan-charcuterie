-- ═══════════════════════════════════════════════════════════════════════════
-- Optimisation des modules WhatsApp Campaigns & Operating Expenses
-- À exécuter dans : Supabase Dashboard → SQL Editor → New query
-- ═══════════════════════════════════════════════════════════════════════════

-- ════ CAMPAGNES WHATSAPP ═════════════════════════════════════════════════════

-- ── Vérifier/Créer la table whatsapp_campaigns ──────────────────────────────
CREATE TABLE IF NOT EXISTS public.whatsapp_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  message_template text NOT NULL,
  segment text NOT NULL CHECK (segment IN ('all', 'vip', 'inactive_30d', 'birthday', 'high_points')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ── Index pour performance ──────────────────────────────────────────────────
DROP INDEX IF EXISTS idx_campaigns_created_at;
DROP INDEX IF EXISTS idx_campaigns_segment;
CREATE INDEX idx_campaigns_created_at ON public.whatsapp_campaigns(created_at DESC);
CREATE INDEX idx_campaigns_segment ON public.whatsapp_campaigns(segment);

-- ── Activer RLS ────────────────────────────────────────────────────────────
ALTER TABLE public.whatsapp_campaigns ENABLE ROW LEVEL SECURITY;

-- ── Policies RLS ────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "campaigns_select" ON public.whatsapp_campaigns;
DROP POLICY IF EXISTS "campaigns_insert" ON public.whatsapp_campaigns;
DROP POLICY IF EXISTS "campaigns_update" ON public.whatsapp_campaigns;
DROP POLICY IF EXISTS "campaigns_delete" ON public.whatsapp_campaigns;

CREATE POLICY "campaigns_select" ON public.whatsapp_campaigns
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "campaigns_insert" ON public.whatsapp_campaigns
  FOR INSERT TO authenticated WITH CHECK (
    (SELECT role FROM public.users WHERE id = auth.uid()) IN ('admin', 'manager')
  );

CREATE POLICY "campaigns_update" ON public.whatsapp_campaigns
  FOR UPDATE TO authenticated USING (
    (SELECT role FROM public.users WHERE id = auth.uid()) IN ('admin', 'manager')
  ) WITH CHECK (
    (SELECT role FROM public.users WHERE id = auth.uid()) IN ('admin', 'manager')
  );

CREATE POLICY "campaigns_delete" ON public.whatsapp_campaigns
  FOR DELETE TO authenticated USING (
    (SELECT role FROM public.users WHERE id = auth.uid()) = 'admin'
  );

-- ── Vérifier/Créer la table whatsapp_messages ───────────────────────────────
CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.customers(id) ON DELETE CASCADE,
  campaign_id uuid REFERENCES public.whatsapp_campaigns(id) ON DELETE SET NULL,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'read')),
  wa_message_id text,
  sent_at timestamptz,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ── Index pour performance ──────────────────────────────────────────────────
DROP INDEX IF EXISTS idx_messages_customer_id;
DROP INDEX IF EXISTS idx_messages_campaign_id;
DROP INDEX IF EXISTS idx_messages_status;
DROP INDEX IF EXISTS idx_messages_sent_at;
CREATE INDEX idx_messages_customer_id ON public.whatsapp_messages(customer_id);
CREATE INDEX idx_messages_campaign_id ON public.whatsapp_messages(campaign_id);
CREATE INDEX idx_messages_status ON public.whatsapp_messages(status);
CREATE INDEX idx_messages_sent_at ON public.whatsapp_messages(sent_at DESC);

-- ── Activer RLS ────────────────────────────────────────────────────────────
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;

-- ── Policies RLS ────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "messages_select" ON public.whatsapp_messages;
DROP POLICY IF EXISTS "messages_insert" ON public.whatsapp_messages;

CREATE POLICY "messages_select" ON public.whatsapp_messages
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "messages_insert" ON public.whatsapp_messages
  FOR INSERT TO authenticated WITH CHECK (
    (SELECT role FROM public.users WHERE id = auth.uid()) IN ('admin', 'manager', 'system')
  );

-- ════ CHARGES D'EXPLOITATION ═════════════════════════════════════════════════

-- ── Vérifier/Créer la table operating_expenses ──────────────────────────────
CREATE TABLE IF NOT EXISTS public.operating_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL CHECK (category IN ('internet', 'paper', 'resources', 'equipment', 'other')),
  description text NOT NULL,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  currency text NOT NULL DEFAULT 'XAF' CHECK (currency IN ('XAF', 'EUR', 'USD')),
  frequency text NOT NULL DEFAULT 'monthly' CHECK (frequency IN ('daily', 'weekly', 'monthly', 'yearly', 'once')),
  date_recorded timestamptz NOT NULL DEFAULT now(),
  due_date timestamptz,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'overdue')),
  notes text,
  provider text,
  reference text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ── Index pour performance ──────────────────────────────────────────────────
DROP INDEX IF EXISTS idx_expenses_category;
DROP INDEX IF EXISTS idx_expenses_status;
DROP INDEX IF EXISTS idx_expenses_date;
DROP INDEX IF EXISTS idx_expenses_due_date;
DROP INDEX IF EXISTS idx_expenses_category_status;
CREATE INDEX idx_expenses_category ON public.operating_expenses(category);
CREATE INDEX idx_expenses_status ON public.operating_expenses(status);
CREATE INDEX idx_expenses_date ON public.operating_expenses(date_recorded DESC);
CREATE INDEX idx_expenses_due_date ON public.operating_expenses(due_date);
CREATE INDEX idx_expenses_category_status ON public.operating_expenses(category, status);

-- ── Activer RLS ────────────────────────────────────────────────────────────
ALTER TABLE public.operating_expenses ENABLE ROW LEVEL SECURITY;

-- ── Policies RLS ────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "expenses_select" ON public.operating_expenses;
DROP POLICY IF EXISTS "expenses_insert" ON public.operating_expenses;
DROP POLICY IF EXISTS "expenses_update" ON public.operating_expenses;
DROP POLICY IF EXISTS "expenses_delete" ON public.operating_expenses;

CREATE POLICY "expenses_select" ON public.operating_expenses
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "expenses_insert" ON public.operating_expenses
  FOR INSERT TO authenticated WITH CHECK (
    (SELECT role FROM public.users WHERE id = auth.uid()) IN ('admin', 'manager')
  );

CREATE POLICY "expenses_update" ON public.operating_expenses
  FOR UPDATE TO authenticated USING (
    (SELECT role FROM public.users WHERE id = auth.uid()) IN ('admin', 'manager')
  ) WITH CHECK (
    (SELECT role FROM public.users WHERE id = auth.uid()) IN ('admin', 'manager')
  );

CREATE POLICY "expenses_delete" ON public.operating_expenses
  FOR DELETE TO authenticated USING (
    (SELECT role FROM public.users WHERE id = auth.uid()) = 'admin'
  );

-- ════ FUNCTIONS UTILITAIRES ══════════════════════════════════════════════════

-- ── Function pour calculer les stats mensuelles des charges ──────────────────
CREATE OR REPLACE FUNCTION get_monthly_expense_summary()
RETURNS TABLE (
  month_paid numeric,
  month_pending numeric,
  overdue_total numeric,
  total numeric
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    COALESCE(SUM(CASE WHEN status = 'paid' AND DATE_TRUNC('month', date_recorded) = DATE_TRUNC('month', now()) THEN amount ELSE 0 END), 0) as month_paid,
    COALESCE(SUM(CASE WHEN status = 'pending' AND DATE_TRUNC('month', date_recorded) = DATE_TRUNC('month', now()) THEN amount ELSE 0 END), 0) as month_pending,
    COALESCE(SUM(CASE WHEN status = 'overdue' THEN amount ELSE 0 END), 0) as overdue_total,
    COALESCE(SUM(amount), 0) as total
  FROM operating_expenses;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ── Function pour générer des rapports de campagnes ──────────────────────────
CREATE OR REPLACE FUNCTION get_campaign_stats(campaign_id_param uuid)
RETURNS TABLE (
  total_sent bigint,
  total_delivered bigint,
  total_failed bigint,
  delivery_rate numeric
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    COUNT(*) as total_sent,
    COUNT(CASE WHEN status IN ('sent', 'read') THEN 1 END) as total_delivered,
    COUNT(CASE WHEN status = 'failed' THEN 1 END) as total_failed,
    ROUND((COUNT(CASE WHEN status IN ('sent', 'read') THEN 1 END)::numeric / NULLIF(COUNT(*), 0)) * 100, 2) as delivery_rate
  FROM whatsapp_messages
  WHERE campaign_id = campaign_id_param;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ════ TRIGGERS POUR AUDIT ════════════════════════════════════════════════════

-- ── Trigger pour updated_at sur whatsapp_campaigns ───────────────────────────
CREATE OR REPLACE FUNCTION update_whatsapp_campaigns_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS whatsapp_campaigns_updated_at ON public.whatsapp_campaigns;
CREATE TRIGGER whatsapp_campaigns_updated_at
  BEFORE UPDATE ON public.whatsapp_campaigns
  FOR EACH ROW
  EXECUTE FUNCTION update_whatsapp_campaigns_updated_at();

-- ── Trigger pour updated_at sur operating_expenses ───────────────────────────
CREATE OR REPLACE FUNCTION update_operating_expenses_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  NEW.updated_by = auth.uid();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS operating_expenses_updated_at ON public.operating_expenses;
CREATE TRIGGER operating_expenses_updated_at
  BEFORE UPDATE ON public.operating_expenses
  FOR EACH ROW
  EXECUTE FUNCTION update_operating_expenses_updated_at();

-- ════ DONNÉES DE TEST (optionnel) ════════════════════════════════════════════

-- Décommenter pour insérer des données de test
-- INSERT INTO public.whatsapp_campaigns (name, message_template, segment, created_by)
-- VALUES (
--   'Promo Test',
--   'Salut {nom}! Vous avez {points} points fidélité. Profitez de notre promotion!',
--   'all',
--   auth.uid()
-- ) ON CONFLICT DO NOTHING;
