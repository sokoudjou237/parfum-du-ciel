# Démonstration gratuite sur Render

Ce guide met le site en ligne **gratuitement et sans nom de domaine**, pour le montrer au client et faire des
achats de test. Ce n'est **pas** une mise en production : voir « Limites » ci-dessous.

> Pour la vraie mise en ligne (ventes réelles), suivez `docs/deploiement-staging.md` (Hetzner + Coolify).

## Ce que vous obtenez
- Une adresse `https://parfum-du-ciel-demo.onrender.com` (ou proche) avec certificat.
- Une base PostgreSQL 18 gratuite, en Europe (Francfort).
- Les paiements en **mode test** Stripe.

## Limites à connaître avant de commencer
| Limite | Conséquence |
|---|---|
| Le site s'endort après **15 min** sans visite | La première visite met environ **1 minute** à répondre. |
| La base gratuite **expire 30 jours** après sa création | Les données sont supprimées 14 jours plus tard. Notez la date dans votre agenda. Aucune sauvegarde. |
| Une seule base gratuite par compte Render | Si vous en avez déjà une, supprimez-la ou utilisez un autre compte. |
| 0,1 CPU et 512 Mo de mémoire | Peut être lent. Si le service redémarre en boucle (« Out of memory »), il faudra passer à un plan payant. |
| Pas de tâche planifiée gratuite | La libération des réservations passe par un service extérieur gratuit (étape 6). |
| Render demande de ne pas utiliser le gratuit en production | Réservé aux tests et aux démonstrations. |
| Emails | Sans domaine vérifié, Resend n'envoie qu'à l'adresse de votre compte Resend. |

## 1. Prérequis
1. **Pousser le code sur GitHub** (`git push`) : la CI construit alors l'image
   `ghcr.io/sokoudjou237/parfum-du-ciel:latest`. Vérifiez dans GitHub > Actions que le travail « CI Verify & Build GHCR » est vert
   (le paquet n'apparaît qu'après un premier travail réussi).
2. Un compte **Render** (render.com) et un compte **Stripe** en **mode test**.

## 2. Autoriser Render à télécharger l'image (choisir A **ou** B)
Par défaut, l'image d'un dépôt privé est privée sur GitHub.

**A. Rendre l'image publique (le plus simple pour une démonstration).**
GitHub > votre profil > *Packages* > `parfum-du-ciel` > *Package settings* > *Danger Zone* > *Change visibility* > **Public**.
L'image contient l'application compilée, **jamais les secrets** (ils sont saisis dans Render). Rien d'autre à faire : le
`render.yaml` fourni fonctionne tel quel.

**B. Garder l'image privée.**
1. Créez un jeton GitHub : Settings > Developer settings > Personal access tokens > *Tokens (classic)* > cocher **`read:packages`**.
   Copiez le jeton (il ne s'affiche qu'une fois).
2. Render > *Workspace Settings* > *Container Registry Credentials* > *Add credential* :
   **Name** `ghcr-parfum-du-ciel` (exactement), **Registry** GitHub Container Registry, **Username** votre identifiant GitHub,
   **Personal Access Token** le jeton.
3. Dans `render.yaml`, ajoutez sous la ligne `url:` du service les lignes indiquées dans le commentaire du fichier
   (`creds` / `fromRegistryCreds` / `name: ghcr-parfum-du-ciel`), puis poussez le changement **avant** de créer le Blueprint.

> Si Render affiche `credentials "ghcr-parfum-du-ciel" not found`, c'est que le bloc `creds` est présent alors que
> l'identifiant n'existe pas encore : retirez le bloc (image publique) ou créez l'identifiant.

## 3. Créer le service avec le Blueprint
1. Render > *New +* > **Blueprint** > connecter le dépôt GitHub `sokoudjou237/parfum-du-ciel`.
2. Render lit `render.yaml` et propose un **service web** et une **base de données**. Vérifiez : plan *Free*, région *Frankfurt*.
3. Render demande les valeurs à saisir :
   - `NEXT_PUBLIC_SITE_URL` : `https://parfum-du-ciel-demo.onrender.com` (si Render a ajouté un suffixe au nom, mettez l'adresse affichée sur la page du service, puis corrigez à l'étape 4).
   - `STRIPE_SECRET_KEY` : clé secrète **de test** (`sk_test_…`).
   - `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` : clé publique de test (`pk_test_…`).
   - `STRIPE_WEBHOOK_SECRET` : mettez `whsec_provisoire` pour l'instant (étape 5).
   - `RESEND_API_KEY` et `EMAIL_FROM` : optionnels ; sinon laissez vides ou saisissez `onboarding@resend.dev`.
