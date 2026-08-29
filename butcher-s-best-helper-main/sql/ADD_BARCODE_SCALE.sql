-- Migration : Ajout du code balance (préfixe code-barre) sur les produits
-- Format EAN-13 balance : PRÉFIXE(1) + CODE_PRODUIT(5) + POIDS_GRAMMES(5) + CHECK(1)
-- Exemple : 0 00001 00000 9  → produit "00001", poids 0g (test)

ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode_scale_prefix VARCHAR(13);
-- Élargir la colonne si elle existe déjà en VARCHAR(10)
ALTER TABLE products ALTER COLUMN barcode_scale_prefix TYPE VARCHAR(13);
CREATE INDEX IF NOT EXISTS idx_products_barcode_scale_prefix ON products(barcode_scale_prefix);
