-- ═══════════════════════════════════════════════════════════════════════════
-- RESET FOR LAUNCH — Sultan Charcuterie
-- Remet toutes les données transactionnelles à zéro pour le lancement réel.
--
-- ✅ Conservé intact :
--   • products       (noms, prix, catégories, codes-barres)
--   • users / user_roles
--   • shop_settings
--   • suppliers
--   • shawarma_menu
--
-- 🗑️  Effacé / remis à zéro :
--   • Ventes (sales, sale_items, sale_payments)
--   • Mouvements de stock
--   • Lots de viande + découpes
--   • Bons de commande
--   • Commandes gérant (shop_orders)
--   • Commandes shawarma
--   • Commandes événementielles (customer_orders)
--   • Clients + points de fidélité
--   • Messages / campagnes WhatsApp
--   • Stock remis à 0 sur chaque produit
--
-- ⚠️  IRREVERSIBLE — faire une sauvegarde avant d'exécuter.
-- ═══════════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Ventes ──────────────────────────────────────────────────────────────────
DELETE FROM public.sale_payments;
DELETE FROM public.sale_items;
DELETE FROM public.sales;

-- 2. Mouvements de stock ──────────────────────────────────────────────────────
DELETE FROM public.stock_movements;

-- 3. Découpes + lots de viande ────────────────────────────────────────────────
DELETE FROM public.cutting_operations;
DELETE FROM public.meat_lots;

-- 4. Bons de commande fournisseurs ───────────────────────────────────────────
DELETE FROM public.purchase_order_items;
DELETE FROM public.purchase_orders;

-- 5. Commandes gérant ────────────────────────────────────────────────────────
DELETE FROM public.shop_order_items;
DELETE FROM public.shop_orders;

-- 6. Commandes Shawarma ──────────────────────────────────────────────────────
DELETE FROM public.shawarma_order_items;
DELETE FROM public.shawarma_orders;

-- 7. Commandes événementielles ────────────────────────────────────────────────
DELETE FROM public.customer_orders;

-- 8. Fidélité + clients ───────────────────────────────────────────────────────
DELETE FROM public.loyalty_transactions;
DELETE FROM public.customers;

-- 9. WhatsApp ─────────────────────────────────────────────────────────────────
DELETE FROM public.whatsapp_messages;
DELETE FROM public.whatsapp_campaigns;

-- 10. Remise à zéro du stock produits ────────────────────────────────────────
-- (ne touche pas aux noms, prix, catégories, codes-barres)
UPDATE public.products
SET stock_quantity = 0;

COMMIT;

-- ── Vérification ─────────────────────────────────────────────────────────────
SELECT 'Ventes'            AS table_name, COUNT(*) AS lignes FROM public.sales
UNION ALL
SELECT 'Stock mouvements',  COUNT(*) FROM public.stock_movements
UNION ALL
SELECT 'Lots viande',       COUNT(*) FROM public.meat_lots
UNION ALL
SELECT 'Clients',           COUNT(*) FROM public.customers
UNION ALL
SELECT 'Produits (intact)', COUNT(*) FROM public.products
UNION ALL
SELECT 'Produits avec code-barres', COUNT(*) FROM public.products WHERE barcode_scale_prefix IS NOT NULL
ORDER BY table_name;
