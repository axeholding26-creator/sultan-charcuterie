-- ═══════════════════════════════════════════════════════════════════════════
-- RESET VENTES UNIQUEMENT — Sultan Charcuterie
--
-- ✅ Conservé intact :
--   • products       (noms, prix, catégories, codes-barres, stock_quantity restauré)
--   • users / shop_settings / suppliers / shawarma_menu
--   • meat_lots + cutting_operations  (historique entrées/découpes)
--   • purchase_orders
--   • shop_orders / customer_orders / shawarma_orders
--   • customers                       (la fiche client reste, stats remises à 0)
--   • Mouvements de stock hors-vente  (ajustements, entrées lots)
--
-- 🗑️  Effacé / remis à zéro :
--   • sales + sale_items + sale_payments
--   • stock_movements de type "sale" (créés automatiquement lors des ventes)
--   • loyalty_transactions liées à des ventes
--   • Statistiques clients (points, total_spent, visits_count, last_visit_at)
--   • Mouvements de stock shop_order (encaissement gérant)
--
-- ⚠️  IRREVERSIBLE — faire une sauvegarde avant d'exécuter.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Restaurer le stock consommé par les ventes ──────────────────────────────
--    Les ventes créent des mouvements avec quantity < 0 (sorties).
--    On additionne ces sorties pour recalculer la quantité à restituer.
UPDATE public.products p
SET stock_quantity = stock_quantity - COALESCE((
  SELECT SUM(sm.quantity)
  FROM public.stock_movements sm
  WHERE sm.product_id = p.id
    AND sm.movement_type IN ('sale', 'shop_order')
), 0);
-- SUM des ventes est négatif → soustraire un négatif = ajouter → stock restauré

-- 2. Supprimer les mouvements de stock liés aux ventes ───────────────────────
DELETE FROM public.stock_movements WHERE movement_type IN ('sale', 'shop_order');

-- 3. Paiements, lignes, ventes ───────────────────────────────────────────────
DELETE FROM public.sale_payments;
DELETE FROM public.sale_items;
DELETE FROM public.sales;

-- 4. Fidélité (transactions liées aux ventes uniquement) ─────────────────────
DELETE FROM public.loyalty_transactions WHERE sale_id IS NOT NULL;

-- 5. Remettre les stats clients à zéro (la fiche client est conservée) ───────
UPDATE public.customers
SET loyalty_points  = 0,
    total_spent     = 0,
    visits_count    = 0,
    last_visit_at   = NULL;

COMMIT;

-- ── Vérification ─────────────────────────────────────────────────────────────
SELECT 'Ventes restantes'                AS verification, COUNT(*) AS lignes FROM public.sales
UNION ALL
SELECT 'Mvt stock restants (hors vente)', COUNT(*) FROM public.stock_movements
UNION ALL
SELECT 'Lots viande (intact)',            COUNT(*) FROM public.meat_lots
UNION ALL
SELECT 'Clients (fiches intactes)',       COUNT(*) FROM public.customers
UNION ALL
SELECT 'Produits (intact)',               COUNT(*) FROM public.products
ORDER BY verification;
