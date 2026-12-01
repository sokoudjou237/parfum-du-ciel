---
title: 'Story 6.4 : Déploiement sur adresse provisoire (staging) et guide d''installation du serveur'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: '2e4e11a8523b2d2bfab0f6529efc450fc593f752'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-6-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Aucun serveur n'existe et le site ne peut pas être mis en ligne sans nom de domaine : `NEXT_PUBLIC_SITE_URL` est figée à la compilation de l'image, `APP_ENV=staging` retombe sur des secrets de développement publics, et rien ne guide la créatrice dans l'installation du serveur ni ne vérifie un déploiement.

**Approach:** Rendre l'adresse publique configurable à l'exécution, traiter `staging` comme la production pour les secrets et les cookies, livrer un guide pas à pas (serveur Hetzner, Coolify, PostgreSQL, image GHCR, adresse `sslip.io`, Stripe test, cron) et un script de vérification d'un déploiement.

## Boundaries & Constraints

**Always:**
- Adresse publique à l'exécution : un module serveur unique `src/lib/site-url.ts` lit `NEXT_PUBLIC_SITE_URL` par clé dynamique (`process.env[KEY]`, jamais en dur) et renvoie l'origine validée (`http`/`https`), utilisé par `src/lib/auth.ts` (origine, liens, `trustedOrigins`) et `src/modules/checkout-orders/index.ts` (liens des emails), avec le comportement actuel : repli `http://localhost:3000` hors environnement strict, refus d'envoi d'email en environnement strict si absente. Changer la variable sur le serveur ne demande pas de reconstruire l'image.
- Environnement strict : `isProductionRuntime()` (et les contrôles équivalents des secrets, cookies `Secure`, liens d'email) considère `APP_ENV=production` **et** `APP_ENV=staging` comme stricts ; `development`/`test` inchangés. `BETTER_AUTH_SECRET`, `CHECKOUT_HMAC_SECRET`, `CRON_SECRET` sont donc obligatoires en `staging`.
- Guide `docs/deploiement-staging.md`, en français pour une lectrice non technique, étapes numérotées avec captures décrites en texte : (1) comptes et prérequis (Hetzner, GitHub `sokoudjou237/parfum-du-ciel`, clé SSH) ; (2) création du serveur `CX23` Europe, Ubuntu LTS, pare-feu (22, 80, 443) ; (3) swap via `scripts/ops/setup-vps-swap.sh` ; (4) installation de Coolify v4 ; (5) ressource PostgreSQL 18 gérée par Coolify et `DATABASE_URL` interne ; (6) application depuis l'image `ghcr.io/sokoudjou237/parfum-du-ciel` publiée par la CI (accès au registre si privé) ; (7) adresse provisoire `https://…sslip.io` avec certificat, `APP_ENV=staging`, protection par mot de passe de l'application ; (8) tableau des variables (obligatoires / optionnelles, avec génération des secrets par `openssl rand -hex 32`) ; (9) premier démarrage avec `RUN_SEED=true` puis retour à `false` ; (10) webhook Stripe en mode test (URL, événements `payment_intent.succeeded`/`payment_failed`/`canceled`, secret de signature) ; (11) tâche planifiée Coolify chaque minute appelant `/api/internal/cron/expire-reservations` avec `Authorization: Bearer $CRON_SECRET` ; (12) limites sans domaine (Resend n'envoie qu'à l'adresse du compte, Apple Pay indisponible) ; (13) dépannage ; (14) passage à la Story 6.5.
- `scripts/ops/smoke-test.sh <url> [--cron-secret ...]` (curl, `set -euo pipefail`, sortie claire OK/ÉCHEC) vérifie : `/api/health` 200 ; `/`, `/boutique`, `/suivi`, `/connexion` 200 ; `POST /api/webhooks/stripe` sans signature -> `400` (jamais `500`) ; `POST /api/internal/cron/expire-reservations` sans secret -> `401` ; en-têtes `Content-Security-Policy` et `X-Content-Type-Options` présents ; `X-Robots-Tag: noindex` si `APP_ENV=staging` ; avec le secret fourni, le cron répond `200`. Aucun secret dans les logs.
- `.env.example` : section « Staging / production » listant toutes les variables, leur caractère obligatoire et leur effet ; mise à jour de `compose.yaml` seulement si nécessaire à la lecture à l'exécution de l'adresse.

**Never:**
- Nom de domaine définitif, redirection de la version sans accent, enregistrement Apple Pay, configuration DNS ou domaine Resend (Story 6.5) ; modification de la logique d'achat ; secrets réels ou clés Stripe dans le dépôt.
- Exécuter des commandes sur un serveur ou ouvrir des comptes à la place de la créatrice.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Adresse changée | `NEXT_PUBLIC_SITE_URL` modifiée sans rebuild | Liens d'emails et origines d'authentification suivent la nouvelle valeur | N/A |
| Staging sans secret | `APP_ENV=staging`, `BETTER_AUTH_SECRET` absent | Démarrage de l'authentification refusé (erreur claire) | Pas de secret de repli public |
| Staging sans adresse | `APP_ENV=staging`, adresse absente | Aucun email avec lien `localhost` ; erreur technique journalisée | N/A |
| Développement | `APP_ENV=development` | Comportement actuel (replis locaux) | N/A |
| Smoke test nominal | déploiement sain | Toutes les vérifications OK, code de sortie `0` | N/A |
| Smoke test en échec | webhook en `500` ou cron sans secret en `200` | Ligne ÉCHEC explicite, code de sortie `1` | N/A |
| Staging noindex | `APP_ENV=staging` | `X-Robots-Tag: noindex, nofollow` sur les pages | N/A |

</frozen-after-approval>

## Code Map

- `src/lib/site-url.ts` (nouveau) -- lecture dynamique et validation de l'origine ; consommé par `src/lib/auth.ts` (l.33-35, 123) et `src/modules/checkout-orders/index.ts` (l.323, 1169, 1193, 1317 : `getSiteUrl`).
- `src/modules/checkout-orders/crypto.ts` (`isProductionRuntime`, `resolveCheckoutHmacSecret`) et `src/lib/auth.ts` (`resolveAuthSecret`, cookies `Secure`) -- étendre la notion d'environnement strict à `staging` ; vérifier les autres lecteurs de `APP_ENV` (`src/proxy.ts`, `next.config.ts`).
- `docs/deploiement-staging.md` (nouveau dossier `docs/`), `scripts/ops/smoke-test.sh`, `.env.example`, `Dockerfile`/`compose.yaml` (`ARG NEXT_PUBLIC_SITE_URL` à ne plus supposer figé), `scripts/ops/setup-vps-swap.sh` et `.github/workflows/ci-build-ghcr.yml` (image `ghcr.io/${{ github.repository }}`, tags) -- à documenter sans les réécrire.
- `tests/unit/{site-url.test.ts,auth.test.ts,checkout-payment-api.test.ts}` et un test d'intégration du script (`tests/unit/smoke-test-script.test.ts`, serveur HTTP local factice) -- matrice complète ; `ad1-boundaries.test.ts` doit rester vert.

## Tasks & Acceptance

**Execution:**
- [x] `src/lib/site-url.ts`, `src/lib/auth.ts`, `src/modules/checkout-orders/{crypto.ts,index.ts}` -- adresse lue à l'exécution, `staging` strict -- `AD-13`.
- [x] `docs/deploiement-staging.md`, `.env.example` -- guide pas à pas et variables -- `NFR8`.
- [x] `scripts/ops/smoke-test.sh` -- vérifications de déploiement -- `AD-10`.
- [x] `tests/unit/*` -- matrice complète dont l'exécution du script contre un faux serveur -- `NFR10`.

**Acceptance Criteria:**
- Given une image déjà construite, when la variable `NEXT_PUBLIC_SITE_URL` change sur le serveur, then les liens d'emails et les origines d'authentification utilisent la nouvelle adresse sans reconstruction, et `staging` refuse de démarrer sans ses secrets.
- Given le guide suivi pas à pas, when la créatrice lance `scripts/ops/smoke-test.sh` sur son adresse provisoire, then toutes les vérifications passent ou indiquent précisément laquelle échoue.

## Implementation Notes

## Spec Change Log

## Review Triage Log

| ID | Couche | Emplacement | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| BH-1 / EC-guide | blind-hunter, edge-case | guide 7.4 : mot de passe d'application vs webhook Stripe | high | patch | Le mot de passe Coolify protège tout le site, y compris `/api/webhooks/stripe` : les paiements ne seraient jamais confirmés. Rendre la consigne sans ambiguïté (facultatif, à ne pas activer pendant les tests de paiement) et ajouter `--user` au script. |
| BH-3 / EC-guide | blind-hunter, edge-case | guide : port 8000 jamais ouvert puis fermé, domaine propre de Coolify non expliqué | high | patch | Risque de se verrouiller hors du tableau de bord ; décrire l'ouverture temporaire du port 8000, la définition de l'adresse de Coolify, la double authentification et le mot de passe fort. |
| BH-2 | blind-hunter | guide : aucun compte administrateur évoqué | medium | patch | Après le seed, rien n'explique comment accéder à l'administration : préciser qu'aucun compte admin n'existe avant la Story 4.1. |
| BH-4 | blind-hunter | affirmations du guide non vérifiées (sortie du script de swap, étiquettes de la CI, PostgreSQL 18 dans Coolify, libellés des écrans) | medium | patch | Vérifier la sortie et les tags dans le dépôt, proposer l'image `postgres:18.7-bookworm` comme ressource Docker si Coolify n'offre pas la version 18, et signaler que les écrans évoluent. |
| BH-7 | blind-hunter | pas de mise à jour, retour arrière ni sauvegarde dans le guide | medium | patch | L'application tourne sur `latest` avec de vraies commandes ; ajouter redéploiement, épinglage d'un tag `sha-…`, retour arrière, snapshots Hetzner et sauvegarde PostgreSQL de Coolify. |
| BH-8 | blind-hunter | pas d'achat de test dans le guide | medium | patch | Ajouter l'achat test (carte `4242 4242 4242 4242`), la vérification du `200` du webhook dans Stripe, l'ordre dans `/suivi` et un test de mot de passe oublié. |
| BH-9 / EC-guide | blind-hunter, edge-case | guide : scripts exécutés en `root` depuis `main`, cron sans moyen de vérifier son exécution, `.env.example` et guide en désaccord | medium | patch | Épingler le script à un commit, recommander un utilisateur non root, indiquer le journal d'exécution de Coolify, harmoniser les variables obligatoires entre guide et `.env.example`. |
| BH-10 / VG-note / EC | blind-hunter, verification-gap, edge-case | seuls 3 fichiers gardés contre `NEXT_PUBLIC_*` littéral | high | patch | Le même défaut (valeur figée à la compilation) a déjà touché la clé Stripe sans garde ; test parcourant tout `src` côté serveur (fichiers sans `'use client'`). |
| BH-11 / EC-12 | blind-hunter, edge-case | authentification en `staging` sans adresse : repli silencieux sur `localhost` | high | patch | Origines de confiance et cookies sur `localhost` sans erreur nette ; en environnement strict, lever une erreur claire à la création de l'authentification. |
| EC-script | edge-case | `smoke-test.sh` : code `000000`, `--cron-secret` dans `argv`, `noindex` dépendant de `APP_ENV` local, pas d'indice sur échec TLS ou `STRIPE_WEBHOOK_SECRET` | medium | patch | Messages d'échec trompeurs et faux ÉCHEC possibles ; extraire le code HTTP proprement, attendre `--staging` explicite, recommander la variable d'environnement, ajouter des indices et `--user`. |
| VG-1 | verification-gap | chemin par défaut de `resolveSiteUrl` (sans `getSiteUrl` injecté) non testé | high | patch | Tous les tests injectent `getSiteUrl` : revenir à une valeur figée ou à `undefined` ne fait échouer aucun test ; tester avec `vi.stubEnv`, y compris `staging` sans adresse. |
| VG-2 | verification-gap | clé publique Stripe lue dynamiquement dans `commande/page.tsx` non testée | high | patch | Revenir au littéral n'échoue aucun test : la CI livrerait une clé vide et les paiements s'arrêteraient ; tester le rendu de la page avec variable simulée. |
| EC-proxy / VG-note | edge-case, verification-gap | `proxy.ts` compare `APP_ENV === 'staging'` exactement | medium | patch | `Staging` serait strict pour les secrets mais sans en-tête `noindex` ; normaliser en minuscules comme `isProductionRuntime`. |
| EC-tests | edge-case | tests du script : pas de gestionnaire `error`, serveur de test sans `closeAllConnections` | low | patch | Évite des blocages de test ; correction directe. |
| BH-5 | blind-hunter | « aucun code `noindex` dans le diff » | false | reject | `src/proxy.ts` posait déjà `X-Robots-Tag: noindex, nofollow` pour `APP_ENV=staging` ; vérifié par le smoke test contre un vrai serveur compilé (11 vérifications OK). |
| BH-6 | blind-hunter | `curl` absent de l'image pour la tâche cron | false | reject | L'image utilise `curl` pour son propre `HEALTHCHECK` (Dockerfile) : il est présent. |
| BH-12 / EC | blind-hunter, edge-case | claims cron fail-fast au démarrage, cookies `Secure` explicites, Stripe `staging` | low | reject | La route de cron renvoie `500` explicite si le secret manque (détecté par le smoke test) ; cookies sécurisés par Better Auth sur `https` ; aucune garde supplémentaire réservée à la production n'existe pour les clés Stripe de test. |
| BH-13 | blind-hunter | smoke test : TLS, HSTS, redirections, routes fixes | low | reject | Hors périmètre ; le test vérifie l'essentiel et signale l'échec de connexion. |
| VG-note / EC-14 | verification-gap, edge-case | clé Stripe vide en `staging`, alias `APP_ENV` inconnus | low | reject | Le guide impose la clé ; un alias inconnu relève de la configuration du serveur. |

## Design Notes

- `NEXT_PUBLIC_*` est remplacée à la compilation y compris côté serveur : sans lecture par clé dynamique, l'adresse provisoire resterait gravée dans l'image CI et la bascule de la Story 6.5 exigerait une reconstruction.
- `staging` doit être strict : sinon un oubli de secret ferait signer des cookies et des liens avec des valeurs de développement publiques sur un serveur accessible depuis Internet.

## Verification

**Commands:**
- `pnpm typecheck && pnpm lint && pnpm test` -- expected: 0 erreur, tests verts.
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run tests/unit/site-url.test.ts tests/unit/auth.test.ts tests/unit/smoke-test-script.test.ts tests/unit/ad1-boundaries.test.ts` -- expected: 100 % vert, 0 skippé.
- `bash -n scripts/ops/smoke-test.sh` puis, serveur local démarré (`pnpm build` + standalone), `scripts/ops/smoke-test.sh http://127.0.0.1:3000` -- expected: toutes les vérifications OK.
