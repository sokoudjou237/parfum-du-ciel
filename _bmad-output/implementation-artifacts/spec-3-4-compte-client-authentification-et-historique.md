---
title: 'Story 3.4 (lot 1) : Compte client — authentification Better Auth, /connexion et historique /compte'
type: 'feature'
created: '2026-11-30'
status: 'done'
baseline_commit: 'ee0219599380a5f4fa46126e0a346e710559a6d2'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Une cliente ne peut ni créer de compte, ni se connecter, ni retrouver ses commandes et précommandes ; `orders.user_id` et `checkout_intents.user_id` ne sont rattachés à aucun utilisateur et l'application n'a aucune authentification.

**Approach:** Installer Better Auth `1.7.28` (adaptateur Drizzle) avec `users`/`sessions`/`accounts`/`verifications`, exposer `/connexion` (inscription, connexion, mot de passe oublié par email) et `/compte` (historique strictement filtré par `user_id`), et rattacher à la cliente connectée les commandes qu'elle passe ensuite.

## Boundaries & Constraints

**Always:**
- Better Auth `1.7.28` + `@better-auth/drizzle-adapter@1.7.28`, e-mail/mot de passe, plugin `nextCookies()` en dernier, `trustedOrigins` = origine de `NEXT_PUBLIC_SITE_URL`, secret `BETTER_AUTH_SECRET` (documenté dans `.env.example` avec `BETTER_AUTH_URL`), tables au pluriel `users`, `sessions`, `accounts`, `verifications` (migration Drizzle générée). `role` (`'CUSTOMER' | 'ADMIN'`) en `additionalFields` : `defaultValue: 'CUSTOMER'`, `input: false` — une inscription ne peut jamais produire `ADMIN`. Mots de passe : collage et gestionnaires autorisés, pas de CAPTCHA, longueur minimale 8 ; hachage par défaut de Better Auth.
- Route `/api/auth/[...all]` (`runtime = 'nodejs'`) : limitation de débit `rate_limits` par IP (`x-real-ip`, clé dédiée, `20` requêtes `POST` / `15 min`), réponse calme au dépassement.
- Mot de passe oublié : envoi par le service d'email du lot 1 de la 3.2 (nouveau type `PASSWORD_RESET`, gabarit `react-email` de la charte, lien `…/connexion/reinitialiser?token=…`, expiration `1 h`, `related_id` = id de la vérification, contrainte `email_logs_type_chk` mise à jour par migration générée) ; réponse identique que le compte existe ou non (anti-énumération) ; une panne d'email ne casse pas la requête.
- FK `orders.user_id -> users(id)` et `checkout_intents.user_id -> users(id)` (`ON DELETE SET NULL`). `POST /api/checkout/initiate-payment` lit la session (sans la rendre obligatoire) et passe `userId` à `initiatePayment` ; `orders.user_id` est renseigné par le webhook depuis l'intent. Une commande invitée antérieure n'est **jamais** rattachée automatiquement à un compte, même si l'email correspond (email non vérifié).
- `/compte` : serveur, `force-dynamic`, `noindex`, redirige vers `/connexion` sans session valide ; liste uniquement `WHERE orders.user_id = session.user.id` (jamais par email) : numéro, date, statut FR (libellés centralisés du suivi), type distinct précommande (`En attente d'arrivage`) / classique, total, lien du reçu Stripe si connu ; bouton de déconnexion. `/connexion` redirige vers `/compte` si déjà connectée. Formulaires accessibles (étiquettes, erreurs `aria-live`, cibles `>= 44×44 px`), sans débordement à `320`/`375`/`1280 px`. AD-1 respecté.

**Never:**
- Export RGPD, anonymisation, `rgpd_requests`, rattachement rétroactif des commandes invitées, vérification d'email obligatoire, connexion sociale, `requireAdmin()`, script `seed-admin`, pages `/admin/*` (Épic 4), factures PDF.
- Secret ou jeton en log, rôle modifiable depuis le client, affichage de commandes d'autres utilisatrices.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Inscription | email valide + mot de passe >= 8 | Compte `CUSTOMER`, session, redirection `/compte` | Email déjà pris -> message calme |
| Élévation de rôle | inscription avec `role: 'ADMIN'` | Compte créé `CUSTOMER`, champ ignoré | N/A |
| Connexion | bons identifiants / mauvais | `/compte` / message générique identique | Limite de débit -> message calme |
| `/compte` sans session | cookie absent/expiré | Redirection vers `/connexion` | N/A |
| Isolation | commande invitée avec le même email | Absente de `/compte` | N/A |
| Achat connecté | `initiate-payment` avec session | `orders.user_id` = utilisatrice après webhook | Sans session : `user_id` nul |
| Mot de passe oublié | email connu / inconnu | Réponse identique ; 1 email `PASSWORD_RESET` si connu | Panne Resend -> `FAILED`, réponse inchangée |
| Rafale auth | `> 20` POST / 15 min / IP | Réponse calme, aucune écriture | N/A |

