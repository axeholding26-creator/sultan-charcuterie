-- ═══════════════════════════════════════════════════════════════════════════
-- Fonctions PostgreSQL pour Butcher's Best Helper
-- À exécuter dans le SQL Editor de Supabase (une seule fois)
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. Incrément atomique du stock ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION increment_stock(p_product_id UUID, p_quantity NUMERIC)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE products
  SET stock_quantity = stock_quantity + p_quantity
  WHERE id = p_product_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produit % introuvable', p_product_id;
  END IF;
END;
$$;

-- ── 2. Décrément atomique du stock (avec vérification) ──────────────────────
CREATE OR REPLACE FUNCTION decrement_stock(p_product_id UUID, p_quantity NUMERIC)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_current NUMERIC;
BEGIN
  SELECT stock_quantity INTO v_current
  FROM products
  WHERE id = p_product_id
  FOR UPDATE; -- verrou ligne pendant la transaction

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produit % introuvable', p_product_id;
  END IF;

  IF v_current < p_quantity THEN
    RAISE EXCEPTION 'Stock insuffisant: disponible=%, demandé=%', v_current, p_quantity;
  END IF;

  UPDATE products
  SET stock_quantity = stock_quantity - p_quantity
  WHERE id = p_product_id;
END;
$$;

-- ── 3. Incrément atomique des points fidélité ────────────────────────────────
CREATE OR REPLACE FUNCTION increment_loyalty_points(p_customer_id UUID, p_points INTEGER)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE customers
  SET loyalty_points = loyalty_points + p_points
  WHERE id = p_customer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Client % introuvable', p_customer_id;
  END IF;
END;
$$;

-- ── 4. Décrément atomique des points fidélité (avec vérification) ────────────
CREATE OR REPLACE FUNCTION decrement_loyalty_points(p_customer_id UUID, p_points INTEGER)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_current INTEGER;
BEGIN
  SELECT loyalty_points INTO v_current
  FROM customers
  WHERE id = p_customer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Client % introuvable', p_customer_id;
  END IF;

  IF v_current < p_points THEN
    RAISE EXCEPTION 'Points insuffisants: disponibles=%, demandés=%', v_current, p_points;
  END IF;

  UPDATE customers
  SET loyalty_points = loyalty_points - p_points
  WHERE id = p_customer_id;
END;
$$;

-- ── 5. Mise à jour stats client après une vente ──────────────────────────────
CREATE OR REPLACE FUNCTION update_customer_after_sale(p_customer_id UUID, p_total NUMERIC)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE customers
  SET
    total_spent   = total_spent + p_total,
    visits_count  = visits_count + 1,
    last_visit_at = NOW()
  WHERE id = p_customer_id;
END;
$$;

