# 🚀 Déploiement en Production — Butcher's Best Helper

Ce guide explique comment déployer l'application complète (frontend + backend) en production sur Cloudflare avec un seul clic.

## 📋 Prérequis

Avant de déployer, assurez-vous d'avoir :

1. **Node.js 20+** installé
2. **Wrangler CLI** installé : `npm install -g wrangler`
3. **Compte Cloudflare** avec accès aux Workers et Pages
4. **Projet Supabase** configuré
5. **Toutes les variables d'environnement** configurées (voir `DEPLOIEMENT.md`)

## 🎯 Déploiement en un clic

### Option 1: Windows (PowerShell recommandé)
```powershell
.\deploy.ps1
```

### Option 2: Windows (Command Prompt)
```batch
deploy.bat
```

### Option 3: Linux/Mac (si disponible)
```bash
./deploy.sh
```

## 🔧 Que fait le script ?

Le script de déploiement exécute automatiquement :

1. **Installation des dépendances** pour frontend et backend
2. **Construction du frontend** (build optimisé)
3. **Déploiement du backend** sur Cloudflare Workers
4. **Déploiement du frontend** sur Cloudflare Pages

## 📝 Configuration requise

### 1. Variables d'environnement backend

Avant le premier déploiement, configurez les secrets dans Cloudflare :

```bash
cd backend
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put SUPABASE_JWT_SECRET
npx wrangler secret put WHATSAPP_TOKEN
npx wrangler secret put WHATSAPP_PHONE_NUMBER_ID
npx wrangler secret put WHATSAPP_VERIFY_TOKEN
```

### 2. KV Namespace pour rate limiting

```bash
cd backend
npx wrangler kv namespace create RATE_LIMIT_KV
```

Puis remplacez `REMPLACER_PAR_VOTRE_KV_ID` dans `wrangler.toml`.

### 3. Configuration CORS

Après le premier déploiement du frontend, mettez à jour `backend/wrangler.toml` :

```toml
CORS_ORIGIN = "https://votredomaine.pages.dev"
```

Puis redéployez le backend :
```bash
cd backend && npm run deploy
```

## 🌐 URLs après déploiement

- **Frontend** : `https://votredomaine.pages.dev`
- **Backend API** : `https://butchers-best-helper-api.votrecompte.workers.dev`

## 🔄 Mises à jour futures

Pour déployer une nouvelle version :

1. Commitez vos changements
2. Exécutez le script de déploiement : `.\deploy.ps1`
3. C'est tout ! 🎉

## 🆘 Dépannage

### Erreur "command not found: wrangler"
```bash
npm install -g wrangler
```

### Erreur de build
Vérifiez que toutes les dépendances sont installées :
```bash
npm install
cd backend && npm install
```

### Erreur de déploiement
Vérifiez votre connexion internet et vos credentials Cloudflare :
```bash
wrangler auth login
```

## 📞 Support

En cas de problème, consultez :
- `DEMARRAGE_LOCAL.md` pour la configuration locale
- `backend/DEPLOIEMENT.md` pour le déploiement détaillé
- Les logs Cloudflare dans votre dashboard

---

**🎉 Félicitations !** Votre application de gestion de boucherie est maintenant en production et accessible mondialement via Cloudflare.