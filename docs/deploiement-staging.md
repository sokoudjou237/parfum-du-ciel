# Mettre le site en ligne sur une adresse provisoire (staging)

Ce guide vous accompagne pas à pas, sans connaissance technique, pour installer le serveur et publier le site sur une adresse provisoire de type `https://12-34-56-78.sslip.io`. Le nom de domaine définitif viendra plus tard (Story 6.5).

Temps estimé : 1 h 30 à 2 h. Gardez ce document ouvert à côté du terminal.

Les captures sont décrites en texte : « Capture : ... » indique ce que vous devez voir à l'écran. Les écrans de Hetzner, Coolify et Stripe évoluent : les libellés peuvent différer légèrement de ceux décrits ici.

**Important : aucun compte administrateur (back-office) n'existe encore.** Il arrivera avec la Story 4.1 (`seed-admin`). Le premier démarrage (étape 9) ne crée que les réglages de la boutique, les pages éditoriales et le catalogue.

---

## 1. Comptes et prérequis

1. Un compte **Hetzner Cloud** (https://console.hetzner.cloud). Capture : page d'accueil avec le bouton « Nouveau projet ». Créez un projet nommé `parfum-du-ciel`.
2. Un compte **GitHub** ayant accès au dépôt `sokoudjou237/parfum-du-ciel`. La construction automatique (CI) y publie l'image du site.
3. Une **clé SSH** sur votre ordinateur (sur Mac : ouvrez « Terminal »).
   - Vérifiez si vous en avez une : `ls ~/.ssh/id_ed25519.pub`.
   - Sinon, créez-la : `ssh-keygen -t ed25519 -C "parfum-du-ciel"` (appuyez sur Entrée à chaque question).
   - Affichez-la : `cat ~/.ssh/id_ed25519.pub` et copiez la ligne obtenue (elle commence par `ssh-ed25519`).
4. Un compte **Stripe** en mode test (https://dashboard.stripe.com) et, si vous le souhaitez, un compte **Resend**.

## 2. Créer le serveur

1. Dans Hetzner, projet `parfum-du-ciel` > « Ajouter un serveur ».
2. Emplacement : **Europe** (Nuremberg, Falkenstein ou Helsinki).
3. Image : **Ubuntu** (dernière version LTS).
4. Type : **CX23** (4 Go de mémoire). Capture : la ligne « CX23 » est cochée.
5. Clé SSH : « Ajouter une clé SSH », collez la clé copiée à l'étape 1.
6. Pare-feu : créez un pare-feu autorisant en entrée uniquement les ports **22** (SSH), **80** (HTTP) et **443** (HTTPS), plus le port **8000** **temporairement** (pour la première connexion à Coolify, étape 4 ; vous le fermerez à l'étape 4 bis). Associez ensuite le pare-feu au serveur.
7. Nommez le serveur `parfum-du-ciel-staging` et validez. Notez son **adresse IPv4** (par exemple `12.34.56.78`).
8. Connectez-vous : `ssh root@12.34.56.78` (répondez `yes` à la première connexion).
9. Durcissement recommandé : créez un utilisateur non-root avec droits sudo (`adduser admin` puis `usermod -aG sudo admin`), copiez-y votre clé SSH (`rsync --archive --chown=admin:admin ~/.ssh /home/admin`), vérifiez que `ssh admin@12.34.56.78` fonctionne, puis désactivez la connexion SSH par mot de passe (`PasswordAuthentication no` dans `/etc/ssh/sshd_config`, puis `sudo systemctl restart ssh`).

## 3. Ajouter de la mémoire d'appoint (swap)

Le plus sûr est de copier le script depuis votre ordinateur (dans le dépôt) :

```bash
scp scripts/ops/setup-vps-swap.sh root@12.34.56.78:
ssh root@12.34.56.78 "bash setup-vps-swap.sh"
```

(Alternative : téléchargez-le depuis GitHub en l'épinglant à un commit précis, `.../parfum-du-ciel/<SHA-DU-COMMIT>/scripts/ops/setup-vps-swap.sh`, jamais depuis `main`, puis relisez-le avant de le lancer.) Messages attendus : `[swap] Activated /swapfile (4G).` puis `[swap] vm.swappiness set to 10.`Message attendu : `[swap] Activated /swapfile (4G)`.

## 4. Installer Coolify v4

Coolify est le tableau de bord qui fera tourner le site. Le script ci-dessous est la méthode officielle (`curl | bash`) : il s'exécute avec tous les droits sur le serveur, relisez-le d'abord (https://cdn.coollabs.io/coolify/install.sh).

```bash
curl -fsSL https://cdn.coollabs.io/coolify/install.sh | sudo bash
```

À la fin, le terminal affiche l'adresse `http://12.34.56.78:8000`. Ouvrez-la (le port 8000 est ouvert temporairement dans le pare-feu Hetzner), créez votre compte administrateur avec un **mot de passe robuste**, puis activez la **double authentification (2FA)** dans votre profil. Capture : écran « Bienvenue sur Coolify ». Choisissez « Localhost » comme serveur puis créez un projet `Parfum du Ciel`, environnement `staging`.

## 4 bis. Sécuriser l'accès à Coolify, puis fermer le port 8000

1. Coolify > Settings > Configuration > **Instance's Domain** : saisissez une adresse sslip.io du serveur, différente de celle du site (par exemple `https://coolify.12-34-56-78.sslip.io`), et enregistrez. Coolify obtient un certificat HTTPS.
2. Vérifiez que cette adresse HTTPS s'ouvre et que vous pouvez vous connecter.
3. Seulement ensuite, dans le pare-feu Hetzner, **supprimez la règle du port 8000**.

## 5. Base de données PostgreSQL 18

1. Projet > « Nouvelle ressource » > « Base de données » > **PostgreSQL**, version **18**. Si la liste de Coolify ne propose pas la version 18, créez à la place une ressource « Image Docker » `postgres:18.7-bookworm` (avec `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` et un volume persistant sur `/var/lib/postgresql`), et composez `DATABASE_URL` à partir du nom interne de la ressource.
2. Démarrez-la. Capture : pastille verte « Running ».
3. Dans l'onglet « General », copiez l'**URL interne** (« Postgres URL (internal) »), de la forme `postgres://user:motdepasse@identifiant:5432/postgres`. C'est votre `DATABASE_URL`.

## 6. Application depuis l'image publiée par la CI

1. Vérifiez sur GitHub (onglet Actions) que le workflow « CI Verify & Build GHCR » est vert : il publie `ghcr.io/sokoudjou237/parfum-du-ciel` avec les étiquettes `latest` et `sha-<début du commit>`.
2. Coolify : projet > « Nouvelle ressource » > « Image Docker ». Image : `ghcr.io/sokoudjou237/parfum-du-ciel`, étiquette `latest`.
3. Si l'image est privée : Coolify > « Sources / Registres », ajoutez `ghcr.io` avec votre identifiant GitHub et un jeton personnel (GitHub > Paramètres > Developer settings > Tokens, droit `read:packages`).
4. Port exposé : **3000**. Santé : `/api/health`.

## 7. Adresse provisoire, certificat et protection

1. Dans « Domains » de l'application, saisissez `https://12-34-56-78.sslip.io` (votre IP avec des tirets). sslip.io fait pointer cette adresse vers votre serveur sans achat de domaine.
2. Coolify obtient seul le certificat HTTPS au déploiement (1 à 2 minutes).
3. Variable `APP_ENV=staging` : le site refuse d'être indexé par Google et exige tous ses secrets.
4. Protection par mot de passe (« Authentification HTTP de base » de Coolify) : **laissez-la DÉSACTIVÉE tant que vous testez des paiements.** Elle protège toute l'application, webhook Stripe compris (`/api/webhooks/stripe`) : Stripe ne pourrait plus confirmer les paiements de test. Le staging est protégé par `noindex` (invisible pour Google), par son adresse difficile à deviner, et ne contient que des données de test. Activez-la seulement pendant les périodes sans test de paiement, puis désactivez-la avant le test suivant.
5. Le port 8000 a déjà été refermé à l'étape 4 bis.

## 8. Variables d'environnement

Coolify > application > « Environment Variables ». Générez chaque secret sur votre ordinateur : `openssl rand -hex 32`.

| Variable | Obligatoire | Valeur / effet |
|---|---|---|
| `APP_ENV` | oui | `staging` |
| `DATABASE_URL` | oui | URL interne de l'étape 5 |
| `NEXT_PUBLIC_SITE_URL` | oui | `https://12-34-56-78.sslip.io` (lue à l'exécution : changer la valeur ne demande aucune reconstruction) |
| `BETTER_AUTH_SECRET` | oui | `openssl rand -hex 32` |
| `CHECKOUT_HMAC_SECRET` | oui | `openssl rand -hex 32` |
| `CRON_SECRET` | oui | `openssl rand -hex 32` |
| `STRIPE_SECRET_KEY` | oui | `sk_test_...` |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | oui | `pk_test_...` |
| `STRIPE_WEBHOOK_SECRET` | oui | `whsec_...` (étape 10) |
| `RUN_MIGRATIONS` | oui (`true`) | migrations au démarrage |
| `RUN_SEED` | oui (`false`) | `true` uniquement au tout premier démarrage (étape 9) |
| `RESEND_API_KEY`, `EMAIL_FROM` | optionnel | emails ; sans domaine vérifié, Resend n'envoie qu'à l'adresse du compte (étape 12) |
| `R2_PUBLIC_BASE_URL` | optionnel | images publiques (CDN R2) |
| `BETTER_AUTH_URL` | optionnel | par défaut `NEXT_PUBLIC_SITE_URL` |
| `BETTER_AUTH_TRUSTED_ORIGINS` | optionnel | laisser vide |
| `NEXT_PUBLIC_YOUTUBE_URL` | optionnel | lien sortant vers la chaîne YouTube |
| `R2_ENDPOINT_URL`, `R2_PRIVATE_BUCKET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `BACKUP_ENCRYPTION_KEY`, `BACKUP_RETENTION_DAYS` | optionnel | sauvegarde quotidienne chiffrée |

Sans `BETTER_AUTH_SECRET`, `CHECKOUT_HMAC_SECRET` ou `CRON_SECRET`, le site refuse volontairement de fonctionner en `staging`.

## 9. Premier démarrage

1. Mettez `RUN_SEED=true`, puis « Deploy ». Capture : journal « [boot] Migrations applied. » puis « Running idempotent store_settings seed... ».
2. Quand l'application est « Healthy », remettez **`RUN_SEED=false`** et redéployez.
3. Contrôle rapide : ouvrez `https://12-34-56-78.sslip.io/api/health`.
4. Rappel : ce démarrage ne crée aucun compte administrateur (Story 4.1).

## 10. Webhook Stripe (mode test)

1. Stripe (mode test) > Développeurs > Webhooks > « Ajouter un endpoint ».
2. URL : `https://12-34-56-78.sslip.io/api/webhooks/stripe`.
3. Événements : `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`.
4. Copiez le « Secret de signature » (`whsec_...`) dans `STRIPE_WEBHOOK_SECRET`, puis redéployez.

## 11. Tâche planifiée (libération des réservations)

Coolify > application > « Scheduled Tasks » > ajouter :

- Fréquence : `* * * * *` (chaque minute)
- Commande :

```bash
curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/internal/cron/expire-reservations
```

(La commande s'exécute dans le conteneur, où `CRON_SECRET` est disponible. À défaut, utilisez l'adresse publique.)

Pour confirmer que la tâche tourne : Coolify > « Scheduled Tasks » > la tâche > « Execution log » ; chaque minute doit apparaître une exécution réussie.

## 12. Limites sans nom de domaine

- **Resend** : sans domaine vérifié, les emails ne partent qu'à l'adresse de votre compte Resend. Les emails clients ne seront donc pas reçus avant la Story 6.5.
- **Apple Pay** : indisponible tant que le domaine définitif n'est pas enregistré.
- Le certificat et l'adresse sslip.io sont provisoires ; l'adresse change si l'IP du serveur change.

## 13. Vérifier le déploiement

Sur votre ordinateur, dans le dépôt :

```bash
CRON_SECRET='votre-secret' scripts/ops/smoke-test.sh https://12-34-56-78.sslip.io --staging
```

- Passez le secret par la variable `CRON_SECRET` plutôt que par `--cron-secret` (les arguments d'une commande sont visibles par les autres utilisateurs de la machine).
- `--staging` exige l'en-tête `noindex` ; n'utilisez pas cette option pour la production.
- Si vous avez activé la protection par mot de passe : ajoutez `--user utilisateur:motdepasse`.
- La vérification du cron avec secret ne fait qu'expirer les réservations échues : elle est sans danger.

Chaque ligne affiche `OK` ou `ÉCHEC` avec la cause ; le code de sortie est `0` si tout passe.

### Dépannage

| Symptôme | Piste |
|---|---|
| Application « Unhealthy » | Journaux Coolify : `DATABASE_URL` incorrecte, ou secret manquant (`BETTER_AUTH_SECRET is required`). |
| Certificat non émis | Ports 80 et 443 ouverts dans le pare-feu ; adresse sslip.io avec des tirets. |
| `/api/health` en erreur | La base n'est pas démarrée ou l'URL interne est mauvaise. |
| Webhook en `500` | `STRIPE_WEBHOOK_SECRET` absent ou base inaccessible. |
| Cron en `401` avec secret | `CRON_SECRET` différent entre l'application et la commande. |
| Liens d'emails vers `localhost` | `NEXT_PUBLIC_SITE_URL` vide : renseignez-la et redéployez. |
| Mémoire saturée au build | Vérifiez le swap (`swapon --show`). |

## 14. Mettre à jour, revenir en arrière, sauvegarder

- **Mettre à jour** : après une CI verte, Coolify > application > « Redeploy » (avec `latest`, l'image la plus récente est récupérée).
- **Stabilité** : pour éviter les surprises, indiquez une étiquette précise `sha-<commit>` à la place de `latest` dans la configuration de l'image, et changez-la à chaque mise à jour voulue.
- **Revenir en arrière** : remettez l'ancienne étiquette `sha-...` et redéployez. Les migrations de base ne se défont pas : en cas de doute, restaurez d'abord une sauvegarde.
- **Instantanés Hetzner** : console Hetzner > serveur > « Snapshots » > « Créer un instantané » avant toute opération risquée.
- **Sauvegarde PostgreSQL** : Coolify > la base > « Backups » > planifiez une sauvegarde quotidienne (et si possible un stockage S3/R2).

## 15. Achat de test de bout en bout

1. Sur le site, ajoutez un produit au panier et passez la commande avec la carte de test Stripe `4242 4242 4242 4242` (date future, CVC et code postal quelconques).
2. Stripe (mode test) > Développeurs > Webhooks > votre endpoint : la livraison de `payment_intent.succeeded` doit afficher **200**.
3. Ouvrez `/suivi` et retrouvez la commande avec son numéro et votre email.
4. Testez « Mot de passe oublié » depuis `/connexion`. Sans domaine, Resend n'envoie qu'à l'adresse email du propriétaire du compte Resend : utilisez celle-ci pour le test.

## 16. Et ensuite ?

Quand le nom de domaine définitif est acheté, la **Story 6.5** couvre : domaine, redirection, DNS, domaine d'envoi Resend, Apple Pay et achat de test bout en bout.

> **Démonstration gratuite sans serveur :** pour montrer le site au client pendant quelques semaines, voir `docs/deploiement-render-demo.md` (Render, gratuit, données de test uniquement).
