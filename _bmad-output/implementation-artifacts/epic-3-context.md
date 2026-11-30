# Epic 3 Context: Facturation PDF, Emails Transactionnels, Suivi Invité & Espace Client RGPD

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Livrer le service après-paiement de PARFUM DU CIEL : factures PDF séquentielles immuables archivées 10 ans en stockage privé et avoirs en cas de remboursement, les 7 notifications email transactionnelles contractuelles, un suivi de commande invité protégé contre l'énumération et l'IDOR (`/suivi`, `/suivi/[token]`) avec téléchargement sécurisé de facture, et un compte client facultatif (`/connexion`, `/compte`) avec historique, export RGPD et anonymisation.

## Stories

- Story 3.1: Facturation PDF séquentielle immuable, outbox R2 privé (10 ans) et avoirs comptables
- Story 3.2: Notifications email transactionnelles Resend (`react-email v6`) et alerte seuil bas
- Story 3.3: Suivi invité anti-énumération (`/suivi`, `/suivi/[token]`) et téléchargement facture sécurisé
- Story 3.4: Compte client facultatif (`/connexion`, `/compte`), historique et droits RGPD

## Requirements & Constraints

- Numérotation sans rupture `PDC-AAAA-NNNNNN` pour les factures et `AV-AAAA-NNNNNN` pour les avoirs (année `Europe/Paris`) ; un avoir ne modifie jamais la facture d'origine. Mention `art. 293 B du CGI` par défaut, ventilation HT/TVA/TTC si TVA activée ; le régime fixé au jour de l'émission ne change plus rétroactivement.
- Montants en centimes entiers, taux en points de base ; archivage privé immuable 10 ans.
- Le snapshot de facture ne contient que les mentions comptables légales (pas de téléphone ni d'adresse de livraison distincte).
- 7 emails : confirmation commande/précommande (facture PDF + lien suivi), échec/expiration CB (lien de reprise), passage `SHIPPED`/`READY_FOR_PICKUP`, annulation/remboursement (dont remboursement auto sur 3DS2 tardif), création compte/mot de passe oublié, alerte admin nouvelle commande, alerte admin seuil bas.
- L'alerte seuil bas ne part qu'au franchissement descendant exact (précédent > seuil et nouveau <= seuil) sur le pool actif (stock ou quota précommande restant), pour éviter les doublons.
- Suivi : réponse neutre identique pour toute combinaison invalide ou expirée (jamais d'indication d'existence d'un numéro ou email), avec lien vers `/contact` ; rate limiting persistant par IP ; token 256 bits ; vérification secondaire (email ou code postal) avant d'exposer adresse complète, consignes de retrait Toulouse ou facture.
- Le téléchargement PDF n'est autorisé qu'à l'admin, au propriétaire connecté ou au porteur d'un cookie signé valide ; jamais de token en URL.
- Compte : `/compte` filtre strictement par `user_id` de session (jamais par email invité non vérifié) ; le rôle ne peut pas être fixé via l'API d'inscription ; mots de passe collables, aucun CAPTCHA.
- Anonymisation refusée (report intégral) tant qu'une commande liée est encore `PAID` ou `PREORDER_PAID` ; sinon une seule transaction anonymise les données personnelles tout en conservant montants, lignes, CGV et le PDF comptable (accessible en admin uniquement), puis déconnecte la cliente.
- Pas de PII en clair dans les logs ; accessibilité WCAG 2.2 AA (cibles >= 44 px, focus visible, `aria-live="polite"` pour les réponses neutres).

## Technical Decisions

- Tables `invoice_counters` (par année fiscale, dernier numéro facture et avoir) et `invoices` (type `INVOICE`/`CREDIT_NOTE`, numéro unique, `pdf_status` `PENDING`/`UPLOADED`, clé R2 privée, snapshot JSON, liaison facture d'origine) ; ports `PdfRenderer` (`@react-pdf/renderer 4.9.0`, runtime `nodejs`, `serverExternalPackages`) et `ObjectStorage` (Cloudflare R2 via `S3Client`, checksums en `WHEN_REQUIRED`).
- Le numéro est attribué dans la transaction SQL courte du webhook (compteur verrouillé en dernier) ; le rendu PDF et l'upload R2 se font hors transaction, avec rattrapage par le cron 60 s et génération paresseuse idempotente à la première lecture si encore `PENDING`.
- Emails : port `EmailSender`, adaptateur Resend (`resend 6.40.0`, `react-email 6.11.16`), table `email_logs` (type, destinataire, statut, id Resend) ; envoi asynchrone hors transactions de verrouillage.
- Suivi : endpoint `GET /api/invoices/[orderNumber]` (runtime `nodejs`, `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`) ; cookie HMAC-SHA256 `HttpOnly; Secure; SameSite=Lax; Path=/api/invoices`, TTL 15 min, scope `orderId` ; pages de suivi en `Referrer-Policy: no-referrer` et `X-Robots-Tag: noindex` ; IP via `x-real-ip` (Traefik) ; table `rate_limits`.
- Auth : Better Auth `1.7.28` + `@better-auth/drizzle-adapter 1.7.28`, `nextCookies()` en dernier plugin, `trustedOrigins` Traefik, `role` en `additionalFields` (défaut `CUSTOMER`, `input: false`) ; tables `users`, `sessions`, `accounts`, `verifications`, `rgpd_requests` ; ajout des FK `user_id` sur `checkout_intents` et `orders` ; module `src/modules/customers-rgpd/`.
- Anonymisation : email remplacé par `anonymized-[uuid]@anonymized.invalid`, purge sessions/comptes/vérifications, effacement des données personnelles et adresses des commandes, `tracking_token_hash = NULL`, purge des `checkout_intents` liés et `contact_requests` clos, pseudonymisation de `email_logs.recipient_email`.
- Validation de smoke test via `next build` (`standalone`) et tests Vitest.

## UX & Interaction Patterns

- `/suivi` : formulaire n° de commande (`CMD-...`) + email ou code postal ; `/suivi/[token]` : vérification secondaire puis détail, frise d'état, facture PDF, lien rapide d'avis sur commande finalisée ; formulaire de renvoi de lien en cas de token invalide.
- `/compte` : redirection vers `/connexion` si non authentifié ; précommandes (`En attente d'arrivage`) distinguées visuellement des commandes classiques ; onglet « Données personnelles & RGPD » avec export JSON.
- Dialog d'anonymisation : focus initial sur `Annuler`, rappel de conservation comptable 10 ans, case de confirmation explicite.
- Emails de marque blanc/doré/rose poudré ; états vides/erreurs conservant les saisies.

## Cross-Story Dependencies

- 3.1 dépend du webhook Stripe et du cron 60 s de l'Épic 2 (stories 2.4, 2.5) ; les remboursements, dont celui du 3DS2 tardif, déclenchent les avoirs.
- 3.2 joint la facture de 3.1 et le lien de suivi de 3.3, et utilise le lien de reprise `/commande/reprise/[token]` de l'Épic 2 ; la création de compte/mot de passe oublié dépend de l'auth de 3.4.
- 3.3 et 3.4 consomment l'endpoint de téléchargement de facture (propriétaire connecté, cookie HMAC ou admin).
- L'Épic 4 (admin commandes, remboursements/avoirs, RGPD) et l'Épic 5 (avis vérifiés, favoris au compte) s'appuient sur ces briques.
