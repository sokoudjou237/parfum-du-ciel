# Epic 2 Context: Tunnel Checkout Multi-Zones, Paiement CB SAQ A & Moteur Précommandes / Stocks

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Finaliser l'achat invité ou connecté sur `/commande` en trois étapes : calcul serveur multi-zones et retrait Toulouse gratuit, verrouillage atomique des stocks, quotas précommande et paniers mixtes sous TTL configurable, paiement CB `EUR` via Stripe Deferred SAQ A / `3DS2`, confirmation idempotente par webhook, expiration cron `60 s` avec tie-breaker tardif et reprise sécurisée après échec.

## Stories

- Story 2.1: Calcul multi-zones de livraison et tunnel checkout (Étapes 1 & 2)
- Story 2.2: Verrouillage atomique de stock, quotas précommande et paniers mixtes
- Story 2.3: Paiement CB `EUR` via Stripe Deferred PaymentElement (SAQ A / 3DS2) et garde CGV
- Story 2.4: Traitement idempotent des webhooks Stripe et création atomique des commandes
- Story 2.5: Cron d'expiration `60 s`, tie-breaker `3DS2` tardif et reprise après échec CB

## Requirements & Constraints

- **Livraison multi-zones & fiscalité** : client envoie uniquement `productId`, `quantity`, `promoCode`, adresse et option ; serveur calcule `total_weight_grams = SUM(weight_grams * quantity)` et `max_format = MAX(shipping_format)` (`STANDARD < GRAND_FORMAT`), route `RE`, `GP`, `MQ`, `GF`, `YT` et préfixes `971`–`976` vers `DROM_971_976`, met `LOCAL_TOULOUSE` à `0,00 €` (quartier avant paiement, adresse/consignes après confirmation, sans adresse transporteur), applique `free_shipping_threshold_cents` sur le sous-total remisé hors `customs_surcharge_cents`, extrait `HT + TVA` si TVA active (`art. 293 B du CGI` sinon) et rejette `409 PRICE_CHANGED` sur écart.
- **Concurrence, précommandes & mixtes** : zéro survente ni interblocage ; `disponible_vente = capacite_mode_actif - SUM(reservations actives)` (`stock_quantity` en `CLASSIC`, `GREATEST(0, preorder_quota - preorder_sold_count)` en `PREORDER`). Paniers mixtes consolidés en commande et paiement uniques (`order_type = 'MIXED'`, statut `PREORDER_PAID`, expédition groupée à la date précommande la plus tardive).
- **SAQ A & sécurité** : zéro donnée carte sur serveur ; paiement `EUR` (`3DS2`) bloqué avant case `CGV` non pré-cochée horodatée. Validation Zod, `rate_limits` IP (`x-real-ip`) sur initiation et reprise, `Referrer-Policy: no-referrer` sur `/commande/reprise/[token]`, HMAC webhook brut (`request.text()`), secret cron `sha256` via `crypto.timingSafeEqual`.

## Technical Decisions

