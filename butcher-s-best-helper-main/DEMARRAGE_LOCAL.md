# Démarrage local — Boucherie Delba

## Ce dont vous avez besoin

- Un ordinateur avec internet
- Node.js installé (télécharger sur https://nodejs.org — version LTS)
- Un compte Supabase (déjà créé, credentials dans le fichier `.env`)

> ⚠️ XAMPP n'est PAS nécessaire. La base de données est hébergée sur Supabase (cloud).
> Node.js remplace le rôle de serveur local.

---

## Étape 1 — Préparer la base de données (une seule fois)

1. Aller sur **https://supabase.com** → se connecter
2. Ouvrir le projet **uwkhiibopozlzsvuwftc**
3. Cliquer sur **SQL Editor** dans le menu gauche
4. Cliquer **New query**
5. Copier-coller tout le contenu du fichier `sql/SETUP_COMPLET.sql`
6. Cliquer **Run** (bouton vert)
7. Attendre le message : _"Success. No rows returned"_

✅ La base de données est prête.

---

## Étape 2 — Créer votre compte administrateur (une seule fois)

1. Dans Supabase → **Authentication** → **Users**
2. Cliquer **Add user** → **Create new user**
3. Saisir votre email et un mot de passe fort → **Create user**
4. Copier l'**UUID** de l'utilisateur créé (colonne "User UID")
5. Retourner dans **SQL Editor** → New query → coller et exécuter :

```sql
UPDATE public.user_roles
SET role = 'admin'
WHERE user_id = 'COLLER-VOTRE-UUID-ICI';
```

✅ Votre compte est administrateur.

---

## Étape 3 — Lancer l'application (à chaque fois)

Ouvrir un terminal dans le dossier du projet et exécuter :

```bash
npm install
npm run dev
```

Puis ouvrir votre navigateur sur : **http://localhost:5173**

Se connecter avec l'email et mot de passe créés à l'étape 2.

---

## Étape 4 — Configurer la boutique

Au premier lancement :
1. Aller dans **Paramètres** (icône en bas de la barre latérale)
2. Renseigner :
   - Nom de la boutique
   - Numéro de téléphone
   - Numéro WhatsApp
   - Adresse
   - Taux TVA (0% si non applicable)
   - Règles de fidélité

---

## Étape 5 — Ajouter vos produits

1. Aller dans **Produits** → **Nouveau produit**
2. Renseigner : nom, catégorie, unité (kg ou pièce), prix d'achat, prix de vente, seuil d'alerte stock
3. Répéter pour tous vos produits

---

## Raccourcis clavier terminal

| Action | Commande |
|--------|----------|
| Lancer l'app | `npm run dev` |
| Arrêter l'app | `Ctrl + C` dans le terminal |
| Relancer après modification | L'app se recharge automatiquement |

---

## En cas de problème

| Problème | Solution |
|----------|----------|
| "command not found: npm" | Installer Node.js sur https://nodejs.org |
| Page blanche au chargement | Vérifier que le SQL a bien été exécuté (Étape 1) |
| "Email ou mot de passe incorrect" | Vérifier les identifiants dans Supabase > Authentication |
| Erreur de connexion Supabase | Vérifier que le fichier `.env` est bien dans le dossier du projet |
