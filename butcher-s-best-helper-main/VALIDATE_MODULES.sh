#!/bin/bash
# ═══════════════════════════════════════════════════════════════════════════
# Script de validation des modules WhatsApp & Operating Expenses
# À exécuter dans le répertoire racine du projet
# ═══════════════════════════════════════════════════════════════════════════

set -e

echo "🔍 Vérification des fichiers du projet..."
echo ""

# ── Vérifier les fichiers SQL ──────────────────────────────────────────────
echo "📊 Fichiers SQL:"
if [ -f "sql/ADD_OPERATING_EXPENSES.sql" ]; then
  echo "  ✅ sql/ADD_OPERATING_EXPENSES.sql"
else
  echo "  ❌ sql/ADD_OPERATING_EXPENSES.sql (MANQUANT)"
fi

if [ -f "sql/OPTIMIZE_MODULES.sql" ]; then
  echo "  ✅ sql/OPTIMIZE_MODULES.sql"
else
  echo "  ❌ sql/OPTIMIZE_MODULES.sql (MANQUANT)"
fi

# ── Vérifier les routes backend ────────────────────────────────────────────
echo ""
echo "🔙 Routes backend:"
if grep -q "operatingExpensesRoutes" backend/src/index.ts; then
  echo "  ✅ Operating Expenses routes importées et enregistrées"
else
  echo "  ❌ Operating Expenses routes non trouvées"
fi

if grep -q "whatsappRoutes" backend/src/index.ts; then
  echo "  ✅ WhatsApp routes importées et enregistrées"
else
  echo "  ❌ WhatsApp routes non trouvées"
fi

# ── Vérifier les fichiers frontend ────────────────────────────────────────
echo ""
echo "🎨 Fichiers frontend:"
if [ -f "src/routes/operating-expenses.tsx" ]; then
  echo "  ✅ src/routes/operating-expenses.tsx"
else
  echo "  ❌ src/routes/operating-expenses.tsx (MANQUANT)"
fi

if [ -f "src/routes/whatsapp.tsx" ]; then
  echo "  ✅ src/routes/whatsapp.tsx"
else
  echo "  ❌ src/routes/whatsapp.tsx (MANQUANT)"
fi

# ── Vérifier les schémas Zod ────────────────────────────────────────────
echo ""
echo "✔️ Schémas de validation:"
if grep -q "CreateOperatingExpenseSchema" backend/src/schemas/index.ts; then
  echo "  ✅ CreateOperatingExpenseSchema défini"
else
  echo "  ❌ CreateOperatingExpenseSchema manquant"
fi

if grep -q "BroadcastWhatsAppSchema" backend/src/schemas/index.ts; then
  echo "  ✅ BroadcastWhatsAppSchema défini"
else
  echo "  ❌ BroadcastWhatsAppSchema manquant"
fi

# ── Vérifier les corrections de bugs ────────────────────────────────────
echo ""
echo "🐛 Corrections de bugs:"
if grep -q "inactive_30d" backend/src/routes/whatsapp.ts; then
  echo "  ✅ WhatsApp segment mismatch corrigé (inactive_30d)"
else
  echo "  ❌ WhatsApp segment enum mismatch NOT fixed"
fi

if grep -q "conditions.reduce" backend/src/routes/operating-expenses.ts; then
  echo "  ✅ Operating Expenses query logic refactorisée"
else
  echo "  ❌ Operating Expenses query logic pas refactorisée"
fi

if grep -q "SIGTERM\|SIGINT" backend/src/index.ts; then
  echo "  ✅ Graceful shutdown handler implémenté"
else
  echo "  ❌ Graceful shutdown handler non implémenté"
fi

# ── Vérifier l'API client ───────────────────────────────────────────────
echo ""
echo "🔗 API client:"
if grep -q "operatingExpenses.*list\|operatingExpenses.*summary" src/lib/api.ts; then
  echo "  ✅ Operating Expenses API methods"
else
  echo "  ❌ Operating Expenses API methods manquent"
fi

if grep -q "whatsapp.*campaigns\|whatsapp.*createCampaign" src/lib/api.ts; then
  echo "  ✅ WhatsApp campaigns API methods"
else
  echo "  ❌ WhatsApp campaigns API methods manquent"
fi

# ── Vérifier les migrations ─────────────────────────────────────────────
echo ""
echo "🗄️ Migrations Supabase:"
MIGRATION_COUNT=$(find supabase/migrations -name "*.sql" | wc -l)
echo "  ✅ $MIGRATION_COUNT migrations trouvées"

echo ""
echo "═══════════════════════════════════════════════════════════════════════════"
echo "✨ Vérification terminée!"
echo ""
echo "📝 Checklist de déploiement:"
echo "  [ ] Exécuter sql/OPTIMIZE_MODULES.sql dans Supabase"
echo "  [ ] Redémarrer le serveur backend (npm run dev)"
echo "  [ ] Tester la création d'une campagne WhatsApp"
echo "  [ ] Tester la création d'une charge d'exploitation"
echo "  [ ] Tester les filtres (category + status)"
echo "  [ ] Vérifier les logs du serveur pour les erreurs"
echo ""
