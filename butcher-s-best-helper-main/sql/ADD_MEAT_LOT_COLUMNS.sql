-- ═══════════════════════════════════════════════════════════════════════════
-- Migration : nouvelles colonnes meat_lots — Sultan Charcuterie
-- À exécuter dans pgAdmin > base "delba" > Query Tool (F5)
-- Safe à ré-exécuter (IF NOT EXISTS sur chaque ALTER TABLE)
--
-- Catégories de viande prises en charge par l'application :
--   animal_type='beef'    + cut_type IS NULL        → Bœuf
--   animal_type='beef'    + cut_type='filet'        → Filet de bœuf
--   animal_type='mutton'  + cut_type IS NULL        → Mouton
--   animal_type='poultry' + cut_type='poulet_entier'→ Volaille
--
-- Pour la Volaille, piece_details stocke le détail par taille :
--   { "mode": "pieces",
--     "breakdown": [
--       { "size": "petit", "label": "Petits",  "qty": 10, "avg_weight": 0.8, "price_per_piece": 1500 },
--       { "size": "moyen", "label": "Moyens",  "qty": 15, "avg_weight": 1.3, "price_per_piece": 2500 },
--       { "size": "gros",  "label": "Gros",    "qty":  5, "avg_weight": 1.8, "price_per_piece": 3500 }
--     ]
--   }
-- ═══════════════════════════════════════════════════════════════════════════

-- Catégorie / type de coupe (Bœuf → NULL, Filet de bœuf → 'filet', Volaille → 'poulet_entier')
ALTER TABLE public.meat_lots
  ADD COLUMN IF NOT EXISTS cut_type TEXT;

-- Détail pièces pour la volaille (JSONB, voir structure ci-dessus)
ALTER TABLE public.meat_lots
  ADD COLUMN IF NOT EXISTS piece_details JSONB;

-- Poids moyen par pièce en kg (optionnel, utilisé pour les conversions prix)
ALTER TABLE public.meat_lots
  ADD COLUMN IF NOT EXISTS avg_piece_weight NUMERIC(10,3);

-- ── Vérification ─────────────────────────────────────────────────────────────
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'meat_lots'
ORDER BY ordinal_position;

-- Résultat attendu : les colonnes cut_type (text), piece_details (jsonb),
-- avg_piece_weight (numeric) doivent apparaître dans la liste.
