-- ============================================================================
-- MIGRATION: Populates barcode_scale_prefix from product codes (PLU balance)
-- ============================================================================
-- Cette migration remplira automatiquement barcode_scale_prefix à partir du code PLU
-- Format PLU: 22XXXXX → barcode_scale_prefix: XXXXX (5 derniers chiffres)
-- Exemple: 2200081 → 00081

-- 1. Mettre à jour tous les produits avec un code PLU au format correct
UPDATE products
SET barcode_scale_prefix = SUBSTRING(code, -5)
WHERE code IS NOT NULL 
  AND LENGTH(code) = 7 
  AND code LIKE '22%'
  AND barcode_scale_prefix IS NULL;

-- 2. Vérifier les produits qui n'ont pas de code PLU
SELECT id, name, code, barcode_scale_prefix
FROM products
WHERE barcode_scale_prefix IS NULL
  AND active = true
ORDER BY name;

-- Note: Les produits sans code PLU (NULL) resteront sans barcode_scale_prefix
-- et ne pourront être scannés que par recherche manuelle.
