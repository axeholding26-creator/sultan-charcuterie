#!/bin/bash

# Script de déploiement en production — Butcher's Best Helper
# Ce script déploie automatiquement le frontend et le backend en production

set -e  # Arrêter le script en cas d'erreur

echo "🚀 Déploiement en production — Butcher's Best Helper"
echo "=================================================="

# Vérifier que nous sommes dans le bon répertoire
if [ ! -f "package.json" ] || [ ! -d "backend" ]; then
    echo "❌ Erreur: Ce script doit être exécuté depuis la racine du projet"
    exit 1
fi

# Vérifier que wrangler est installé
if ! command -v wrangler &> /dev/null; then
    echo "❌ Erreur: Wrangler n'est pas installé. Installez-le avec: npm install -g wrangler"
    exit 1
fi

echo "📦 Installation des dépendances..."
npm install
cd backend && npm install && cd ..

echo "🔧 Construction du frontend..."
npm run build

echo "🚀 Déploiement du backend..."
cd backend && npm run deploy && cd ..

echo "🌐 Déploiement du frontend..."
npm run deploy

echo ""
echo "✅ Déploiement terminé avec succès!"
echo ""
echo "📋 Prochaines étapes:"
echo "1. Notez l'URL de votre frontend (Cloudflare Pages)"
echo "2. Mettez à jour CORS_ORIGIN dans backend/wrangler.toml avec cette URL"
echo "3. Redéployez le backend: cd backend && npm run deploy"
echo "4. Configurez votre domaine personnalisé si nécessaire"
echo ""
echo "🎉 Votre application est maintenant en production!"