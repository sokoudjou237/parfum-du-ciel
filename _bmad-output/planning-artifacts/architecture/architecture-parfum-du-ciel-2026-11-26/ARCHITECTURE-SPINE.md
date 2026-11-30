---
name: 'PARFUM DU CIEL'
type: architecture-spine
purpose: build-substrate
altitude: feature
paradigm: 'monolithe-modulaire-par-domaines'
scope: 'Boutique e-commerce PARFUM DU CIEL (agendas et calendriers 2027, précommandes, back-office sans développeur)'
status: final
created: '2026-11-26'
updated: '2026-11-27'
binds:
  - CAP-1
  - CAP-2
  - CAP-3
  - CAP-4
  - CAP-5
  - CAP-6
  - CAP-7
  - CAP-8
  - CAP-9
  - CAP-10
  - CAP-11
sources:
  - ../../../specs/spec-ecommerce-agendas-calendriers/SPEC.md
  - ../../../specs/spec-ecommerce-agendas-calendriers/pricing-shipping-and-stock-rules.md
  - ../../../specs/spec-ecommerce-agendas-calendriers/payment-compliance-and-notifications.md
  - ../../../specs/spec-ecommerce-agendas-calendriers/editorial-banners-and-pages-rules.md
  - ../../../specs/spec-ecommerce-agendas-calendriers/brand-and-design-direction.md
companions:
  - ../../ux-designs/ux-chlorophyll-2026-11-26/DESIGN.md
  - ../../ux-designs/ux-chlorophyll-2026-11-26/EXPERIENCE.md
---

# Architecture Spine — PARFUM DU CIEL

## Design Paradigm

Monolithe modulaire par domaines métier (*Clean / Hexagonal light*) exécuté dans un unique serveur **Next.js 16 App Router** (Node.js `output: 'standalone'`) adossé à **PostgreSQL 18**. Chaque domaine métier (`catalog`, `pricing-shipping`, `inventory`, `checkout-orders`, `invoicing`, `editorial`, `customers-rgpd`, `wishlist`, `reviews`, `settings`) encapsule ses règles et requêtes Drizzle derrière un point d'entrée unique (`src/modules/[domaine]/index.ts`), tandis que les services externes (paiement CB, stockage objet, email transactionnel, rendu PDF) passent exclusivement par des interfaces TypeScript (*ports*) injectées depuis la racine d'application.

## Invariants & Rules

```mermaid
flowchart TB
    UI["Interfaces Next.js App Router (Storefront & /admin) + API Routes + Racine de câblage"]
    subgraph MOD["Modules Domaine (src/modules/*/index.ts)"]
        CAT["catalog"]
        PRC["pricing-shipping"]
        INV["inventory"]
        ORD["checkout-orders"]
        FAC["invoicing"]
        EDT["editorial"]
        CUS["customers-rgpd"]
        WSH["wishlist"]
        REV["reviews"]
        SET["settings"]
    end
    DB["Schémas Drizzle & Client PostgreSQL (src/db/*)"]
    PORTS["Ports Infra (src/ports/*) : PaymentProvider, ObjectStorage, EmailSender, PdfRenderer"]
    INFRA["Adaptateurs Infra (src/infra/*) : Stripe, Cloudflare R2, Resend, React-PDF, Better Auth"]

    UI --> MOD
    UI --> INFRA
    ORD --> CAT & PRC & INV & FAC & SET
    CUS --> ORD & FAC & SET & WSH & REV
    WSH --> CAT
    REV --> CAT & ORD & SET & PORTS
    INV --> SET & PORTS
    PRC --> SET
    FAC --> SET & PORTS
    ORD --> PORTS
    CAT & EDT & CUS --> PORTS
    MOD --> DB
    INFRA --> DB
    INFRA -. implémente .-> PORTS
```

### AD-1 — Frontières modulaires strictes et inversion des dépendances externes
- **Binds:** CAP-1, CAP-2, CAP-3, CAP-4, CAP-5, CAP-6, CAP-7, CAP-8, CAP-9, CAP-10, CAP-11
- **Prevents:** Imports circulaires entre domaines, règles métier dispersées dans React ou les handlers HTTP, et couplage fort aux SDK tiers empêchant les évolutions V2.
- **Rule:** Les routes et composants (`src/app/**`, `src/components/**`) appellent uniquement les cas d'usage exportés par `src/modules/[domaine]/index.ts` en leur injectant les adaptateurs depuis la racine de composition (`src/infra/**` / `src/lib/container.ts`) ; aucun module métier n'importe jamais `src/infra/**` ni les internals d'un autre module, et toutes les dépendances inter-modules respectent strictement le graphe acyclique ci-dessus (`MOD` ne dépend que de `PORTS` et `DB`).

### AD-2 — Autorité serveur TTC sur les prix, promotions, livraisons multi-zones et fiscalité
- **Binds:** CAP-1, CAP-2, CAP-4, CAP-9
- **Prevents:** Manipulation client des prix, remises, frais de port, seuils de franco de port ou TVA.
- **Rule:** Le navigateur ne transmet que les couples `productId` / `quantity`, l'éventuel code promo, l'adresse et l'option d'expédition ; `pricing-shipping` considère tous les tarifs `products.price_cents` et `shipping_rates.price_cents` **TTC (net à payer)**, applique d'abord les remises campagnes puis au maximum un code promo panier (`discount_bps` ou `discount_cents`, non cumulable par défaut sauf `is_stackable = true`, plancher `0,00 €`, arrondi `Math.round` réconcilié sur le total), vérifie `max_uses_per_customer` via `user_id` ou `HMAC-SHA256(email_normalisé)` dans `promotion_redemptions`, détecte les DROM (`RE`, `GP`, `MQ`, `GF`, `YT` et préfixes postaux `971`–`976` sous `DROM_971_976`), agrège `total_weight_grams = SUM(weight_grams * quantity)` et `max_format = MAX(shipping_format)` (`STANDARD < GRAND_FORMAT`) pour sélectionner `shipping_rates` (ou `0,00 €` en `LOCAL_TOULOUSE`), applique `free_shipping_threshold_cents` sur le sous-total remisé hors `customs_surcharge_cents`, extrait inversement `HT + TVA` si `vat_enabled = true` (ou mention `TVA non applicable, art. 293 B du CGI`), et rejette `initiate-payment` en `409 PRICE_CHANGED` si le total attendu diffère.