- **Modules, ports & routes** : `checkout-orders`, `pricing-shipping`, `inventory`, `invoicing`, `settings` via `src/modules/*/index.ts` ; port `PaymentProvider` (`createIntent`, `cancelIntent`, `refundIntent`, `verifyWebhook`) implémenté par `src/infra/stripe/` (`StripePaymentProvider`, `stripe 23.2.0` / `stripe-js 10.3.0` / `react-stripe-js 7.1.0`) ; routes `POST /api/checkout/initiate-payment`, `POST /api/checkout/release-draft`, `POST /api/webhooks/stripe`, `POST /api/internal/cron/expire-reservations` en `runtime = 'nodejs'`.
- **Schéma & contrats** : enums `src/db/schema/enums.ts` (`order_type`, `order_status`) ; `shipping_zones`, `shipping_rates`, `checkout_intents` (`checkout_session_token_hash`, `recovery_token_hash` 256 bits, snapshots JSON, `cgv_accepted_at`, `expires_at`), `stock_reservations` (`reserved_pool`), `promotion_redemptions` (`customer_key_hash` via `user_id` ou `HMAC-SHA256(email)`), `orders` (`CMD-AAAA-[10 Base32 Crockford]`, `tracking_token_hash` 256 bits), `order_items`, `webhook_events` (`UNIQUE(provider, event_id)`), `payment_incidents`.
- **Verrouillage trié & Deferred Intent** : étape 3 monte `<Elements options={{ mode: 'payment', amount, currency: 'eur' }}>` (`elements.update()` si étape 2 change) sans réserver ni appeler `createIntent` avant soumission CGV. `initiate-payment` verrouille `products ORDER BY id ASC FOR UPDATE` puis `promotions ORDER BY id ASC FOR UPDATE`, libère les `'RESERVED'` du même `checkoutSessionToken`, insère `checkout_intents`, `stock_reservations` (`expires_at = NOW() + reservation_ttl_minutes`, `10 min` défaut) et `promotion_redemptions`, **commite avant l'appel Stripe**, puis pose le cookie signé `HttpOnly` `checkout_session`.
- **Webhook, cron `60 s` & tie-breaker** : webhook dédupliqué en transaction SQL courte crée `orders` + `order_items`, met à jour `reserved_pool`, confirme `promotion_redemptions` et clôture `checkout_intents` (`'CONFIRMED'`). Cron `60 s` (`pg_try_advisory_lock`) traite `FOR UPDATE SKIP LOCKED`, annule les `PaymentIntent` non capturés (tolérant `'already succeeded'`), purge `rate_limits` et `checkout_intents` > `30 jours`. Si `payment_intent.succeeded` arrive après `'EXPIRED'`/`'RELEASED'`, reverrouillage `products ORDER BY id ASC FOR UPDATE` : récupération (`'EXPIRED_RECOVERY_CONFIRMED'`) si stock suffisant, sinon `'OVERSOLD_REFUNDED'`/`'EXPIRED_REFUNDED'` (jamais de stock négatif) et `refundIntent` idempotent post-commit (`payment_incidents` en secours).

## UX & Interaction Patterns

- **Enveloppe `tunnel-checkout` (`960 px`)** : en-tête épuré sans `barre-navigation-mobile-basse`, `scroll-padding-top: 64px`, redirection si panier vide. Étapes `1 → 2 → 3` (`aria-current="step"`, focus sur `<h2>` cible à chaque transition), facturation distincte saisie une fois, récapitulatif sticky (`60/40` desktop, accordéon mobile), toast `bottom-4` mobile.
- **`selecteur-livraison` (étape 2)** : `RadioGroup` (`>= 44×44 px`, bord `#7E5E16` `1.5 px`), zones inactives masquées (`aria-live="polite"`), `Retrait Toulouse (0,00 €)` sans adresse transporteur, notice douane/octroi de mer persistée jusqu'à l'étape 3.
- **`module-paiement-cb` (étape 3)** : `title` sur chaque `<iframe>` PSP/`3DS2` ; blocage CB et Apple/Google Pay sans `Checkbox` CGV (`>= 44×44 px`, `/cgv` isolé sans perte de saisie ; focus + alerte `#B91C1C` `aria-live="assertive"`) ; encart débit immédiat précommande ; bandeau TTL (`jusqu'à [HH:MM]`, `tabular-nums`, `aria-live="polite"` init et -2 min) ; CTA `Payer [XX,XX €] (commande avec obligation de paiement)` ; restitution focus post-`3DS2`, sondage max `25 s` avant bouton actualiser + `/contact` ; texte statique sous `prefers-reduced-motion`.

## Cross-Story Dependencies

- **Interne** : 2.1 (`pricing-shipping`, zones/tarifs) alimente 2.2 et 2.3 (`409 PRICE_CHANGED`) ; 2.2 (`checkout_intents`, `stock_reservations`, `promotion_redemptions`) fonde 2.3 (`initiate-payment`/`release-draft`), 2.4 (webhook) et 2.5 (cron `60 s`, tie-breaker, `/commande/reprise/[token]`).
- **Amont / aval** : consomme socle, `store_settings`, `products`/`promotions` et panier invité (Épic 1). Prépare `orders`/`order_items`, `tracking_token_hash`, factures/avoirs (`invoices`, `invoice_counters`), emails transactionnels et rattachement FK `user_id -> users` (Épic 3) ; remboursements, arrivages et paramètres zones/TTL pour `/admin` (Épic 4) ; `orders` finalisées pour avis vérifiés (Épic 5).
