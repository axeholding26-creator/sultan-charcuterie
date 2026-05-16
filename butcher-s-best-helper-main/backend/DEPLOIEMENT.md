# Guide de déploiement — Butcher's Best Helper API

## Architecture

```
Frontend (Cloudflare Pages)  ←→  Backend API (Cloudflare Workers)  ←→  Supabase PostgreSQL
         React + TanStack                    Hono.js                        Base de données
```

## Prérequis

- Node.js 20+ (ou Bun)
- Compte Cloudflare (gratuit suffit pour démarrer)
- Projet Supabase existant
- Compte Meta Business (pour WhatsApp Business API)

---

## Étape 1 — Installer les dépendances

```bash
cd backend
npm install
```

---

## Étape 2 — Configurer la base de données (Supabase)

Dans le **SQL Editor** de votre projet Supabase, exécutez le fichier :

```
backend/sql/functions.sql
```

Cela crée les 8 fonctions PostgreSQL nécessaires au backend.

---

## Étape 3 — Créer le namespace KV (rate limiting)

```bash
npx wrangler kv namespace create RATE_LIMIT_KV
```

Copiez l'`id` retourné et remplacez `REMPLACER_PAR_VOTRE_KV_ID` dans `wrangler.toml`.

Pour le preview (développement local) :

```bash
npx wrangler kv namespace create RATE_LIMIT_KV --preview
```

Remplacez `REMPLACER_PAR_VOTRE_PREVIEW_KV_ID`.

---

## Étape 4 — Configurer les secrets

Récupérez ces valeurs depuis votre dashboard :

### Supabase (Settings > API)
- `SUPABASE_URL` : URL de votre projet (ex: https://xxx.supabase.co)
- `SUPABASE_SERVICE_ROLE_KEY` : clé service_role (à ne JAMAIS exposer côté frontend)
- `SUPABASE_JWT_SECRET` : JWT Secret

### WhatsApp Business API (Meta Business Manager)
- `WHATSAPP_TOKEN` : Token d'accès permanent de l'application
- `WHATSAPP_PHONE_NUMBER_ID` : ID du numéro WhatsApp Business
- `WHATSAPP_VERIFY_TOKEN` : Valeur libre, utilisée pour la vérification du webhook

```bash
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put SUPABASE_JWT_SECRET
npx wrangler secret put WHATSAPP_TOKEN
npx wrangler secret put WHATSAPP_PHONE_NUMBER_ID
npx wrangler secret put WHATSAPP_VERIFY_TOKEN
```

---

## Étape 5 — Configurer le domaine CORS

Dans `wrangler.toml`, remplacez :

```toml
CORS_ORIGIN = "https://VOTRE_DOMAINE.pages.dev"
```

par l'URL réelle de votre frontend Cloudflare Pages.

---

## Étape 6 — Lancement en développement local

Créez `.dev.vars` avec vos vraies valeurs (déjà créé comme template).

```bash
npm run dev
# API disponible sur http://localhost:8787
```

---

## Étape 7 — Déploiement en production

```bash
npm run deploy
```

L'API sera disponible sur : `https://butchers-best-helper-api.VOTRE-COMPTE.workers.dev`

---

## Étape 8 — Configurer le webhook WhatsApp (optionnel)

Dans Meta Business Manager > Webhooks, configurez :
- **URL du webhook** : `https://butchers-best-helper-api.VOTRE-COMPTE.workers.dev/api/v1/whatsapp/webhook`
- **Token de vérification** : valeur de `WHATSAPP_VERIFY_TOKEN`

---

## Endpoints disponibles

| Méthode | Route | Description |
|---------|-------|-------------|
| GET | `/health` | Statut de l'API (public) |
| POST | `/api/v1/auth/login` | Connexion |
| GET | `/api/v1/auth/me` | Profil connecté |
| GET/POST | `/api/v1/sales` | Ventes / Encaissement POS |
| DELETE | `/api/v1/sales/:id` | Annulation vente (admin) |
| GET | `/api/v1/sales/summary/daily` | Rapport Z (clôture caisse) |
| GET/POST/PUT/DELETE | `/api/v1/products` | Catalogue produits |
| GET | `/api/v1/products/categories` | Catégories distinctes |
| GET/POST/PUT/DELETE | `/api/v1/customers` | CRM clients |
| GET | `/api/v1/customers/:id/loyalty` | Historique points |
| POST | `/api/v1/customers/:id/loyalty/adjust` | Ajustement manuel points |
| GET/POST/PUT/DELETE | `/api/v1/suppliers` | Fournisseurs |
| GET | `/api/v1/suppliers/expiring-certs` | Certifs Halal à renouveler |
| GET/POST/PUT | `/api/v1/purchase-orders` | Bons de commande |
| POST | `/api/v1/purchase-orders/:id/receive` | Réception BC + entrée stock |
| GET/POST/PUT | `/api/v1/lots` | Lots de viande + traçabilité |
| POST | `/api/v1/lots/:id/cuttings` | Enregistrer une découpe |
| GET | `/api/v1/stock/movements` | Journal mouvements stock |
| GET | `/api/v1/stock/overview` | Vue globale stock |
| POST | `/api/v1/stock/adjustment` | Ajustement manuel stock |
| GET/POST/PUT/DELETE | `/api/v1/customer-orders` | Commandes événementielles |
| GET | `/api/v1/customer-orders/upcoming` | Commandes à venir 7j |
| GET | `/api/v1/reports/dashboard` | KPIs tableau de bord |
| GET | `/api/v1/reports/sales` | Analyse ventes par période |
| GET | `/api/v1/reports/export/csv` | Export CSV comptabilité |
| GET | `/api/v1/reports/stock-value` | Valorisation du stock |
| POST | `/api/v1/whatsapp/send` | Envoi message individuel |
| POST | `/api/v1/whatsapp/broadcast` | Campagne de masse |
| GET/PUT | `/api/v1/settings` | Paramètres boutique |

---

## Authentification

Toutes les routes (sauf `/health` et `/api/v1/auth/login`) nécessitent :

```
Authorization: Bearer <TOKEN_SUPABASE>
```

Le token s'obtient via `POST /api/v1/auth/login` ou directement depuis le client Supabase côté frontend.

---

## Rôles

| Rôle | Accès |
|------|-------|
| `employee` | Lecture, création de ventes, commandes |
| `manager` | + Modification produits/fournisseurs, ajustements stock |
| `admin` | Accès total, suppression, paramètres |

---

## Tâches planifiées (automatiques)

| Horaire (UTC) | Heure WAT | Action |
|---------------|-----------|--------|
| 06:00 quotidien | 07:00 | Alerte lots expirant + anniversaires |
| toutes les 2h | — | Vérification produits épuisés |
| Lundi 07:00 | 08:00 | Rapport clients inactifs (>30j) |
| 05:30 quotidien | 06:30 | Récapitulatif ventes J-1 |

Les notifications sont envoyées par WhatsApp Business API au numéro configuré dans les paramètres boutique.

---

## Intégration Frontend

Pour migrer le frontend vers ce backend, remplacez les appels Supabase directs par des appels API :

```typescript
// Avant (appel Supabase direct)
const { data } = await supabase.from('products').select('*')

// Après (appel API backend)
const res = await fetch('https://VOTRE-API.workers.dev/api/v1/products', {
  headers: { Authorization: `Bearer ${session.access_token}` }
})
const { data } = await res.json()
```

Le token d'accès reste fourni par Supabase Auth côté frontend — le backend le valide côté serveur.