### AD-3 — Verrouillage atomique trié, modèle capacité précommande et expiration par cron
- **Binds:** CAP-2, CAP-5, CAP-9
- **Prevents:** Interblocages PostgreSQL multi-articles, survente simultanée sur stock/quota, perte d'allocation lors de bascules avion/bateau, et blocage infini de stock après abandon.
- **Rule:** La disponibilité en vitrine vaut `disponible_vente = capacite_mode_actif - SUM(stock_reservations.quantity WHERE status = 'RESERVED' AND reserved_pool = sale_mode AND expires_at > NOW())` avec `capacite_mode_actif = stock_quantity` en `CLASSIC` et `GREATEST(0, preorder_quota - preorder_sold_count)` en `PREORDER` (`Temporairement indisponible` si `disponible_vente == 0` et réservations actives > 0 ; `Épuisé` sinon à `0`). Lors de l'initiation CB, une transaction SQL courte exécute `SELECT ... FROM products WHERE id = ANY(...) ORDER BY id ASC FOR UPDATE` puis `promotions` (`ORDER BY id ASC FOR UPDATE`), libère toute réservation `'RESERVED'` antérieure appartenant au même `checkoutSessionToken`, vérifie `disponible_vente >= quantity`, insère/met à jour `checkout_intents`, `stock_reservations` (`reserved_pool` figé) et `promotion_redemptions`, puis **commite avant tout appel réseau PSP**. Lors d'un passage `PREORDER -> CLASSIC` en `/admin/produits`, `stock_quantity` représente strictement le surplus libre après couverture des commandes `PREORDER_PAID` en attente. Un cron Coolify toutes les `60 s` acquiert `pg_try_advisory_lock`, traite les réservations dépassées par `FOR UPDATE SKIP LOCKED`, annule les `PaymentIntent` non capturés (sans échouer si Stripe répond `already succeeded`), passe les autres à `'EXPIRED'`, purge les `rate_limits` et relance les PDF `'PENDING'`.

