
-- Replace authenticated-only policies with anon+authenticated for business tables
DO $$
DECLARE
  t text;
  tables text[] := ARRAY[
    'products','sales','sale_items','stock_movements','customers','loyalty_transactions',
    'suppliers','purchase_orders','purchase_order_items','customer_orders','customer_order_items',
    'meat_lots','cutting_operations','whatsapp_campaigns','whatsapp_messages','shop_settings'
  ];
  pol record;
BEGIN
  FOREACH t IN ARRAY tables LOOP
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=t LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, t);
    END LOOP;
    EXECUTE format('CREATE POLICY "%s read all" ON public.%I FOR SELECT TO anon, authenticated USING (true)', t, t);
    EXECUTE format('CREATE POLICY "%s write all" ON public.%I FOR INSERT TO anon, authenticated WITH CHECK (true)', t, t);
    EXECUTE format('CREATE POLICY "%s update all" ON public.%I FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true)', t, t);
    EXECUTE format('CREATE POLICY "%s delete all" ON public.%I FOR DELETE TO anon, authenticated USING (true)', t, t);
  END LOOP;
END $$;