</frozen-after-approval>

## Code Map

- `package.json`, `src/db/schema/{auth.ts,index.ts,orders.ts,checkout.ts,emails.ts}`, `drizzle/0010_*` -- dépendances, tables d'authentification, FK `user_id`, type `PASSWORD_RESET` (migration générée, jamais éditée).
- `src/lib/auth.ts` (ou `src/infra/auth/*`) et `src/app/api/auth/[...all]/route.ts` -- configuration Better Auth, handler avec limite de débit (modèle `src/app/api/checkout/*/route.ts`, `src/lib/client-ip.ts`) ; `src/lib/container.ts` pour l'envoi d'email.
- `src/emails/password-reset.tsx`, `src/modules/notifications/index.ts` -- gabarit et `sendPasswordReset` (réutiliser `sendOnce`).
- `src/app/api/checkout/initiate-payment/route.ts`, `src/modules/checkout-orders/index.ts` -- session -> `userId` (contexte déjà prévu).
- `src/app/(storefront)/connexion/**`, `src/app/(storefront)/compte/page.tsx`, `src/components/account/*` -- pages et formulaires ; libellés de statut : `src/modules/checkout-orders/tracking.ts` ; lien « Compte » de l'en-tête existant à vérifier.
- `src/modules/checkout-orders/{repository.ts,index.ts}`, `src/infra/db/checkout-repository.ts` -- `listOrdersForUser(userId)` (filtre exclusif `user_id`).
- `.env.example`, `.github/workflows/ci-build-ghcr.yml`, `tests/unit/{auth.test.ts,account.test.ts}`, `tests/e2e/compte.spec.ts` -- configuration, CI Postgres, matrice et E2E `320`/`375`/`1280 px`.

## Tasks & Acceptance

**Execution:**
- [x] `package.json`, `src/db/schema/*`, `drizzle/0010_*` -- Better Auth, tables, FK, type d'email -- socle.
- [x] `src/lib/auth.ts`, `src/app/api/auth/[...all]/route.ts`, `src/emails/password-reset.tsx`, `src/modules/notifications/index.ts`, `src/app/api/checkout/initiate-payment/route.ts` -- authentification, limite de débit, email, rattachement des achats -- `AD-6`/`AD-11`.
- [x] `src/app/(storefront)/connexion/**`, `src/app/(storefront)/compte/page.tsx`, `src/components/account/*`, `src/modules/checkout-orders/*`, `src/infra/db/checkout-repository.ts` -- pages et historique isolé -- `FR21`/`UX`.
- [x] `tests/unit/*`, `tests/e2e/compte.spec.ts`, `.github/workflows/ci-build-ghcr.yml`, `.env.example` -- matrice complète -- `NFR2`/`NFR3`.

**Acceptance Criteria:**
- Given une visiteuse, when elle s'inscrit puis passe une commande connectée, then la commande apparaît dans `/compte` avec le bon statut et type, et aucune commande invitée de même email n'y figure.
- Given n'importe quelle requête d'inscription, de connexion ou de réinitialisation, when les données sont invalides ou inconnues, then la réponse ne révèle ni l'existence du compte ni le rôle, et personne ne peut s'attribuer `ADMIN`.

## Implementation Notes

## Spec Change Log

## Review Triage Log

