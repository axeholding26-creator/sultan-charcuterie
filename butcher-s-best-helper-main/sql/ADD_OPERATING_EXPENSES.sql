-- ═══════════════════════════════════════════════════════════════════════════
-- Table des charges d'exploitation — Sultan Charcuterie (PostgreSQL local)
-- À exécuter dans pgAdmin > base "delba" > Query Tool (F5)
-- Safe à ré-exécuter (IF NOT EXISTS partout)
-- ═══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.operating_expenses (
  id            UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  category      TEXT          NOT NULL
                  CHECK (category IN ('internet', 'paper', 'resources', 'equipment', 'other')),
  description   TEXT          NOT NULL,
  amount        NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  currency      TEXT          NOT NULL DEFAULT 'XAF',
  frequency     TEXT          NOT NULL DEFAULT 'once'
                  CHECK (frequency IN ('daily', 'weekly', 'monthly', 'yearly', 'once')),
  date_recorded DATE          NOT NULL DEFAULT CURRENT_DATE,
  due_date      DATE,
  status        TEXT          NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'paid', 'overdue')),
  provider      TEXT,
  reference     TEXT,
  notes         TEXT,
  created_by    UUID          REFERENCES public.users(id),
  updated_by    UUID          REFERENCES public.users(id),
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_operating_expenses_status
  ON public.operating_expenses(status);
CREATE INDEX IF NOT EXISTS idx_operating_expenses_category
  ON public.operating_expenses(category);
CREATE INDEX IF NOT EXISTS idx_operating_expenses_date
  ON public.operating_expenses(date_recorded DESC);

-- Vérification : doit retourner les colonnes de la table
SELECT column_name, data_type FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'operating_expenses'
ORDER BY ordinal_position;
