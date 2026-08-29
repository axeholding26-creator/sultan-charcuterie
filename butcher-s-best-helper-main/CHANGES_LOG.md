# CHANGELOG - Modifications Réalisées

## 📋 Résumé des Changements

### 1. Suppression des Messages WhatsApp Codés en Dur
**Fichiers modifiés :**
- `src/routes/whatsapp.tsx` (Frontend)
- `backend/src/routes/whatsapp.ts` (Backend)

**Changements :**
- ✅ Suppression des templates WhatsApp statiques (`promo`, `birthday`, `reactivation`, `tabaski`)
- ✅ Remplacement par un système de **campagnes personnalisées** gérées par l'admin
- ✅ L'admin peut maintenant :
  - Créer des campagnes WhatsApp illimitées
  - Éditer les messages des campagnes existantes
  - Supprimer les campagnes non utilisées
  - Utiliser les variables `{nom}` et `{points}` pour personnaliser les messages

**API Endpoints Ajoutés :**
```
POST   /api/v1/whatsapp/campaigns          - Créer une nouvelle campagne
PUT    /api/v1/whatsapp/campaigns/:id      - Modifier une campagne
DELETE /api/v1/whatsapp/campaigns/:id      - Supprimer une campagne
```

---

### 2. Nouveau Module : Gestion des Charges d'Exploitation

#### 📁 Fichiers Créés
1. **Base de Données :** `sql/ADD_OPERATING_EXPENSES.sql`
   - Nouvelle table `operating_expenses` avec les colonnes :
     - `category` : internet, paper, resources, equipment, other
     - `description` : Description de la charge
     - `amount` : Montant en FCFA
     - `frequency` : Fréquence (daily, weekly, monthly, yearly, once)
     - `status` : Statut (pending, paid, overdue)
     - `provider` : Prestataire ou fournisseur
     - `reference` : Numéro de facture
     - `notes` : Notes additionnelles
     - Tracabilité : `created_by`, `updated_by`, `created_at`, `updated_at`

2. **Backend :**
   - `backend/src/routes/operating-expenses.ts` - Routes API complètes
   - `backend/src/schemas/index.ts` - Validation Zod ajoutée

3. **Frontend :**
   - `src/routes/operating-expenses.tsx` - Interface de gestion des charges
   - `src/lib/api.ts` - Méthodes API ajoutées

4. **Navigation :**
   - `src/components/AppSidebar.tsx` - Nouveau lien "Charges d'exploitation"

#### 🔧 Fonctionnalités

**API Endpoints :**
```
GET    /api/v1/operating-expenses           - Lister les charges (avec filtrage)
GET    /api/v1/operating-expenses/:id       - Détails d'une charge
GET    /api/v1/operating-expenses/summary   - Résumé financier du mois
POST   /api/v1/operating-expenses           - Ajouter une charge
PUT    /api/v1/operating-expenses/:id       - Modifier une charge
PATCH  /api/v1/operating-expenses/:id/status - Changer le statut (paid/pending/overdue)
DELETE /api/v1/operating-expenses/:id       - Supprimer une charge
```

**Interface Admin :**
- ✅ Dashboard avec résumé :
  - Montant payé ce mois
  - Charges en attente
  - Charges en retard
  - Total mensuel
  
- ✅ Gestion complète des charges :
  - Ajouter une nouvelle charge
  - Éditer une charge existante
  - Supprimer une charge
  - Changer le statut (en attente → payé → en retard)
  
- ✅ Filtres :
  - Par catégorie
  - Par statut
  - Par période

- ✅ Categories disponibles :
  - 🌐 Connexion Internet
  - 📄 Papier & Fournitures d'imprimante
  - 📦 Ressources
  - 🛠️ Matériels & Équipements
  - 📌 Autre

---

## 📊 Permissioning

- **Admin** : Accès complet à tous les modules (charges + WhatsApp)
- **Manager/Gérant** : Accès à la gestion des charges et des campagnes WhatsApp
- **Caissière** : Accès en lecture (consultation uniquement)
- **Stand Shawarma** : Sans accès

