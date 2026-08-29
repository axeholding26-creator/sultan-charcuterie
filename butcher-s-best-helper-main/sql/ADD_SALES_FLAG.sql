-- Migration : ajout du champ flag_reason sur les ventes
-- Permet aux caissières de signaler un ticket erroné à l'admin

ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS flag_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_sales_flagged
  ON public.sales(flag_reason)
  WHERE flag_reason IS NOT NULL;