| ID | Couche | Emplacement | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| BH-1 / EC-5 | blind-hunter, edge-case | « mot de passe oublié » : limite par IP seulement | high | patch | Chaque demande crée une vérification et un email ; des IP distribuées peuvent submerger une adresse (bombardement + quota Resend) ; ajouter une limite par adresse (hash de l'email, 3 / heure) avec réponse identique. |
| BH-9 / EC-claim | blind-hunter | lien de réinitialisation construit sur `NEXT_PUBLIC_SITE_URL` avec repli `localhost` en production | medium | patch | Des emails clients contiendraient `http://localhost:3000` ; en production sans URL de site, ne pas envoyer et journaliser (même règle que les emails du lot 3.2). |
| EC-1 / BH-6 | edge-case, blind-hunter | `getSessionUser` avale toute erreur sans journal | medium | patch | Un secret ou une base défaillants transforment silencieusement les clientes connectées en invitées (commande jamais visible dans `/compte`) ; journaliser une erreur technique sans PII. |
| EC-6 / BH-7 | edge-case, blind-hunter | `BoutonDeconnexion` redirige même si `signOut` échoue | medium | patch | Sur poste partagé la cliente croit être déconnectée alors que la session persiste ; n'afficher le succès qu'à la réussite. |
| EC-7 / BH-8 | edge-case, blind-hunter | nom vide ou espaces, salutation « Bonjour Bonjour, » | low | patch | Correction directe : repli neutre dans le gabarit (« Bonjour, »). |
| VG-1 / EC-claim | verification-gap, edge-case | `userId` de session jusqu'à `checkout_intents.user_id` | high | patch | Le test de route mocke `initiatePayment` et le test PG appelle `reserveCheckoutIntent` : forcer `userId: null` dans `initiatePayment` ne fait échouer aucun test ; `/compte` serait vide pour les connectées. |
| VG-2 | verification-gap | `PASSWORD_RESET` dans `email_logs_type_chk` non testé en PG | high | patch | Retirer la valeur de la migration ne fait échouer aucun test (journal mémoire) ; l'insertion serait rejetée et avalée. |
| EC-2 | edge-case | intent réutilisé après connexion/déconnexion | false | reject | `reserveCheckoutIntent` crée un intent neuf à chaque initiation et libère les précédents ; `user_id` suit toujours la session du moment. |
| EC-3 / EC-4 / BH-14 | edge-case, blind-hunter | échec du limiteur sur la déconnexion, IP absente ou usurpée | low | reject | Panne du store = panne de toute l'application ; même helper et même hypothèse Traefik que le reste (AD-11). |
| EC-9 / BH-8 | edge-case, blind-hunter | pas de pagination ni de lien de suivi dans `/compte` | low | reject | Plafond de 200 commandes largement suffisant ; le suivi invité reste accessible par email. |
| EC-10 | edge-case | durée différente selon compte existant ou non | low | reject | Écart noyé par la latence réseau et l'envoi asynchrone ; réponse identique. |
| EC-11 / BH-10 | edge-case, blind-hunter | migration FK sans purge d'orphelins | false | reject | `user_id` n'a jamais reçu de valeur non nulle (aucune table `users` avant) ; aucune ligne orpheline possible. |
| EC-12 / EC-8 | edge-case | redirection après connexion, message du reset sur erreur 400 | low | reject | Confort d'usage sans effet de sécurité. |
| BH-2 | blind-hunter | secret de repli en environnement non production | false | reject | `isProductionRuntime` retombe sur `NODE_ENV=production` (valeur de tout déploiement Next) : un staging n'utilise pas le secret de dev. |
| EC-claim (inscription) / BH-3 | edge-case, blind-hunter | inscription avec email existant distinguable par le statut HTTP | medium | reject | Inhérent à l'inscription sans vérification d'email, explicitement exclue par le frozen (`Never`) ; l'interface n'expose qu'un message uniforme. Risque accepté, à lever avec la vérification d'email (`deferred-work.md`). |
| BH-4 | blind-hunter | pas de rattachement des commandes invitées | medium | defer | Décision du spec (rattachement en avant seulement, email non vérifié) ; à traiter avec la vérification d'email (`deferred-work.md`). |
| BH-5 / BH-11 / BH-12 / BH-13 | blind-hunter | cycle de vie du compte, politique de mot de passe, cookies de session, URL | low | reject | Hors périmètre de ce lot ou sans effet sécurité démontré. |
| VG-note | verification-gap | identifiant de vérification codé en dur, GET non limités, session d'un utilisateur supprimé | low | reject | Format épinglé par un test PG exécuté en CI ; jeton de réinitialisation aléatoire non devinable ; aucune suppression d'utilisateur dans ce lot. |

## Design Notes

- Le rattachement n'est volontairement qu'**en avant** : un compte non vérifié par email ne doit pas capter d'anciennes commandes invitées (risque d'IDOR par usurpation d'email) ; le rattachement vérifié pourra venir avec la vérification d'email.
- Écart avec `epics.md` : factures PDF remplacées par le reçu Stripe ; export RGPD et anonymisation reportés (`deferred-work.md`).

## Verification

**Commands:**
- `pnpm db:generate && pnpm typecheck && pnpm lint && pnpm test` -- expected: migration propre, 0 erreur, tests verts.
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run tests/unit/auth.test.ts tests/unit/account.test.ts tests/unit/notifications.test.ts tests/unit/ad1-boundaries.test.ts` -- expected: 100 % vert, 0 skippé.
- `pnpm build && pnpm exec playwright test tests/e2e/compte.spec.ts --workers=2` -- expected: build OK, E2E verts sur 3 viewports.