---

## 📝 Schemas de Validation (Zod)

### CreateOperatingExpenseSchema
```typescript
{
  category: 'internet' | 'paper' | 'resources' | 'equipment' | 'other',
  description: string (1-300 chars),
  amount: number (positif),
  currency: string (défaut: 'XAF'),
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly' | 'once',
  due_date: string (nullable),
  status: 'pending' | 'paid' | 'overdue',
  provider: string (nullable, max 150),
  reference: string (nullable, max 100),
  notes: string (nullable, max 500),
}
```

---

## 🗄️ Base de Données

### Table `operating_expenses`
```sql
CREATE TABLE operating_expenses (
  id UUID PRIMARY KEY,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount NUMERIC(10,2) NOT NULL,
  currency TEXT DEFAULT 'XAF',
  frequency TEXT DEFAULT 'monthly',
  date_recorded TIMESTAMPTZ DEFAULT NOW(),
  due_date TIMESTAMPTZ,
  status TEXT DEFAULT 'pending',
  notes TEXT,
  provider TEXT,
  reference TEXT,
  created_by UUID REFERENCES auth.users(id),
  updated_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indices pour performance
CREATE INDEX idx_operating_expenses_category ON operating_expenses(category);
CREATE INDEX idx_operating_expenses_status ON operating_expenses(status);
CREATE INDEX idx_operating_expenses_date ON operating_expenses(date_recorded DESC);
```

---

## 🚀 Installation

### 1. Appliquer les migrations SQL

Exécuter le fichier dans Supabase SQL Editor :
```bash
# Fichier : sql/ADD_OPERATING_EXPENSES.sql
```

### 2. Redémarrer les services

```bash
# Backend
npm run dev

# Frontend
npm run dev
```

### 3. Vérifier la navigation

- Le nouveau lien "Charges d'exploitation" apparaît dans le menu Configuration
- Les admins et managers peuvent y accéder

---

## 🧪 Test des Fonctionnalités

### Test WhatsApp
1. Aller à `/whatsapp`
2. Cliquer sur "Nouvelle campagne"
3. Entrer : Nom + Message avec {nom} et {points}
4. Sélectionner un segment
5. Cliquer "Créer"
6. La campagne apparaît dans la liste
7. Cliquer sur une campagne pour l'éditer
8. Cliquer l'icône corbeille pour la supprimer

### Test Charges d'Exploitation
1. Aller à `/operating-expenses`
2. Cliquer sur "Nouvelle charge"
3. Remplir le formulaire
4. Cliquer "Ajouter"
5. Les charges apparaissent dans la liste
6. Filtrer par catégorie ou statut
7. Cliquer Edit ou Delete pour modifier/supprimer

---

## 🔐 Sécurité

- ✅ Authentification requise pour tous les endpoints
- ✅ Validation Zod des données entrantes
- ✅ Politiques RLS Supabase activées
- ✅ Seuls les admins peuvent supprimer des charges
- ✅ Logs de `created_by` et `updated_by` pour traçabilité

---

## 📦 Dépendances

Aucune nouvelle dépendance ajoutée. Utilisation des packages existants :
- `hono` - Backend API
- `zod` - Validation
- `@tanstack/react-router` - Frontend routing
- `lucide-react` - Icônes

---

## ✅ Checklist Finale

- [x] Suppression des templates WhatsApp statiques
- [x] Système de campagnes WhatsApp personnalisées
- [x] Table `operating_expenses` en base de données
- [x] Routes API CRUD complètes
- [x] Schemas Zod de validation
- [x] Interface frontend pour charges d'exploitation
- [x] Navigation mise à jour
- [x] Filtres et résumés
- [x] Gestion des permissions
- [x] Aucune erreur TypeScript/Validation

---

## 📞 Support

Pour toute question ou bug, consulter :
- [BARCODE_SYSTEM_GUIDE.md](../BARCODE_SYSTEM_GUIDE.md)
- [DEMARRAGE_LOCAL.md](../DEMARRAGE_LOCAL.md)