4. Cliquez sur **Apply**. Les secrets (`BETTER_AUTH_SECRET`, `CHECKOUT_HMAC_SECRET`, `CRON_SECRET`) sont **générés automatiquement**.
5. Attendez que le service passe à **Live** (la première fois, quelques minutes : migrations et données de départ).

## 4. Vérifier l'adresse du site
Ouvrez la page du service : l'adresse `…onrender.com` s'affiche en haut. Si elle diffère de `NEXT_PUBLIC_SITE_URL`,
corrigez la variable (*Environment*) puis *Manual Deploy > Restart service*. Sans adresse correcte, la connexion et
les emails ne fonctionnent pas.

## 5. Webhook Stripe (mode test)
Stripe (mode test) > Développeurs > Webhooks > *Ajouter un point de terminaison* :
- URL : `https://<votre-adresse>/api/webhooks/stripe`
- Événements : `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`
- Copiez le **secret de signature** (`whsec_…`) puis remplacez `STRIPE_WEBHOOK_SECRET` dans Render (*Environment*) et redémarrez le service.

> Le service peut dormir : si Stripe appelle pendant son sommeil, la première tentative peut échouer puis être rejouée.
> Avec le cron de l'étape 6, le service reste éveillé.

## 6. Cron de libération des réservations (service extérieur gratuit)
Sans cela, un panier abandonné garde son stock réservé. Avec un service comme **cron-job.org** (compte gratuit) :
1. Créez une tâche : URL `https://<votre-adresse>/api/internal/cron/expire-reservations`, méthode **POST**.
2. En-tête : `Authorization` = `Bearer <CRON_SECRET>` (copiez `CRON_SECRET` depuis *Environment* dans Render).
3. Fréquence : **chaque minute**.

Cela maintient aussi le service éveillé (environ 744 heures sur les 750 gratuites du mois : un seul service gratuit possible).

## 7. Vérifier
Depuis votre ordinateur, à la racine du projet :
```
CRON_SECRET='<valeur>' scripts/ops/smoke-test.sh https://<votre-adresse> --staging
```
Toutes les lignes doivent afficher `OK`. Puis faites l'**achat de test** décrit dans `docs/deploiement-staging.md`, section 15
(carte `4242 4242 4242 4242`).

## 8. Mettre à jour
Render ne redéploie pas automatiquement quand une nouvelle image `latest` est publiée : *Manual Deploy > Deploy latest reference*.

## 9. Quand la démonstration est terminée
- Supprimez la base et le service (ou laissez-les expirer) : les données de test sont perdues, c'est normal.
- La vraie mise en ligne se fait sur Hetzner + Coolify (`docs/deploiement-staging.md`), puis la bascule de domaine (Story 6.5).

## Dépannage
| Symptôme | Cause probable |
|---|---|
| « Image Pull Failed » | Image privée sans identifiant valide (jeton sans `read:packages`), ou image pas encore publiée par la CI. Le plus simple : rendre l'image publique (étape 2 A). |
| `credentials "ghcr-parfum-du-ciel" not found` | Le fichier `render.yaml` contient un bloc `creds` mais l'identifiant n'existe pas dans Render (étape 2). |
| Le service redémarre sans fin | Mémoire de 512 Mo insuffisante, ou base indisponible : lisez les journaux (*Logs*). |
| Connexion impossible / erreur d'adresse | `NEXT_PUBLIC_SITE_URL` absente ou différente de l'adresse réelle. |
| Paiement non confirmé | Mauvais `STRIPE_WEBHOOK_SECRET` ou URL du webhook incorrecte (regardez la livraison dans Stripe). |
| Premier chargement très lent | Le service dormait : normal, environ 1 minute. |