### AD-4 — Port `PaymentProvider`, Stripe Deferred Intent SAQ A, reprise CB et tie-breaker tardif
- **Binds:** CAP-2, CAP-4, CAP-5, CAP-6, CAP-9
- **Prevents:** Collecte de cartes sur serveur, désynchronisation CGV/PaymentIntent, échec silencieux après `3DS2` tardif, et refonte lors de l'ajout V2 de Mobile Money.
- **Rule:** L'encaissement passe par le port `PaymentProvider` (`createIntent`, `cancelIntent`, `refundIntent`, `verifyWebhook`) implémenté en V1 par `StripePaymentProvider` (`EUR`, `PaymentElement` SAQ A / `3DS2`). L'étape 3 du checkout utilise **Stripe Deferred Intent** (`mode: 'payment'`, mise à jour `elements.update` si l'étape 2 change) afin de monter l'iframe sans réserver ni appeler `createIntent` avant que la case CGV ne soit cochée et `POST /api/checkout/initiate-payment` soumis (et `POST /api/checkout/release-draft` en retour arrière). Seul le webhook signé `payment_intent.succeeded`, dédupliqué à l'intérieur d'une transaction SQL courte via `webhook_events(provider, event_id)`, crée la commande (`order_type`: `'CLASSIC' | 'PREORDER' | 'MIXED'`, expédition consolidée à la date précommande la plus tardive si >= 1 ligne `'PREORDER'` ; `status` initial `'PREORDER_PAID'` sinon `'PAID'`), décrémente/incrémente le compteur exact `stock_reservations.reserved_pool`, confirme `promotion_redemptions` et clôture `checkout_intents` (`'CONFIRMED'`). Si le webhook arrive après expiration cron (`'EXPIRED'`/`'RELEASED'`), la transaction reverrouille les produits (`ORDER BY id ASC FOR UPDATE`) : si le stock résiduel suffit, elle récupère la commande (`'EXPIRED_RECOVERY_CONFIRMED'`) ; sinon, elle passe à `'OVERSOLD_REFUNDED'`/`'EXPIRED_REFUNDED'` (jamais de stock négatif), appelle post-commit `refundIntent` avec clé d'idempotence et alerte client + administratrice. En cas d'échec/expiration CB, le lien `/commande/reprise/[token]` vérifie `recovery_token_hash` (`256 bits`), réévalue le stock et les prix en direct, exige un nouveau cochage CGV et émet un nouveau `PaymentIntent`.

### AD-5 — Numérotation comptable séquentielle, outbox PDF hors transaction et avoirs immuables
- **Binds:** CAP-2, CAP-6, CAP-7
- **Prevents:** Contention sur `invoice_counters` pendant le rendu PDF/R2, trous de facturation, falsification rétroactive des factures et destruction de pièces sur remboursement.
- **Rule:** La transaction webhook de `AD-4` attribue `invoice_number` (`PDC-AAAA-NNNNNN` via `invoice_counters` année `Europe/Paris` verrouillé en dernier) et un identifiant public distinct non séquentiel `orders.order_number` (`CMD-AAAA-[10 Base32 Crockford]`), puis insère `invoices` avec `document_type = 'INVOICE'`, `pdf_status = 'PENDING'` et `invoice_snapshot_json` comptable figé (identité vendeuse/SIRET, régime TVA/art. 293 B au jour T, identité/adresse facturation, lignes, frais, remise, réf PSP, fenêtre précommande éventuelle — sans téléphone ni adresse de livraison distincte). Le rendu `@react-pdf/renderer` (confiné Node.js via `serverExternalPackages`) et le téléversement dans le bucket privé **Cloudflare R2** (`r2_private_key`, `pdf_status = 'UPLOADED'`) s'exécutent **hors transaction SQL** (avec auto-guérison paresseuse sur lecture ou cron `60 s`). Tout remboursement Stripe émet un document `'CREDIT_NOTE'` (`AV-AAAA-NNNNNN`) immuable en R2 sans modifier la facture originale ; conservation privée 10 ans.

### AD-6 — Cloisonnement `/admin` (défense en profondeur), comptes Better Auth et suivi anti-IDOR
- **Binds:** CAP-2, CAP-3, CAP-4, CAP-5, CAP-6, CAP-7, CAP-8
- **Prevents:** Auto-promotion `ADMIN` via signup, contournement de garde `layout.tsx`, rattachement abusif de commandes invitées par email non vérifié, et énumération de factures PDF.
- **Rule:** **Better Auth** (`drizzleAdapter`, `nextCookies()` dernier plugin, `trustedOrigins` Traefik HTTPS) fixe `role` (`defaultValue: 'CUSTOMER'`, `input: false` inviolable via API) ; l'unique compte `ADMIN` est initialisé uniquement via script CLI hors HTTP (`src/db/seed-admin.ts`), avec inscription fermée sur `/admin/connexion`. Chaque page `/admin/(protected)/**`, Server Action admin et Route Handler `/api/admin/**` exécute `requireAdmin()` en première instruction (complété par `src/proxy.ts` pour redirection UX uniquement). L'espace `/compte` filtre exclusivement `WHERE orders.user_id = session.user.id`. Sur `/suivi` et `/suivi/[token]` (`256 bits`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`), le contrôle secondaire (`email` ou `code postal` normalisés, réponse anti-énumération uniforme) émet un cookie signé `HMAC-SHA256` (`HttpOnly; Secure; SameSite=Lax; Path=/api/invoices`, TTL `15 min`, scope `orderId`). `GET /api/invoices/[orderNumber]` refuse tout `?token=` URL et n'autorise que `ADMIN`, `order.user_id === session.user.id` ou ce cookie HMAC tant que `anonymized_at IS NULL` ; un cookie signé `checkout_session` sécurise la sonde post-3DS2 (`25 s`).

### AD-7 — Minimisation des données et transaction d'anonymisation RGPD sous contrainte 10 ans
- **Binds:** CAP-2, CAP-6, CAP-7, CAP-10, CAP-11
- **Prevents:** Collisions `UNIQUE(email)` lors d'anonymisations multiples, perte d'adresse d'une précommande active, ou fuite de PII dans les tables opérationnelles, favoris ou avis.
- **Rule:** Le mode invité ne crée aucun compte utilisateur et aucun traceur publicitaire tiers n'est chargé (y compris les favoris invités conservés uniquement dans le navigateur). L'anonymisation (`/compte` ou `/admin/clients`, consolidant comptes `users`, invités par `customer_email` normalisé et `contact_requests` RGPD ; interdit sur le compte `ADMIN`) est refusée tant qu'une commande liée est en `PAID` ou `PREORDER_PAID` (`SHIPPED`, `READY_FOR_PICKUP`, `CANCELED` et `REFUNDED` requis). Lorsqu'elle est éligible, une transaction unique : (1) remplace `users.email` par un tombstone unique `anonymized-[uuid]@anonymized.invalid` et supprime `sessions`, `accounts`, `verifications` et `wishlist_items` liés ; (2) efface sur `orders` l'email, les noms, le téléphone, les JSON adresses, `postal_code_normalized` et révoque `tracking_token_hash = NULL` (`anonymized_at = NOW()`) tout en conservant totaux/lignes/CGV ; (3) remplace sur `product_reviews` `author_display_name` par `'Client anonymisé'` et annule `user_id` / `reviewer_identity_hash` (ou supprime l'avis sur demande explicite d'effacement) ; (4) purge `checkout_intents` liés, `contact_requests` clos et pseudonyme `email_logs.recipient_email`. Les PDF archivés dans `R2PRIV` restent accessibles uniquement en `/admin` pendant 10 ans ; les `checkout_intents` non confirmés sont purgés après 30 jours.

### AD-8 — Téléversement média présigné S3/R2 sans SVG, cache Next.js 16 explicite et éditorial borné
- **Binds:** CAP-1, CAP-3, CAP-8
- **Prevents:** Échec signature R2 sur checksums AWS SDK v3, XSS par SVG/Markdown, désynchronisation de cache après édition admin et dérive page builder V1.
- **Rule:** `S3Client` (`src/infra/r2/`) désactive les checksums implicites avec `requestChecksumCalculation: 'WHEN_REQUIRED'` et `responseChecksumValidation: 'WHEN_REQUIRED'`. `POST /api/admin/uploads/presign` (`ADMIN`) signe uniquement les MIME `image/jpeg`, `image/png`, `image/webp` et `image/avif` (**jamais `image/svg+xml`**) avec taille `<= 10 Mo` signée et clé immutable unique sous `products/` ou `editorial/`. La base persiste **uniquement `r2_key`** (dérivé côté serveur via `R2_PUBLIC_BASE_URL` autorisé dans `images.remotePatterns`) ; tout remplacement/suppression met à jour la DB puis supprime l'ancienne clé R2 (`deleteObject`) ; les produits déjà commandés utilisent un soft-delete `deleted_at`. Les lectures temps réel (`disponible_vente`, `NOW()` promos/bannières) s'exécutent toujours sans cache statique (`force-dynamic`), tandis que les métadonnées utilisent `CACHE_TAGS` invalidés à chaque mutation admin (`revalidateTag` / `revalidatePath`). `editorial_banners` (`ANNOUNCEMENT`, `HERO` 1–3, `COLLECTION_CARD` 2–4) impose `alt_text` (ou `is_decorative`), et `editorial_pages` (5 slugs fixes) utilise un parseur Markdown strict sans HTML brut autorisé.

### AD-9 — Notifications transactionnelles asynchrones journalisées et seuils anti-spam
- **Binds:** CAP-5, CAP-6, CAP-7, CAP-9
- **Prevents:** Ralentissement des transactions paiement/DB et envoi répété d'alertes seuil bas à chaque vente sous le seuil.
- **Rule:** Le port `EmailSender` (`ResendEmailSender` + templates **react-email v6**) s'exécute hors transaction PostgreSQL, journalise dans `email_logs` (sans PII ni pièce jointe sur `stdout`), et déclenche les 7 événements requis (`confirmation + suivi + PDF`, `échec/expiration + lien /commande/reprise`, `SHIPPED / READY_FOR_PICKUP`, `CANCELED / REFUNDED`, `compte / mot de passe`, `alerte admin commande`, `alerte admin seuil bas`). L'alerte de seuil bas ne se déclenche qu'au **franchissement descendant exact** (`previousAvailable > threshold && nextAvailable <= threshold`) sur le pool actif (`stock_quantity` ou `preorder_quota - preorder_sold_count`).

### AD-10 — Enveloppe d'exploitation Hetzner/Coolify UE, maîtrise RAM 4 Go, PostgreSQL 18 et sauvegardes R2
- **Binds:** CAP-1, CAP-2, CAP-3, CAP-4, CAP-5, CAP-6, CAP-7, CAP-8, CAP-9
- **Prevents:** Saturation mémoire OOM sur VPS 4 Go lors des builds, échec de volume Docker PG 18+ ou `server version mismatch` au `pg_dump`, et exposition publique du staging.
- **Rule:** Déploiement Docker **Next.js `output: 'standalone'`** sur **VPS Hetzner Europe (`CX23`, `4 Go RAM`) + Coolify v4.7** séparant strictement `staging` (verrouillé par Basic Auth + `X-Robots-Tag: noindex`) et `production` (bases, buckets R2 et clés Stripe isolés). Pour éviter tout OOM sur `4 Go RAM`, le VPS configure `4 Go` de swap (`vm.swappiness=10`), borne la mémoire PostgreSQL (`shared_buffers` ~`128–256 Mo`) et privilégie le build d'image en CI (GitHub Actions -> GHCR, ou `NODE_OPTIONS=--max-old-space-size=2048` en secours). Les conteneurs **PostgreSQL 18.7** montent impérativement `/var/lib/postgresql`, reçoivent les migrations `drizzle-kit` en étape pré-boot avant démarrage app, et un job quotidien Coolify exécute un `pg_dump` via client `18.7` compressé/chiffré vers un préfixe privé Cloudflare R2 (rétention glissante `30 jours`). `/api/health` vérifie app + DB sans exposer ni version ni message SQL en `503`.

### AD-11 — Validation Zod aux frontières, intégrité HMAC webhook, rate-limiter persistant et CSP SAQ A
- **Binds:** CAP-1, CAP-2, CAP-3, CAP-4, CAP-5, CAP-6, CAP-7, CAP-8, CAP-9
- **Prevents:** Contournement de limiteur mémoire au redémarrage, usurpation `X-Forwarded-For`, exception `timingSafeEqual` sur longueur variable et blocage CSP des iframes Stripe `3DS2`.
- **Rule:** Chaque entrée HTTP/Action passe par un schéma **Zod** ; `/api/webhooks/stripe` lit `request.text()` brut pour HMAC ; `/api/internal/cron/*` compare `sha256(header)` vs `sha256(secret)` via `crypto.timingSafeEqual`. La limitation de débit utilise exclusivement une **`UNLOGGED TABLE rate_limits`** PostgreSQL (upsert atomique + purge cron `60 s`) identifiant le client via `x-real-ip` réécrit par Traefik (IPv6 normalisée `/64`, jamais le premier saut `X-Forwarded-For` non fiable) sur `/suivi`, `/suivi/[token]`, `/api/invoices/[orderNumber]`, `/contact`, `/api/auth/**`, `applyPromoCode`, `submitProductReview` et `POST /api/checkout/initiate-payment` (plus plafond d'unités réservables par session). `next.config.ts` émet `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` (surcharge `no-referrer` sur `/suivi/[token]`) et une `Content-Security-Policy` autorisant `js.stripe.com`, `hooks.stripe.com`, `api.stripe.com` et `R2_PUBLIC_BASE_URL`.

### AD-12 — Liste d'envies (`wishlist`) hybride sans PII invité et modération stricte des avis clients (`reviews`)
- **Binds:** CAP-10, CAP-11
- **Prevents:** Stockage inutile de données visiteurs invités en base, injection XSS/HTML dans les avis, spam d'évaluations anonymes non modérées et dérive des notes moyennes.
- **Rule:** Les favoris d'un visiteur invité sont persistés uniquement côté navigateur (`localStorage`) sans requête d'écriture serveur avant authentification ; après connexion `CUSTOMER`, une mutation authentifiée fusionne de manière idempotente les identifiants produits vers `wishlist_items(user_id, product_id)` (`UNIQUE`), et `/favoris` recalcule toujours en temps réel prix, promotions et `disponible_vente` côté serveur. Tout avis (`product_reviews`) n'accepte que du texte brut validé par **Zod** (`rating` entier `1..5`, commentaire borné sans HTML), requiert soit une session `CUSTOMER` authentifiée soit une preuve HMAC de suivi invité (`AD-6`) sur une commande `SHIPPED` ou `READY_FOR_PICKUP` contenant le produit, reste limité à `1` avis par couple `(product_id, reviewer_identity_hash)` (contraint en base et soumis à `rate_limits`), démarre obligatoirement en statut `'PENDING'`, ne contribue au calcul de moyenne et à l'affichage sur `/produits/[slug]` qu'après validation `requireAdmin()` sur `/admin/avis` (`'APPROVED'`), porte `is_verified_purchase = true` uniquement lorsqu'il est rattaché à une commande livrée/retirée, et invalide le cache produit via `CACHE_TAGS` (`AD-8`) lors de chaque décision de modération.

### AD-13 — Site unique du ministère : organisation des adresses, domaine et médias sans traceur tiers
- **Binds:** CAP-12, CAP-1, CAP-8
- **Prevents:** Liens morts lors du pivot en site d'association, casse des adresses transactionnelles déjà diffusées (emails de suivi et de reprise), chargement de scripts ou cookies tiers par les vidéos, et dérive du domaine canonique.
- **Rule:** Un seul déploiement Next.js sert le ministère et la boutique. `/` est l'accueil du ministère ; `/boutique` est la page d'accueil de la boutique ; `/collections/*`, `/produits/*`, `/commande`, `/suivi`, `/compte` et `/connexion` **conservent leurs adresses**. La navigation (`barre-navigation-vitrine`, barre mobile, pied de page) est pilotée par une configuration de rubriques (libellé, adresse, visibilité) : une rubrique non prête est masquée, jamais un lien mort. Le domaine canonique est `ministèreparfumduciel.com` (forme punycode) avec redirection de la version sans accent ; `NEXT_PUBLIC_SITE_URL`, `BETTER_AUTH_URL`, `trustedOrigins`, Stripe et Resend utilisent ce domaine. Les vidéos ne sont chargées qu'après un clic explicite via `youtube-nocookie.com` (`frame-src` limité), les audios et images sont servis par R2 (`media-src`, `img-src`), et aucun script ni cookie tiers n'est chargé avant ce clic (`NFR6`). Les dons V1 passent par un lien de paiement Stripe hébergé (SAQ A) ; un don natif fera l'objet d'un module `donations` distinct de `checkout-orders`.

## Consistency Conventions

- **Unités numériques & Fuseau horaire :** Montants stockés et calculés exclusivement en **centimes d'euro (`integer`, `_cents`)**, poids en **grammes (`integer`, `_grams`)**, remises `%` et TVA en **points de base (`integer`, `_bps`, ex. `2000` = `20,00 %`)**. Colonnes `timestamptz` en UTC, affichées en `Europe/Paris` (`fr-FR`) via `formatEuroCents` (`Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' })`).
- **Enumérations canoniques uniques (`src/db/schema/enums.ts`) :** `product_sale_mode` ∈ `'CLASSIC' | 'PREORDER'` ; `order_type` ∈ `'CLASSIC' | 'PREORDER' | 'MIXED'` ; `order_status` ∈ `'PAID' | 'PREORDER_PAID' | 'READY_FOR_PICKUP' | 'SHIPPED' | 'CANCELED' | 'REFUNDED'` (libellés FR centralisés : « Confirmée », « En attente d'arrivage », « Prête au retrait », « Expédiée », « Annulée », « Remboursée »).
- **Règles TypeScript 6, Next.js 16, Drizzle & Better Auth :** `tsconfig.json` déclare explicitement `"types": ["node"]`, omet `"baseUrl"` (déprécié en TS 6) et conserve `strict: true` (`pnpm` recommandé pour garantir un graphe `peerDependencies` propre et une unique instance React 19). `src/proxy.ts` remplace `middleware.ts`. Les schémas Zod de tables utilisent `drizzle-orm/zod` (jamais le paquet déprécié `drizzle-zod`) et le pilote `postgres 4.1.1` interdit tout `JSON.stringify` manuel dans `sql`. `next.config.ts` active `output: 'standalone'`, configure `images.remotePatterns` depuis `R2_PUBLIC_BASE_URL` et déclare `serverExternalPackages: ['@react-pdf/renderer', '@react-pdf/pdfkit']` (avec test de smoke build Turbopack dès le lot 1, et `resolveAlias.canvas` si requis). Toutes les routes PDF/DB déclarent `export const runtime = 'nodejs'`.
- **Contrats d'actions & panier :** Les Server Actions retournent `{ ok: true, data } | { ok: false, code, message, field? }` en français conforme à `EXPERIENCE.md`. Le panier invité côté navigateur ne persiste que les paires `productId` / `quantity` et `promoCode` sans prix ni statut mis en cache.
- **Vérification :** `Vitest` teste les fonctions pures (`pricing-shipping`, TVA TTC->HT, remises, formats) et la concurrence SQL (`SELECT ... FOR UPDATE`, tie-breaker cron/webhook tardif, `promotion_redemptions`) ; `Playwright` vérifie les 5 parcours clés (`Flow 1`–`Flow 5` de `EXPERIENCE.md`) en mode mobile/desktop + Stripe test.

## Stack

| Name | Version | Role | Scope & Notes |
|---|---|---|---|
| Node.js | 26.13.1 LTS | Runtime applicatif serveur | Correctifs sécurité HTTP/2 & TLS ; vérifier `libatomic` sous image minimale ; `runtime = 'nodejs'` |
| Next.js | 16.4.6 | Framework full-stack App Router | `output: 'standalone'`, `src/proxy.ts`, `CACHE_TAGS`, `serverExternalPackages` |
| React / React DOM | 19.3.1 | Bibliothèque UI SSR & Client | Instance unique garantie par lockfile `pnpm` |
| TypeScript | 6.0.2 | Typage statique strict | `"types": ["node"]`, sans `"baseUrl"`, `strict: true` |
| Tailwind CSS | 4.3.5 | Stylage utilitaire & design tokens | Variables `@theme` mappées à `DESIGN.md` (`PARFUM DU CIEL`) |
| shadcn/ui (CLI) | 4.23.0 | Primitifs UI accessibles | Composants générés dans `src/components/ui/` |
| lucide-react | 1.81.0 | Iconographie vitrine et admin | Icônes filaires `1.5px` |
| Zod | 4.6.7 | Validation d'entrées & variables env | Associé à `drizzle-orm/zod` (interdiction `drizzle-zod`) |
| PostgreSQL | 18.7 | Base relationnelle ACID | Montage Coolify `/var/lib/postgresql`, client `pg_dump` v18.7 dédié |
| Drizzle ORM | 0.45.4 | Requêtes SQL typées & transactions | Verrouillage `FOR UPDATE` / `SKIP LOCKED`, pas de N+1 |
| drizzle-kit | 0.31.11 | Migrations schéma SQL | Étape de migration pré-boot avant démarrage Next.js |
| postgres | 4.1.1 | Pilote PostgreSQL TCP (`postgres-js`) | Pool Node.js serveur, sans contournement `JSON.stringify` |
| Better Auth | 1.7.28 | Authentification & sessions | `role` `input: false`, `nextCookies()` dernier plugin, `trustedOrigins` |
| @better-auth/drizzle-adapter | 1.7.28 | Adaptateur Drizzle Better Auth | Tables `users`/`sessions`/`accounts`/`verifications` unifiées |
| stripe | 23.2.0 | SDK serveur Stripe (SAQ A) | `PaymentIntent`, remboursements idempotents, HMAC webhooks |
| @stripe/stripe-js | 10.3.0 | Chargeur SDK client Stripe | Train *Endive*, monté uniquement à l'étape 3 |
| @stripe/react-stripe-js | 7.1.0 | `PaymentElement` Deferred Intent | `mode: 'payment'` + `elements.update()` + `3DS2` |
| @react-pdf/renderer | 4.9.0 | Génération serveur des factures/avoirs | Exécution Node.js seule via `serverExternalPackages` |
| resend | 6.40.0 | API d'envoi d'emails transactionnels | 7 événements + alerte remboursement automatique |
| react-email | 6.11.16 | Gabarits & rendu email unifiés v6 | Remplace le paquet déprécié `@react-email/components` |
| @aws-sdk/client-s3 | 3.1178.0 | Client objet S3 Cloudflare R2 | `requestChecksumCalculation` & `responseChecksumValidation` à `'WHEN_REQUIRED'` |
| @aws-sdk/s3-request-presigner | 3.1177.0 | URLs présignées upload R2 public | Signatures bornées MIME (hors SVG) & taille `<= 10 Mo` |
| Vitest | 5.1.2 | Tests unitaires & intégration SQL | Calculs TTC/TVA, promos, livraison, concurrence & webhooks |
| @playwright/test | 1.65.1 | Tests E2E mobile & desktop | Validation `Flow 1`–`Flow 5` + Stripe test + accessibilité |
| Coolify | v4 (4.7.x) | Orchestration PaaS Docker UE | Traefik TLS, `staging` protégé/`prod`, crons, VPS Hetzner `CX23` |

## Structural Seed

### Topologie de déploiement & flux d'exécution

```mermaid
flowchart LR
    BUYER["Navigateur Acheteuse / Admin (Mobile & Desktop)"]
    PROXY["Reverse Proxy TLS (Traefik / Coolify v4.7 sur Hetzner CX23 EU)"]
    APP["Conteneur Next.js 16 Standalone (Storefront, /admin, API, Webhooks, Cron endpoint)"]
    PG[("PostgreSQL 18.7 (/var/lib/postgresql)")]
    CRON["Coolify Cron & Jobs (60s expiration + outbox PDF + 03:00 UTC pg_dump 18.7 chiffré)"]
    STRIPE["Stripe API (Deferred PaymentElement SAQ A + 3DS2 + Webhooks)"]
    R2PUB["Cloudflare R2 Bucket Public (Photos produits & Bannières, immuables)"]
    R2PRIV["Cloudflare R2 Bucket Privé (Factures/Avoirs 10 ans + Backups 30j)"]
    RESEND["Resend API (Emails transactionnels)"]

    BUYER -- HTTPS --> PROXY --> APP
    BUYER -. Upload direct présigné Admin .-> R2PUB
    BUYER -. Tokenisation CB iframe SAQ A .-> STRIPE
    APP <--> PG
    CRON -- HTTP secret 60s --> APP
    CRON -- pg_dump chiffré --> R2PRIV
    APP <--> STRIPE
    STRIPE -- Webhook signé --> PROXY
    APP -- PUT privé / GET stream --> R2PRIV
    APP -- URL présignée / DELETE objet --> R2PUB
    APP -- HTTPS API --> RESEND
```

### Modèle de données cœur

```mermaid
erDiagram
    USERS |o--o{ ORDERS : passe
    USERS |o--o{ CHECKOUT_INTENTS : initie
    USERS ||--o{ WISHLIST_ITEMS : enregistre
    PRODUCTS ||--o{ WISHLIST_ITEMS : figure
    USERS |o--o{ PRODUCT_REVIEWS : redige
    ORDERS |o--o{ PRODUCT_REVIEWS : atteste
    PRODUCTS ||--o{ PRODUCT_REVIEWS : recoit
    USERS ||--o{ STOCK_ADJUSTMENTS : effectue
    CATEGORIES ||--o{ PRODUCT_CATEGORIES : regroupe
    PRODUCTS ||--o{ PRODUCT_CATEGORIES : appartient
    PRODUCTS ||--o{ PRODUCT_IMAGES : illustre
    PRODUCTS ||--o{ STOCK_RESERVATIONS : verrouille
    PRODUCTS ||--o{ STOCK_ADJUSTMENTS : trace
    PRODUCTS |o--o{ ORDER_ITEMS : reference
    CHECKOUT_INTENTS ||--|{ STOCK_RESERVATIONS : groupe
    PROMOTIONS ||--o{ PROMOTION_TARGETS : cible
    PROMOTIONS ||--o{ PROMOTION_REDEMPTIONS : limite
    CHECKOUT_INTENTS |o--o{ PROMOTION_REDEMPTIONS : reserve
    SHIPPING_ZONES ||--o{ SHIPPING_RATES : tarife
    ORDERS ||--|{ ORDER_ITEMS : contient
    ORDERS ||--|{ INVOICES : emet
    INVOICE_COUNTERS ||--o{ INVOICES : numerote

    PRODUCTS {
        uuid id PK
        text slug
        text sku
        text title
        integer price_cents
        integer compare_at_price_cents
        integer weight_grams
        text shipping_format
        text sale_mode
        integer stock_quantity
        integer preorder_quota
        integer preorder_sold_count
        text preorder_ship_window
        integer low_stock_threshold
        boolean is_active
        timestamptz deleted_at
    }

    CHECKOUT_INTENTS {
        uuid id PK
        uuid user_id FK
        text checkout_session_token_hash
        text recovery_token_hash UK
        text payment_provider
        text payment_intent_id UK
        text status
        jsonb buyer_snapshot_json
        jsonb pricing_snapshot_json
        timestamptz cgv_accepted_at
        timestamptz expires_at
    }

    STOCK_RESERVATIONS {
        uuid id PK
        uuid checkout_intent_id FK
        uuid product_id FK
        text reserved_pool
        integer quantity
        text status
        timestamptz expires_at
    }

    ORDERS {
        uuid id PK
        text order_number UK
        text order_type
        text status
        uuid user_id FK
        text payment_provider
        text payment_intent_id UK
        text tracking_token_hash UK
        integer subtotal_cents
        integer discount_cents
        integer shipping_cents
        integer customs_surcharge_cents
        integer total_cents
        text shipping_zone_code
        text customs_notice_snapshot
        text vat_regime_snapshot
        timestamptz cgv_accepted_at
        timestamptz anonymized_at
    }

    ORDER_ITEMS {
        uuid id PK
        uuid order_id FK
        uuid product_id FK
        text sku_snapshot
        text title_snapshot
        text sale_mode_snapshot
        text preorder_ship_window_snapshot
        integer weight_grams_snapshot
        text shipping_format_snapshot
        integer quantity
        integer unit_price_ttc_cents
        integer line_discount_cents
        integer line_total_ttc_cents
        integer line_vat_cents
    }

    INVOICES {
        uuid id PK
        uuid order_id FK
        uuid related_invoice_id FK
        text document_type
        text invoice_number UK
        text pdf_status
        text r2_private_key
        jsonb invoice_snapshot_json
        timestamptz issued_at
    }

    WISHLIST_ITEMS {
        uuid id PK
        uuid user_id FK
        uuid product_id FK
        timestamptz created_at
    }

    PRODUCT_REVIEWS {
        uuid id PK
        uuid product_id FK
        uuid user_id FK
        uuid order_id FK
        text reviewer_identity_hash
        text author_display_name
        smallint rating
        text comment
        boolean is_verified_purchase
        text status
        timestamptz created_at
    }
```

Précisions complémentaires du schéma Drizzle (`src/db/schema/`) :
- **Auth (`Better Auth`) :** `users` (`id`, `email` unique, `name`, `role` `ADMIN|CUSTOMER` `input: false`, `anonymized_at`), `sessions`, `accounts`, `verifications`.
- **Médias, Stocks & Compteurs :** `product_images` (`product_id`, `r2_key` unique, `alt_text`, `is_decorative`, `is_primary`, `is_hover_alt`, `sort_order`), `stock_adjustments` (`product_id`, `admin_user_id`, `sale_mode`, `delta`, `reason`, `batch_label`), `invoice_counters` (`fiscal_year` PK `integer`, `last_invoice_seq`, `last_credit_note_seq`), `rate_limits` (`UNLOGGED TABLE` : `key` PK, `count`, `window_reset_at`).
- **Promotions & Livraison :** `promotions` (`name`, `scope`, `discount_type`, `discount_bps`, `discount_cents`, `code` nullable unique, `is_stackable`, `min_subtotal_cents`, `max_uses`, `used_count`, `max_uses_per_customer`, `starts_at`, `ends_at`, `is_active`), `promotion_targets` (`promotion_id`, `product_id`, `category_id`), `promotion_redemptions` (`promotion_id`, `checkout_intent_id` unique, `order_id`, `customer_key_hash`, `status`, `expires_at`), `shipping_zones` (`LOCAL_TOULOUSE`, `FR_METRO`, `DROM_971_976`, `INTL_MAURICE_MADAGASCAR`, `INTL_WORLD`, `country_codes`, `postal_prefixes`, `free_shipping_threshold_cents`, `customs_mode`, `customs_surcharge_cents`, `customs_notice`, `pickup_instructions`, `is_active`), `shipping_rates` (`zone_id`, `carrier_method`, `format_filter`, `min_weight_grams`, `max_weight_grams`, `price_cents`, `estimated_days_label`). *(Sur `orders` : conserver aussi `relay_point_label`, `promo_code_snapshot`, `promotion_id`, `shipping_method`, `postal_code_normalized`, `tracking_carrier_code`, `tracking_carrier_url`.)*
- **Idempotence, Incidents & Journaux :** `webhook_events` (`provider`, `event_id` unique composite, `status`, `processed_at`), `payment_incidents`, `email_logs`, `contact_requests`, `rgpd_requests`.
- **Éditorial, Engagement & Paramètres :** `wishlist_items` (`UNIQUE(user_id, product_id)`), `product_reviews` (`UNIQUE(product_id, reviewer_identity_hash)` avec `moderated_by`, `moderated_at`), `editorial_banners` (`slot` `ANNOUNCEMENT|HERO|COLLECTION_CARD`, `r2_key_desktop`, `r2_key_mobile`, `alt_text`, `is_decorative`, `starts_at`, `ends_at`, `sort_order`, `is_active`), `editorial_pages` (`slug` parmi les 5 slugs fixes, `title`, `body_markdown`, `seo_description`, `updated_at`), `store_settings` (`id = 1`, identité/SIRET, retrait Toulouse résumé/adresse/consignes, `reservation_ttl_minutes = 10`, `vat_enabled = false`, `vat_rate_bps = 0`, `vat_mention`, `admin_alert_email`). *(Sur `products`, index partiels `UNIQUE (slug) WHERE deleted_at IS NULL` et `UNIQUE (sku) WHERE deleted_at IS NULL`.)*

### Arborescence source canonique

```text
src/
├── proxy.ts                                      # Next.js 16 proxy (redirections UX session /admin uniquement)
├── app/
│   ├── (storefront)/
│   │   ├── page.tsx                              # Accueil (bandeau, Hero 1-3, Collections 3:4, grille produits, suivi/réassurance)
│   │   ├── collections/[slug]/page.tsx           # Catalogue filtré (/collections/toutes, catégories, recherche ?q=, tri ?tri=)
│   │   ├── produits/[slug]/page.tsx              # Fiche produit 3:4, badge disponibilité, favori, 2 encarts délais, avis approuvés
│   │   ├── favoris/page.tsx                      # Liste d'envies (invité localStorage / compte PostgreSQL + ajout panier)
│   │   ├── commande/
│   │   │   ├── page.tsx                          # Tunnel checkout 3 étapes (Deferred Intent, sans barre basse mobile)
│   │   │   └── reprise/[token]/page.tsx          # Reprise panier après échec/expiration CB (Flow 2)
│   │   ├── suivi/page.tsx & suivi/[token]/page.tsx
│   │   └── (pages-fixes)/                        # /a-propos, /faq, /contact, /cgv, /mentions-legales
│   ├── (account)/
│   │   ├── connexion/page.tsx
│   │   └── compte/page.tsx                       # Historique user_id strict, factures PDF, export/anonymisation RGPD
│   ├── admin/
│   │   ├── connexion/page.tsx                    # Sans inscription publique
│   │   └── (protected)/                          # requireAdmin() dans CHAQUE page.tsx & action (pas uniquement layout)
│   │       ├── page.tsx                          # Dashboard KPI
│   │       ├── produits/page.tsx                 # CRUD soft-delete, bascule précommande, arrivages avion/bateau
│   │       ├── promotions/page.tsx
│   │       ├── commandes/page.tsx                # Précommandes (+ mixtes) vs Classiques, statuts, remboursements/avoirs
│   │       ├── avis/page.tsx                     # Modération avis clients (PENDING / APPROVED / REJECTED)
│   │       ├── clients/page.tsx                  # Comptes + invités + contact_requests RGPD (Flow 5)
│   │       ├── contenu/page.tsx                  # Bannières planifiées & 5 pages fixes + prévisualisation
│   │       └── parametres/page.tsx               # Grilles livraison, retrait Toulouse, TTL, TVA
│   └── api/
│       ├── auth/[...all]/route.ts                # Better Auth handler
│       ├── checkout/initiate-payment/route.ts    # Verrouillage trié + release session + PaymentIntent
│       ├── checkout/release-draft/route.ts       # Libération volontaire si retour étape 2
│       ├── webhooks/stripe/route.ts              # Payload brut HMAC + tie-breaker cron + outbox PDF
│       ├── invoices/[orderNumber]/route.ts       # Flux PDF R2 privé (ADMIN, user_id ou cookie HMAC suivi)
│       ├── admin/uploads/presign/route.ts        # URL présignée R2 sans SVG, <= 10 Mo
│       ├── internal/cron/expire-reservations/route.ts
│       └── health/route.ts                       # Retourne uniquement ok / degraded sans trace PG
├── modules/
│   ├── catalog/
│   ├── pricing-shipping/
│   ├── inventory/
│   ├── checkout-orders/
│   ├── invoicing/
│   ├── editorial/
│   ├── customers-rgpd/
│   ├── wishlist/
│   ├── reviews/
│   └── settings/
├── ports/                                        # Interfaces PaymentProvider, ObjectStorage, EmailSender, PdfRenderer
├── infra/
│   ├── db/                                       # Client postgres-js 4.1.1 & instance Drizzle 0.45.4
│   ├── stripe/                                   # StripePaymentProvider (V1)
│   ├── r2/                                       # S3Client R2 (WHEN_REQUIRED checksums)
│   ├── resend/                                   # ResendEmailSender + templates react-email v6
│   ├── pdf/                                      # @react-pdf/renderer (Node.js uniquement)
│   └── auth/                                     # Better Auth + @better-auth/drizzle-adapter + nextCookies()
├── db/
│   ├── schema/                                   # enums.ts + tables Drizzle + migrations
│   └── seed-admin.ts                             # Bootstrap CLI unique ADMIN hors HTTP
├── components/
│   ├── ui/                                       # Primitives shadcn/ui alignées DESIGN.md
│   ├── storefront/                               # barre-navigation-vitrine, carte-produit, bouton-favori-wishlist, section-avis-clients, tiroir-panier, etc.
│   └── admin/                                    # barre-laterale-admin, carte-kpi-admin, editeur-contenu-admin, modération avis, etc.
└── lib/                                          # formatEuroCents, CACHE_TAGS, rate-limit PostgreSQL, x-real-ip, Zod, empty-module.ts
```

## Capability → Architecture Map

| Capability | Primary Modules | Routes & API | Core Tables | Ports / Infra | Enforcing ADs |
|---|---|---|---|---|---|
| `CAP-1` Catalogue, fiches & codes promo | `catalog`, `pricing-shipping`, `inventory` | `/`, `/collections/[slug]`, `/produits/[slug]`, `tiroir-panier` | `products`, `categories`, `product_categories`, `product_images`, `promotions`, `promotion_targets` | R2 public (`r2_key` CDN) | `AD-1`, `AD-2`, `AD-3`, `AD-8` |
| `CAP-2` Checkout multi-zones, retrait Toulouse & CB | `checkout-orders`, `pricing-shipping`, `inventory`, `invoicing` | `/commande`, `/commande/reprise/[token]`, `/api/checkout/*`, `/api/webhooks/stripe` | `checkout_intents`, `orders`, `order_items`, `invoices`, `invoice_counters`, `shipping_zones`, `shipping_rates`, `stock_reservations`, `webhook_events`, `store_settings` | `PaymentProvider` (Stripe Deferred SAQ A), `EmailSender` (Resend) | `AD-2`, `AD-3`, `AD-4`, `AD-5`, `AD-7`, `AD-11` |
| `CAP-3` Back-office CRUD catalogue | `catalog`, `settings` | `/admin/connexion`, `/admin/produits`, `/api/admin/uploads/presign` | `products`, `categories`, `product_categories`, `product_images` | `ObjectStorage` (R2 presign sans SVG), Better Auth | `AD-1`, `AD-6`, `AD-8`, `AD-11` |
| `CAP-4` Config promos, livraisons, TTL & TVA | `pricing-shipping`, `settings` | `/admin/promotions`, `/admin/parametres` | `promotions`, `promotion_targets`, `shipping_zones`, `shipping_rates`, `store_settings` | Drizzle PostgreSQL, Better Auth | `AD-1`, `AD-2`, `AD-6`, `AD-11` |
| `CAP-5` Stocks temps réel, TTL 10 min & alertes | `inventory`, `checkout-orders` | `/produits/[slug]`, `/commande`, `/admin/produits`, `/api/internal/cron/expire-reservations` | `products`, `checkout_intents`, `stock_reservations`, `stock_adjustments`, `rate_limits`, `email_logs` | `PaymentProvider` (`cancelIntent`, `refundIntent`), `EmailSender` | `AD-3`, `AD-4`, `AD-9`, `AD-10`, `AD-11` |
| `CAP-6` Gestion commandes, précommandes & RGPD admin | `checkout-orders`, `invoicing`, `customers-rgpd` | `/admin/commandes`, `/admin/clients`, `/api/invoices/[orderNumber]` | `orders`, `invoices`, `rgpd_requests`, `contact_requests`, `users`, `email_logs` | `ObjectStorage` (R2 privé), `EmailSender`, `PaymentProvider` (`refundIntent`) | `AD-4`, `AD-5`, `AD-6`, `AD-7`, `AD-9` |
| `CAP-7` Suivi invité/client, factures PDF & emails | `checkout-orders`, `invoicing`, `customers-rgpd` | `/suivi`, `/suivi/[token]`, `/commande/reprise/[token]`, `/connexion`, `/compte`, `/api/invoices/[orderNumber]` | `orders`, `invoices`, `invoice_counters`, `users`, `email_logs`, `rate_limits` | `PdfRenderer` (`@react-pdf/renderer`), R2 privé, Resend, Better Auth | `AD-5`, `AD-6`, `AD-7`, `AD-9`, `AD-11` |
| `CAP-8` Bannières planifiées & 5 pages fixes | `editorial` | `/`, `/a-propos`, `/faq`, `/contact`, `/cgv`, `/mentions-legales`, `/admin/contenu` | `editorial_banners`, `editorial_pages`, `contact_requests` | `ObjectStorage` (R2 presign), Resend (`contact`) | `AD-6`, `AD-8`, `AD-11` |
| `CAP-9` Précommandes & transition arrivages | `catalog`, `inventory`, `checkout-orders` | `/produits/[slug]`, `/commande`, `/admin/produits`, `/admin/commandes` | `products`, `checkout_intents`, `stock_reservations`, `stock_adjustments`, `orders`, `order_items` | `PaymentProvider`, Resend | `AD-2`, `AD-3`, `AD-4`, `AD-9` |
| `CAP-10` Liste d'envies (`Favoris`) | `wishlist`, `catalog`, `customers-rgpd` | `/favoris`, `/compte`, `/`, `/collections/[slug]`, `/produits/[slug]` | `wishlist_items`, `products`, `users` | Better Auth (`CUSTOMER`), `localStorage` invité | `AD-1`, `AD-7`, `AD-12` |
| `CAP-11` Avis clients modérés | `reviews`, `catalog`, `checkout-orders`, `customers-rgpd` | `/produits/[slug]`, `/suivi`, `/admin/avis` | `product_reviews`, `products`, `orders`, `rate_limits` | Better Auth (`ADMIN`/`CUSTOMER`), `CACHE_TAGS`, Zod | `AD-1`, `AD-6`, `AD-7`, `AD-8`, `AD-11`, `AD-12` |
| `CAP-12` Site du ministère (navigation, accueil, rubriques éditoriales, dons) | `editorial`, `media` (Épic 7), `donations` (Épic 8) | `/`, `/boutique`, `/a-propos`, `/enseignements`, `/devant-le-trone`, `/formations`, `/actualites`, `/nous-soutenir`, `/contact`, `/admin/contenus` | `editorial_banners`, `editorial_pages`, `contact_requests`, `media_items` (Épic 7) | `ObjectStorage` (R2 présigné), YouTube sans suivi, Stripe (lien de paiement) | `AD-1`, `AD-6`, `AD-8`, `AD-11`, `AD-13` |

## Deferred

| Capacité différée (V2 / Non-goal V1) | Raison de report & Règle de sobriété V1 | Couture d'extension préparée en V1 |
|---|---|---|
| Paiements locaux africains (ex. Mobile Money) & multi-devises | V1 encode toutes les transactions en `EUR` par CB internationale via Stripe. Ne créer ni table de taux de change ni champs Mobile Money en V1. | Port `PaymentProvider` isolé (`AD-4`) et colonne `payment_provider` sur `checkout_intents` et `orders` prêts à recevoir un second adaptateur sans refactor checkout. |
| Personnalisation client à la commande, variantes multi-attributs & calendriers de l'Avent | Produits livrés déjà personnalisés ; schéma `products` strictement plat (1 SKU = 1 fiche). Ne pas construire d'arbre d'options/variantes en V1. | Modules cloisonnés et `order_items` déjà basés sur des snapshots complets par ligne, compatibles avec un futur ajout de table `product_variants`. |
| Constructeur visuel libre (*page builder*) & création illimitée de pages | L'admin V1 privilégie la fiabilité et la vitesse sur gabarits fixes (`AD-8`). | Module `editorial` isolé pouvant passer de `editorial_pages` fixes (5 slugs) à une structure de blocs étendue sans toucher aux domaines e-commerce. |
| Modules communautaires & éditoriaux restants (`Newsletter`, `Journal / Blog`) | Exclus du périmètre V1 malgré leur présence sur `sheebytu.com` (`Wishlist` et `Avis clients` ayant été promus en V1 via `CAP-10` et `CAP-11`). Ne créer aucune table ni route Newsletter/Blog en V1. | Groupes de routes App Router et nouveaux dossiers sous `src/modules/` ajoutables indépendamment derrière Better Auth et `DESIGN.md`. |
| Caisse physique (TPE) & impression d'étiquettes/API transporteurs | V1 inclut uniquement le retrait web Toulouse et la saisie manuelle d'un numéro de suivi (y compris option `Point Relais` textuelle). Aucun connecteur transporteur temps réel en V1. | Champ `carrier_method` et `relay_point_label` modulables ultérieurement derrière un futur port logistique sans modifier `orders`. |
