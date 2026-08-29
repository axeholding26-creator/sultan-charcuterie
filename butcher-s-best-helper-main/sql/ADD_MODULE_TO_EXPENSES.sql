-- ── Migration : colonne module sur operating_expenses ────────────────────────
-- À exécuter une fois sur la base de données (locale et production)

ALTER TABLE public.operating_expenses
  ADD COLUMN IF NOT EXISTS module text NOT NULL DEFAULT 'general'
  CHECK (module IN ('boucherie', 'shawarma', 'alimentation', 'general'));

CREATE INDEX IF NOT EXISTS idx_operating_expenses_module
  ON public.operating_expenses(module);
