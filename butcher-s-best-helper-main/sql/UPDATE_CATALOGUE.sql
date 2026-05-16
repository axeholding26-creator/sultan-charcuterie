-- ════════════════════════════════════════════════════════════════
--  REMPLACEMENT RADICAL DU CATALOGUE PRODUITS
--  Exécuter dans Supabase → SQL Editor (ou via psql).
--
--  Stratégie sans risque FK :
--   1. Désactiver TOUS les produits existants (active = false)
--   2. Insérer le nouveau catalogue complet (active = true)
--  → Les anciens produits restent en base pour l'historique des ventes
--    mais ne sont PLUS visibles ni sélectionnables dans l'application.
-- ════════════════════════════════════════════════════════════════

BEGIN;

-- ── 1. Désactiver tous les produits existants ────────────────────
UPDATE public.products SET active = false;

-- ── 2. Insérer le nouveau catalogue complet ──────────────────────
INSERT INTO public.products
  (name, category, unit, purchase_price, sale_price, low_stock_threshold, active)
VALUES
  -- ── Bœuf (≈ 2 kg) ────────────────────────────────────────────
  ('Filet',               'Bœuf',             'kg',    0, 4500, 5, true),
  ('Viande hachée',       'Bœuf',             'kg',    0, 3400, 5, true),
  ('Faux filet',          'Bœuf',             'kg',    0, 3300, 5, true),
  ('Jarret sans os',      'Bœuf',             'kg',    0, 3600, 5, true),
  ('Viande sans os',      'Bœuf',             'kg',    0, 3500, 5, true),
  ('Tranche de bœuf',     'Bœuf',             'kg',    0, 3700, 5, true),
  ('Émincé de bœuf',      'Bœuf',             'kg',    0, 4000, 5, true),
  ('Jarret avec os',      'Bœuf',             'kg',    0, 2900, 5, true),
  ('Viande avec os',      'Bœuf',             'kg',    0, 3100, 5, true),
  ('Côte de bœuf',        'Bœuf',             'kg',    0, 3100, 5, true),
  ('Paleron de bœuf',     'Bœuf',             'kg',    0, 3000, 5, true),
  ('Poitrine de bœuf',    'Bœuf',             'kg',    0, 3000, 5, true),
  ('Bavette de bœuf',     'Bœuf',             'kg',    0, 4500, 5, true),
  ('Os de bœuf',          'Bœuf',             'kg',    0,  500, 5, true),
  ('Queue de bœuf',       'Bœuf',             'kg',    0,  800, 5, true),
  ('Foie de bœuf',        'Bœuf',             'kg',    0, 3500, 5, true),
  ('Rognon',              'Bœuf',             'kg',    0, 1600, 5, true),
  -- ── Poulet ───────────────────────────────────────────────────
  ('Poulet entier moyen', 'Poulet',            'piece', 0, 3500, 5, true),
  ('Poulet entier gros',  'Poulet',            'piece', 0, 4500, 5, true),
  ('Blanc de poulet',     'Poulet',            'kg',    0, 5500, 5, true),
  ('Cuisse de poulet',    'Poulet',            'kg',    0, 4000, 5, true),
  ('Aile de poulet',      'Poulet',            'kg',    0, 3500, 5, true),
  ('Carcasse de poulet',  'Poulet',            'piece', 0, 1000, 5, true),
  -- ── Fruits & Légumes ─────────────────────────────────────────
  ('Ail',                 'Fruits & Légumes',  'kg',    0, 3800, 5, true),
  ('Oignons',             'Fruits & Légumes',  'kg',    0, 1200, 5, true),
  ('Tomate',              'Fruits & Légumes',  'kg',    0, 1000, 5, true),
  ('Carotte',             'Fruits & Légumes',  'kg',    0,  900, 5, true),
  ('Poireau',             'Fruits & Légumes',  'kg',    0,  850, 5, true),
  ('Pomme de terre',      'Fruits & Légumes',  'kg',    0, 1000, 5, true),
  ('Plantain',            'Fruits & Légumes',  'kg',    0, 1000, 5, true),
  -- ── Agneau (≈ 4 kg) ──────────────────────────────────────────
  ('Gigot agneau',        'Agneau',            'kg',    0, 5800, 5, true),
  ('Épaule agneau',       'Agneau',            'kg',    0, 5600, 5, true),
  ('Collier agneau',      'Agneau',            'kg',    0, 5000, 5, true),
  ('Poitrine agneau',     'Agneau',            'kg',    0, 5300, 5, true),
  ('Côte agneau',         'Agneau',            'kg',    0, 5500, 5, true);

COMMIT;

-- ── Vérification : doit afficher exactement 35 produits actifs ───
SELECT category, name, unit, sale_price
FROM   public.products
WHERE  active = true
ORDER  BY category, name;
