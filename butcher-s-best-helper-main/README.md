# 🥩 Butcher's Best Helper

Plateforme complète de gestion pour boucheries — Frontend React + Backend API Cloudflare

## 🚀 Démarrage rapide

### Pour serveur automatique (recommandé)
👉 **[SERVEUR_AUTO.md](SERVEUR_AUTO.md)** - Double-cliquez sur `setup-server.bat`

### Pour développement local
👉 **[DEMARRAGE_LOCAL.md](DEMARRAGE_LOCAL.md)**

### Pour déploiement en production
👉 **[DEPLOIEMENT_PRODUCTION.md](DEPLOIEMENT_PRODUCTION.md)**

## 🖥️ Installation en un clic

**Double-cliquez sur `install-simple.bat`** pour une installation simplifiée sans PM2 :

1. ✅ Installe automatiquement les dépendances npm
2. ✅ Crée un raccourci "Démarrer Butcher" sur le bureau
3. ✅ Configure le démarrage automatique au boot Windows
4. ✅ Lance immédiatement les serveurs dev

**Alternative** : `install-complete.bat` (avec PM2 et Caddy)

## 🔄 Choix de l'approche

### 🚀 Version Simplifiée (recommandée)
- **Avantages** : Plus légère, plus simple, pas de PM2
- **Serveurs** : Backend (port 3001) + Frontend (port 3000)
- **Auto-démarrage** : Tâche planifiée Windows
- **Utilisation** : `install-simple.bat`

### ⚙️ Version Complète (avancée)
- **Avantages** : Gestion avancée des processus, reverse proxy
- **Serveurs** : PM2 + Caddy (port 80) + Backend + Frontend
- **Auto-démarrage** : Service Windows + PM2
- **Utilisation** : `install-complete.bat`

## 🧪 Test rapide

Après installation, testez avec `test-server.bat` (sans redémarrage).

## 🔧 Scripts de démarrage automatique

### Développement (avec auto-installation)
```bash
# Double-clic pour tout lancer automatiquement
start-dev.bat
```
Installe automatiquement les dépendances et démarre :
- Frontend sur http://localhost:3000
- Backend sur http://localhost:3001

### Production (avec PM2)
```bash
# Double-clic pour production complète
start-prod.bat
```
Installe automatiquement et configure :
- PM2 pour la gestion des processus
- Build du frontend
- Serveurs en arrière-plan
- Accès via http://localhost

## 🌐 Accès

Une fois installé :
- **Application complète** : http://localhost
- **API Backend** : http://localhost/api/v1

## 📱 Fonctionnalités

- **🛒 Point de vente (POS)** intégré
- **📊 Gestion des stocks** et inventaire
- **👥 CRM clients** avec programme de fidélité
- **📦 Gestion des commandes** fournisseur
- **🥩 Traçabilité** des lots de viande
- **📱 WhatsApp Business** intégré
- **📈 Tableaux de bord** et rapports
- **🖨️ Impression** de reçus et rapports

## 🏗️ Architecture

```
Frontend (React + TanStack) → Backend (Hono.js) → Supabase PostgreSQL
   ↓                            ↓                        ↓
PM2 Process Manager      PM2 Process Manager         Cloud Database
   ↓                            ↓                        ↓
Caddy Web Server       Internal API Calls          Database Queries
   ↓
http://localhost
```

## 🛠️ Technologies

- **Frontend**: React, TanStack Router, Tailwind CSS, Radix UI
- **Backend**: Hono.js, TypeScript, Cloudflare Workers
- **Base de données**: Supabase PostgreSQL
- **Authentification**: Supabase Auth
- **Process Manager**: PM2
- **Web Server**: Caddy
- **Déploiement**: Cloudflare (Pages + Workers)
- **WhatsApp**: Meta Business API

## 📋 Scripts disponibles

| Script | Description |
|--------|-------------|
| `install-simple.bat` | **🎯 INSTALLATION SIMPLIFIÉE** (sans PM2, tout auto) |
| `start-simple.bat` | **Démarrage simple** (backend + frontend dev) |
| `setup-autostart-simple.bat` | **Auto-démarrage PC** (tâche planifiée) |
| `stop-servers.bat` | **Arrêter serveurs** (kill processus) |
| `test-print.bat` | **Test impressions** (vérifier double impression) |
| `install-complete.bat` | Installation complète avec PM2 |
| `start-dev.bat` | Démarrage développement (auto-install + serveurs) |
| `start-prod.bat` | Démarrage production (auto-install + PM2 + Caddy) |
| `setup-server.bat` | Installation complète (double-clic) |
| `setup-autostart-dev.bat` | Auto-démarrage dev (tâche planifiée Windows) |
| `create-shortcuts.bat` | Raccourcis desktop (icônes sur le bureau) |
| `test-server.bat` | Test rapide sans configuration auto |
| `start-server.bat` | Démarrage manuel |

## 🖨️ Impression des tickets

### ✅ Améliorations récentes

**Largeur optimisée :**
- Réduite à **65mm** (au lieu de 80mm)
- Polices compactes pour économiser du papier
- Marges réduites pour maximiser l'espace

**Double impression automatique :**
- **Ticket client** : version normale
- **Ticket caissière** : avec marqueur "(CAISSIÈRE)"
- Délais optimisés pour impression successive

### 🧪 Test des impressions

```bash
# Tester les impressions
test-print.bat
```

Puis :
1. Ouvrir http://localhost:3000
2. Aller dans Ventes
3. Ajouter un article et payer
4. Vérifier que **2 impressions** se lancent automatiquement

## 🎯 Workflow recommandé

### Installation (une seule fois)
1. **Double-clic** sur `install-simple.bat`
2. L'application sera accessible sur **http://localhost:3000**

### Utilisation quotidienne
- **Démarrage manuel** : Double-clic sur `Démarrer Butcher.lnk` (bureau)
- **Auto-démarrage** : Se lance automatiquement au démarrage Windows

### Dépannage
- **Arrêter les serveurs** : `stop-servers.bat` ou fermer les fenêtres
- **Redémarrer** : Relancer le raccourci desktop
- **Désactiver auto-démarrage** : `schtasks /delete /tn "ButcherSimpleAutoStart" /f`
| `setup-autostart.bat` | Configuration démarrage auto uniquement |

```bash
# Développement
npm run dev              # Lancer le frontend en dev
cd backend && npm run dev # Lancer le backend en dev

# Production
.\deploy.ps1             # Déploiement complet (Windows)
./deploy.sh              # Déploiement complet (Linux/Mac)
npm run deploy           # Déploiement frontend uniquement
cd backend && npm run deploy # Déploiement backend uniquement
```

## 🔧 Configuration

1. **Base de données**: Exécutez `sql/SETUP_COMPLET.sql` dans Supabase
2. **Variables d'environnement**: Configurez `.env` et les secrets Cloudflare
3. **WhatsApp**: Configurez Meta Business API (optionnel)

## 📄 Documentation

- **[Démarrage local](DEMARRAGE_LOCAL.md)** — Configuration et développement
- **[Déploiement production](DEPLOIEMENT_PRODUCTION.md)** — Mise en production
- **[API Backend](backend/DEPLOIEMENT.md)** — Documentation technique API

## 🤝 Support

Créé par **AXE DIGITAL** — Solutions logicielles pour entreprises camerounaises

---

**🇨🇲 Fait avec ❤️ pour les boucheries camerounaises**