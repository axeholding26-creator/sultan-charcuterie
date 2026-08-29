-- ═══════════════════════════════════════════════════════════════════════════
-- Journal des modifications de tickets — Sultan Charcuterie
-- ═══════════════════════════════════════════════════════════════════════════

-- Compteur de modifications sur la table sales
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS modified_count INTEGER NOT NULL DEFAULT 0;

-- Table d'audit des modifications
CREATE TABLE IF NOT EXISTS public.sale_modifications (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id          UUID        NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  modified_by      UUID        REFERENCES public.users(id),
  modified_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reason           TEXT        NOT NULL,
  old_total        NUMERIC(10,2) NOT NULL,
  new_total        NUMERIC(10,2) NOT NULL,
  old_payment_method TEXT,
  new_payment_method TEXT,
  old_items        JSONB       NOT NULL DEFAULT '[]',
  new_items        JSONB       NOT NULL DEFAULT '[]'
);

CREATE INDEX IF NOT EXISTS idx_sale_modifications_sale_id
  ON public.sale_modifications(sale_id);
CREATE INDEX IF NOT EXISTS idx_sale_modifications_modified_at
  ON public.sale_modifications(modified_at DESC);
