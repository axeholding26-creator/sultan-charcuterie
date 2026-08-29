-- ═══════════════════════════════════════════════════════════════════════════
-- Migration : Gestion des tickets (annulation, modification, signalement)
-- Sultan Charcuterie — Safe à ré-exécuter (IF NOT EXISTS sur tout)
--
-- À exécuter dans pgAdmin > base "delba" > Query Tool (F5)
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. Colonnes sur la table sales ────────────────────────────────────────

-- Indicateur de signalement (caissière → admin)
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS flagged       BOOLEAN  NOT NULL DEFAULT false;
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS flag_reason   TEXT;

-- Compteur de modifications (incrémenté à chaque PUT /sales/:id)
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS modified_count INTEGER  NOT NULL DEFAULT 0;

-- Index sur les tickets signalés
CREATE INDEX IF NOT EXISTS idx_sales_flagged
  ON public.sales(flagged)
  WHERE flagged = true;

-- ── 2. Table d'audit des modifications ────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.sale_modifications (
  id                 UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id            UUID          NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  modified_by        UUID          REFERENCES public.users(id),
  modified_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  reason             TEXT          NOT NULL,
  old_total          NUMERIC(10,2) NOT NULL,
  new_total          NUMERIC(10,2) NOT NULL,
  old_payment_method TEXT,
  new_payment_method TEXT,
  old_items          JSONB         NOT NULL DEFAULT '[]',
  new_items          JSONB         NOT NULL DEFAULT '[]'
);

CREATE INDEX IF NOT EXISTS idx_sale_modifications_sale_id
  ON public.sale_modifications(sale_id);

CREATE INDEX IF NOT EXISTS idx_sale_modifications_modified_at
  ON public.sale_modifications(modified_at DESC);

-- ── Vérification ──────────────────────────────────────────────────────────
SELECT
  column_name, data_type, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name   = 'sales'
  AND column_name  IN ('flagged', 'flag_reason', 'modified_count')
ORDER BY column_name;