-- ── 6. Création complète d'une vente (transaction atomique) ──────────────────
-- Usage: SELECT create_sale_atomic(payload::jsonb)
-- Payload JSON: { customer_id, cashier_id, items, discount, payment_method, points_used }
CREATE OR REPLACE FUNCTION create_sale_atomic(payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_sale_id       UUID;
  v_item          JSONB;
  v_product       RECORD;
  v_subtotal      NUMERIC := 0;
  v_loyalty_disc  NUMERIC := 0;
  v_total         NUMERIC;
  v_points_earned INTEGER := 0;
  v_settings      RECORD;
  v_sale          RECORD;
BEGIN
  -- Charger paramètres boutique
  SELECT * INTO v_settings FROM shop_settings LIMIT 1;

  -- Calculer la remise fidélité
  IF (payload->>'points_used')::INTEGER > 0 AND payload->>'customer_id' IS NOT NULL THEN
    v_loyalty_disc := (payload->>'points_used')::INTEGER * v_settings.loyalty_point_value;
  END IF;

  -- Vérifier stock et calculer sous-total
  FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'items')
  LOOP
    SELECT id, name, stock_quantity, active INTO v_product
    FROM products
    WHERE id = (v_item->>'product_id')::UUID
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Produit % introuvable', v_item->>'product_id';
    END IF;
    IF NOT v_product.active THEN
      RAISE EXCEPTION 'Produit % inactif', v_product.name;
    END IF;
    IF v_product.stock_quantity < (v_item->>'quantity')::NUMERIC THEN
      RAISE EXCEPTION 'Stock insuffisant pour %', v_product.name;
    END IF;

    v_subtotal := v_subtotal + (v_item->>'quantity')::NUMERIC * (v_item->>'unit_price')::NUMERIC;
  END LOOP;

  -- Calculer total
  v_total := GREATEST(0, v_subtotal - (payload->>'discount')::NUMERIC - v_loyalty_disc);

  -- Points gagnés
  IF payload->>'customer_id' IS NOT NULL THEN
    v_points_earned := FLOOR(v_total / v_settings.loyalty_unit_amount) * v_settings.loyalty_points_per_unit;
  END IF;

  -- Créer la vente
  INSERT INTO sales (cashier_id, customer_id, total, discount, payment_method, points_used, points_earned)
  VALUES (
    (payload->>'cashier_id')::UUID,
    NULLIF(payload->>'customer_id', '')::UUID,
    v_total,
    (payload->>'discount')::NUMERIC + v_loyalty_disc,
    payload->>'payment_method',
    (payload->>'points_used')::INTEGER,
    v_points_earned
  )
  RETURNING id INTO v_sale_id;

  -- Créer les articles + débiter le stock
  FOR v_item IN SELECT * FROM jsonb_array_elements(payload->'items')
  LOOP
    SELECT name INTO v_product FROM products WHERE id = (v_item->>'product_id')::UUID;

    INSERT INTO sale_items (sale_id, product_id, product_name, quantity, unit_price, subtotal, lot_id)
    VALUES (
      v_sale_id,
      (v_item->>'product_id')::UUID,
      v_product.name,
      (v_item->>'quantity')::NUMERIC,
      (v_item->>'unit_price')::NUMERIC,
      (v_item->>'quantity')::NUMERIC * (v_item->>'unit_price')::NUMERIC,
      NULLIF(v_item->>'lot_id', '')::UUID
    );

    -- Débit stock
    UPDATE products
    SET stock_quantity = stock_quantity - (v_item->>'quantity')::NUMERIC
    WHERE id = (v_item->>'product_id')::UUID;

    -- Journal mouvement
    INSERT INTO stock_movements (product_id, movement_type, quantity, note, created_by)
    VALUES (
      (v_item->>'product_id')::UUID,
      'sale',
      -((v_item->>'quantity')::NUMERIC),
      'Vente #' || v_sale_id,
      (payload->>'cashier_id')::UUID
    );
  END LOOP;

  -- Fidélité : déduire points utilisés
  IF (payload->>'points_used')::INTEGER > 0 AND payload->>'customer_id' IS NOT NULL THEN
    UPDATE customers
    SET loyalty_points = loyalty_points - (payload->>'points_used')::INTEGER
    WHERE id = (payload->>'customer_id')::UUID;

    INSERT INTO loyalty_transactions (customer_id, sale_id, points, reason)
    VALUES (
      (payload->>'customer_id')::UUID, v_sale_id,
      -((payload->>'points_used')::INTEGER), 'Utilisation points'
    );
  END IF;

  -- Fidélité : créditer points gagnés
  IF v_points_earned > 0 AND payload->>'customer_id' IS NOT NULL THEN
    UPDATE customers
    SET loyalty_points = loyalty_points + v_points_earned
    WHERE id = (payload->>'customer_id')::UUID;

    INSERT INTO loyalty_transactions (customer_id, sale_id, points, reason)
    VALUES ((payload->>'customer_id')::UUID, v_sale_id, v_points_earned, 'Achat');
  END IF;

  -- Mettre à jour stats client
  IF payload->>'customer_id' IS NOT NULL THEN
    UPDATE customers
    SET total_spent = total_spent + v_total, visits_count = visits_count + 1, last_visit_at = NOW()
    WHERE id = (payload->>'customer_id')::UUID;
  END IF;

  SELECT * INTO v_sale FROM sales WHERE id = v_sale_id;
  RETURN row_to_json(v_sale)::JSONB;
END;
$$;

-- ── 7. Obtenir les produits en alerte de stock ────────────────────────────────
CREATE OR REPLACE FUNCTION get_low_stock_products()
RETURNS TABLE (
  id UUID, name TEXT, category TEXT, stock_quantity NUMERIC,
  low_stock_threshold NUMERIC, unit TEXT
)
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT id, name, category, stock_quantity, low_stock_threshold, unit
  FROM products
  WHERE active = TRUE AND stock_quantity <= low_stock_threshold
  ORDER BY stock_quantity ASC;
$$;

-- ── 8. Rapport des ventes par période ────────────────────────────────────────
CREATE OR REPLACE FUNCTION get_sales_report(p_from TIMESTAMPTZ, p_to TIMESTAMPTZ)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_result JSONB;
BEGIN
  SELECT jsonb_build_object(
    'total_revenue',    COALESCE(SUM(total), 0),
    'total_discount',   COALESCE(SUM(discount), 0),
    'transaction_count', COUNT(*),
    'avg_ticket',       COALESCE(AVG(total), 0),
    'by_payment', (
      SELECT jsonb_object_agg(payment_method, method_total)
      FROM (
        SELECT payment_method, SUM(total) AS method_total
        FROM sales
        WHERE created_at BETWEEN p_from AND p_to
        GROUP BY payment_method
      ) pm
    )
  ) INTO v_result
  FROM sales
  WHERE created_at BETWEEN p_from AND p_to;

  RETURN v_result;
END;
$$;

-- ── Permissions RLS ──────────────────────────────────────────────────────────
-- Ces fonctions utilisent SECURITY DEFINER, ce qui signifie qu'elles s'exécutent
-- avec les droits du propriétaire (superuser). Les droits d'appel sont limités
-- au rôle service_role utilisé par le backend.

GRANT EXECUTE ON FUNCTION increment_stock(UUID, NUMERIC) TO service_role;
GRANT EXECUTE ON FUNCTION decrement_stock(UUID, NUMERIC) TO service_role;
GRANT EXECUTE ON FUNCTION increment_loyalty_points(UUID, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION decrement_loyalty_points(UUID, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION update_customer_after_sale(UUID, NUMERIC) TO service_role;
GRANT EXECUTE ON FUNCTION create_sale_atomic(JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION get_low_stock_products() TO service_role;
GRANT EXECUTE ON FUNCTION get_sales_report(TIMESTAMPTZ, TIMESTAMPTZ) TO service_role;
