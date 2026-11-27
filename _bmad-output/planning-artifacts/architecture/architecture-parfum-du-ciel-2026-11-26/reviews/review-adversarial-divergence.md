# Revue Adversariale de Divergence, Concurrence, Sécurité & RGPD — PARFUM DU CIEL

**Cible auditée :** [ARCHITECTURE-SPINE.md](../ARCHITECTURE-SPINE.md) (confrontée à [SPEC.md](../../../specs/spec-ecommerce-agendas-calendriers/SPEC.md), [pricing-shipping-and-stock-rules.md](../../../specs/spec-ecommerce-agendas-calendriers/pricing-shipping-and-stock-rules.md), [payment-compliance-and-notifications.md](../../../specs/spec-ecommerce-agendas-calendriers/payment-compliance-and-notifications.md) et [EXPERIENCE.md](../../ux-designs/ux-chlorophyll-2026-11-26/EXPERIENCE.md))  
**Nature de l'audit :** Second contrôle `finalize_reviewers` — attaque adversariale « deux unités qui obéissent littéralement aux AD mais divergent, créent une course critique ou ouvrent une faille sécurité/légale ».  
**Date :** 2026-11-27

---

## Synthèse exécutive

L'épine architecturale pose de très bonnes bases (monolithe modulaire, centimes entiers, verrouillage pessimiste, PCI-DSS SAQ A, séparation staging/prod, R2 privé 10 ans). Toutefois, **17 failles concrètes** permettraient aujourd'hui à deux développeurs travaillant sur des stories distinctes d'implémenter du code individuellement conforme au texte de l'épine tout en produisant des **interblocages PostgreSQL**, des **pertes de commandes encaissées ou doubles ventes**, des **fuites PII / IDOR**, des **prises de contrôle admin** ou une **non-conformité RGPD / comptable française**.

| Sévérité | Nombre | Thèmes principaux |
|---|---:|---|
| **Critical** | 6 | Course cron 60s vs webhook `3DS2` tardif ; absence de table pré-commande `checkout_intents` ; contradiction `PaymentElement` vs case CGV + auto-blocage ; ambiguïté `preorder_quota` / `preorder_sold_count` & bascule vague ; bootstrap `ADMIN` & gardes `layout.tsx` / prise de contrôle par email non vérifié ; IDOR / fuite jeton sur `/api/invoices/[orderNumber]` |
| **High** | 6 | Ordre canonique de verrouillage `SELECT ... FOR UPDATE` multi-articles/promos ; paniers mixtes (`CLASSIQUE` + `PRECOMMANDE`) & enums FR/EN ; transaction distribuée `@react-pdf/renderer` + R2 dans le webhook ; anonymisation RGPD (`invoices.buyer_snapshot_json`, `orders`, collision `users.email`, avoirs comptables) ; rate-limiter mémoire vs redémarrage Coolify + spoofing `X-Forwarded-For` ; cache Next.js 16 & `images.remotePatterns` / dual-URL R2 |
| **Medium** | 4 | Règles de calcul prix/promos/TVA TTC vs HT/franco/DROM `971`–`976` & formats multi-colis ; suppression produit (`CAP-3`) vs `ORDER_ITEMS` ; concurrence `promotions.max_uses` & refus `PRICE_CHANGED` ; XSS Markdown / SVG R2 & CSP SAQ A |
| **Low** | 1 | Chevauchement cron Coolify & `crypto.timingSafeEqual` / hygiène `/api/health` |

---

## Constats Critical

### [ADV-01] Critical — Course critique entre le cron d'expiration (`60 s`) et un webhook `payment_intent.succeeded` tardif après `3DS2`
- **Cibles :** `AD-3`, `AD-4`, `STOCK_RESERVATIONS`, `/api/internal/cron/expire-reservations`, `/api/webhooks/stripe`
- **Scénario de divergence entre deux builders :**
  - *Builder Cron (`AD-3`)* exécute toutes les 60 s une requête marquant `EXPIRED` toute ligne `stock_reservations` où `expires_at <= NOW()` et appelle `paymentProvider.cancelIntent(pi)`. Parallèlement, la formule `disponible_vente = capacite_mode_actif - somme(reservations_actives WHERE expires_at > NOW())` libère mécaniquement le stock dès `T+10:00` avant même que le cron ne passe à `T+10:45`.
  - *Scenario réel :* L'acheteuse A démarre son `3DS2` à `T+09:50` et valide sa banque à `T+10:02`. À `T+10:01`, l'acheteuse B achète la dernière unité (libérée par `expires_at > NOW()`) et paie avec succès à `T+10:03`. À `T+10:05`, le cron marque la réservation de A `EXPIRED` ; son `cancelIntent` échoue côté Stripe (`payment_intent_unexpected_state`) parce que le `PaymentIntent` de A vient d'être capturé à `T+10:02` !
  - *Builder Webhook (`AD-4`)* reçoit `payment_intent.succeeded` pour A à `T+10:06` : s'il filtre `status = 'ACTIVE'`, il ne trouve aucune réservation et retourne `200` (client débité, **aucune commande ni remboursement !**) ou `500` (boucle de retries Stripe sur 3 jours) ; s'il ignore le statut de réservation, il décrémente le stock à `-1` (**survente !**).
- **Correction concrète (AD-3 & AD-4 + Schéma) :**
  1. Ajouter sur `stock_reservations.status` les états explicites : `'ACTIVE' | 'CONFIRMED' | 'RELEASED' | 'EXPIRED' | 'EXPIRED_RECOVERY_CONFIRMED' | 'EXPIRED_REFUNDED'`.
  2. Dans le cron `expire-reservations` : traiter par lots en verrouillant chaque `checkout_intent_id` (`FOR UPDATE SKIP LOCKED`), appeler `cancelIntent` ; si Stripe répond que le `PaymentIntent` est déjà `succeeded` (ou en cours de capture), **ne pas lever d'erreur fatale** et laisser la réconciliation (ou déclencher le handler de réconciliation) sans bloquer le reste du lot.
  3. **Tie-breaker déterministe dans `payment_intent.succeeded` (`AD-4`) :**
     - Toujours exécuter la confirmation dans une transaction PostgreSQL verrouillant d'abord `products` (`ORDER BY id ASC FOR UPDATE`) puis `checkout_intents` (`FOR UPDATE`).
     - **Cas 1 (`reservation.status === 'ACTIVE'`) :** transition vers `'CONFIRMED'`, décrémentation stock/quota, création `orders` + `invoices`.
     - **Cas 2 (`reservation.status === 'EXPIRED'` ou `'RELEASED'`) :** recalculer la capacité résiduelle réelle sous `FOR UPDATE` (`capacite_mode_actif - SUM(reservations ACTIVE WHERE expires_at > NOW()) >= qty` pour chaque ligne, en utilisant `reserved_pool` figé sur la réservation) :
       - **Si stock/quota suffisant :** récupérer la commande (`EXPIRED_RECOVERY_CONFIRMED`), réserver/décrémenter atomiquement et émettre commande + facture normalement.
       - **Si stock/quota insuffisant (pris par B) :** **interdiction stricte de créer la commande ou de passer le stock en négatif**. Marquer `checkout_intents.status = 'OVERSOLD_REFUNDED'` et `stock_reservations.status = 'EXPIRED_REFUNDED'`, puis hors transaction appeler `paymentProvider.refundIntent(pi, { idempotencyKey: 'refund-expired-' + pi })`, envoyer à l'acheteuse un email transactionnel dédié (« Réservation expirée pendant l'authentification bancaire — remboursement intégral automatique déclenché ») et une alerte critique vers `store_settings.admin_alert_email` (surtout si `refundIntent` échoue, en journalisant l'échec dans `payment_incidents` pour action manuelle).

---

### [ADV-02] Critical — Absence d'entité de brouillon pré-paiement (`checkout_intents`) : rupture du contrat « commande créée uniquement au webhook »
- **Cibles :** `AD-4`, `AD-9`, Modèle de données (`ORDERS`, `STOCK_RESERVATIONS`), `EXPERIENCE.md` Flow 2
- **Scénario de divergence entre deux builders :**
  - `AD-4` interdit de créer la commande avant `payment_intent.succeeded` (« Seul le webhook signé `payment_intent.succeeded` ... crée la commande »).
  - Or `ORDERS` n'est créée qu'au webhook, et `STOCK_RESERVATIONS` ne contient que `(id, product_id, payment_intent_id, quantity, status, expires_at)`.
  - *Builder Checkout* ne sait pas où persister l'adresse de facturation, l'adresse de livraison, la zone, `customs_notice_snapshot`, le code promo, les prix figés, le `user_id` et `cgv_accepted_at` pendant l'attente `3DS2` :
    - S'il les place dans `Stripe PaymentIntent.metadata`, **crash en production** au-delà de 500 caractères par valeur ou multi-lignes panier, et fuite inutile de PII chez Stripe ;
    - S'il les garde en cookie navigateur, le webhook serveur Stripe n'y a pas accès ;
    - S'il crée finalement une ligne `ORDERS` en statut `'PENDING_PAYMENT'` avant paiement, il viole `AD-4`, pollue les requêtes `/admin/commandes` et casse la séparation brouillon/commande.
  - De plus, `AD-9` et `EXPERIENCE.md` Flow 2 exigent dans l'email d'échec CB un **lien de reprise du paiement** : sans enregistrement pré-paiement en base, aucun lien ne peut reconstruire le panier, la livraison et les coordonnées du client après un échec `3DS2`.
- **Correction concrète (Schéma & AD-4) :**
  - Introduire explicitement la table **`CHECKOUT_INTENTS`** dans le schéma cœur :
    - `id uuid PK`, `checkout_session_token_hash text`, `recovery_token_hash text UK` (entropie 256 bits pour lien de reprise email échec/expiration), `user_id uuid FK NULL`, `payment_provider text NOT NULL DEFAULT 'stripe'`, `payment_intent_id text UK`, `status text NOT NULL` (`'RESERVED' | 'CONFIRMED' | 'EXPIRED' | 'FAILED' | 'CANCELED' | 'OVERSOLD_REFUNDED'`), `cgv_accepted_at timestamptz NOT NULL`, `expires_at timestamptz NOT NULL`, `pricing_snapshot_json jsonb NOT NULL` (lignes produits figées avec `sale_mode`, `preorder_ship_window`, remises, promo, frais de port, douane, régime/taux TVA, `total_cents`), `buyer_snapshot_json jsonb NOT NULL` (email normalisé, nom, téléphone, adresse facturation, adresse livraison ou `is_local_pickup`), `created_at timestamptz`, `updated_at timestamptz`.
  - Lier `STOCK_RESERVATIONS.checkout_intent_id uuid FK NOT NULL REFERENCES checkout_intents(id) ON DELETE CASCADE` (en gardant `payment_intent_id` ou en y accédant par jointure).
  - En cas d'échec/expiration CB, le lien de reprise `/commande?reprise=<token>` charge ce brouillon, réévalue la disponibilité et les prix actuels côté serveur, exige un nouveau cochage CGV (`EXPERIENCE.md` `suivi-commande-facture`) et crée un nouveau `checkout_intent` + `PaymentIntent`. Purge RGPD automatique des `checkout_intents` non confirmés au-delà de `30 jours`.

---

### [ADV-03] Critical — Contradiction Stripe `PaymentElement` (montage étape 3 vs verrouillage CGV) & auto-blocage client au second essai
- **Cibles :** `AD-3`, `AD-4`, `EXPERIENCE.md` (`module-paiement-cb`, Flow 2)
- **Scénario de divergence entre deux builders :**
  - `EXPERIENCE.md` impose : « Monte le SDK/iframe PSP SAQ A dès l'étape 3 [...], mais **verrouille strictement** le déclenchement du verrou TTL (`10 min`), l'initiation CB et Apple/Google Pay tant que la `Checkbox` CGV n'est pas cochée ».
  - `AD-4` impose : « Le verrouillage de réservation (`AD-3`) et l'horodatage de la case CGV précèdent obligatoirement `createIntent` ».
  - *Builder Front* utilise `<Elements options={{ clientSecret }}>` (mode classique Stripe), ce qui l'oblige à demander un `PaymentIntent` au serveur **dès l'arrivée à l'étape 3**, donc **avant** le cochage CGV et le verrou TTL — ou à bloquer le montage de l'iframe jusqu'au cochage CGV (contredisant `EXPERIENCE.md`).
  - *Second conflit (retour arrière & re-soumission) :* Si l'acheteuse valide l'étape 3 puis revient à l'étape 2 pour choisir `Retrait Toulouse (0 €)` ou change son code promo, `PaymentProvider` n'a aucune méthode `updateIntent` ; un builder risque de réutiliser l'ancien `clientSecret` au mauvais montant !
  - *Troisième conflit (auto-blocage — self-DoS) :* Si l'acheteuse clique « Payer » sur la **dernière unité**, que `confirmPayment` échoue côté client (carte refusée) et qu'elle retente 3 secondes plus tard avant l'arrivée du webhook `payment_intent.payment_failed`, sa propre réservation `ACTIVE` bloque `disponible_vente = 0` et lui renvoie `Temporairement indisponible` !
- **Correction concrète (AD-4) :**
  1. Imposer explicitement le pattern **Stripe Deferred Intent** (`<Elements options={{ mode: 'payment', amount: totalCents, currency: 'eur' }}>` + `elements.update({ amount })` si le total change à l'étape 2). Le `PaymentElement` s'affiche dès l'étape 3 **sans aucun appel serveur `createIntent` ni verrouillage stock** ; les boutons `Apple Pay / Google Pay` et `Payer` vérifient `cgvAccepted === true` avant d'appeler `elements.submit()`.
  2. Au clic sur `Payer` (CGV cochée) :
     - Client appelle `elements.submit()`, puis `POST /api/checkout/initiate-payment` avec `{ checkoutSessionToken, expectedTotalCents, shippingSelection, promoCode, cgvAccepted: true }`.
     - Le serveur vérifie que `totalCents === expectedTotalCents` (sinon HTTP `409 PRICE_CHANGED`), libère toute réservation `ACTIVE` précédente **appartenant à ce même `checkoutSessionToken`** (et tente `cancelIntent` sur son ancien `PaymentIntent` non confirmé) dans la même transaction `SELECT ... FOR UPDATE`, crée le nouveau `checkout_intents` + `stock_reservations`, appelle `stripe.paymentIntents.create(..., { idempotencyKey })` et renvoie `{ clientSecret, expiresAt }`.
     - Le client exécute enfin `stripe.confirmPayment({ elements, clientSecret, confirmParams: { return_url } })`.
  3. Ajouter une route `POST /api/checkout/release-draft` (ou gestion côté `initiate-payment`) appelée si le client quitte l'étape 3 vers l'étape 2 après un premier échec pour libérer sans délai sa réservation active.

---

### [ADV-04] Critical — Ambiguïté fatale du compteur `PRECOMMANDE` (`preorder_quota` vs `preorder_sold_count`) et perte/survente à la bascule d'arrivage
- **Cibles :** `AD-3`, `AD-4`, `PRODUCTS`, `CAP-9`, `pricing-shipping-and-stock-rules.md` §3–4
- **Scénario de divergence entre deux builders :**
  - `AD-3` écrit : `capacite_mode_actif = quota_precommande_restant` en `PRECOMMANDE` (nom inexistant dans le schéma).
  - La table `PRODUCTS` déclare deux colonnes : `preorder_quota` ET `preorder_sold_count`.
  - *Builder Inventory* calcule `capacite_mode_actif = product.preorder_quota - product.preorder_sold_count`.
  - *Builder Webhook* lit `AD-4` (« décrémente le stock/quota ») et décrémente directement `preorder_quota = preorder_quota - qty` sans toucher `preorder_sold_count` (qui reste à `0`), OU inversement *Builder Inventory* lit `preorder_quota` directement comme stock restant pendant que *Builder Webhook* n'incrémente que `preorder_sold_count` -> **ventes infinies sans épuiser le quota !**
  - *Divergence lors de la bascule `PRECOMMANDE → CLASSIQUE` (Vague 1 avion `100` unités sur `300` précommandables, dont `80` déjà vendues) :* Quand Claire reçoit `100` agendas et passe le produit en `CLASSIQUE`, le back-office doit-il mettre `stock_quantity = 100` ou `100 - 80 = 20` ? Si la sémantique n'est pas tranchée, elle risque de revendre 80 exemplaires déjà dus aux précommandes !
- **Correction concrète (Schéma `PRODUCTS` + AD-3 + AD-4 + CAP-9) :**
  1. Figer la formule unique dans `AD-3` et dans un helper partagé `src/modules/inventory/capacity.ts` :
     - En `CLASSIQUE` : `capacite_mode_actif = product.stock_quantity` ; à la confirmation webhook : `stock_quantity = stock_quantity - qty` (avec `CHECK (stock_quantity >= 0)`).
     - En `PRECOMMANDE` : `preorder_quota` est le **plafond total** configuré par l'admin (ex. `300`), `preorder_sold_count` est le compteur cumulé des unités vendues en précommande ; `capacite_mode_actif = GREATEST(0, product.preorder_quota - product.preorder_sold_count)` ; à la confirmation webhook : `preorder_sold_count = preorder_sold_count + qty` (avec `CHECK (preorder_sold_count <= preorder_quota)`).
  2. **Ajouter `reserved_pool` (`'CLASSIC' | 'PREORDER'`) sur `STOCK_RESERVATIONS` :** Si l'admin bascule `sale_mode` pendant qu'une cliente est dans ses 10 minutes de `3DS2`, le webhook **doit** décrémenter/incrémenter le compteur correspondant à `stock_reservations.reserved_pool` (et l'admin ne peut basculer `sale_mode` ou réduire `stock_quantity` / `preorder_quota` en dessous de `sold + active_reservations` sans avertissement bloquant).
  3. **Règle explicite de bascule d'arrivage (`/admin/produits`) :** L'interface affiche le nombre d'unités dues aux précommandes non encore expédiées (`COUNT(order_items)` où `sale_mode_snapshot = 'PREORDER'` et commande en `PRECOMMANDE_PAYEE`). Lors de la bascule `PRECOMMANDE → CLASSIQUE`, le champ « Stock physique libre disponible à la vente immédiate » demande explicitement le reliquat libre après allocation des précommandes (ou propose un assistant « Lot reçu = X, précommandes en attente = Y → stock disponible mis en vente = X - Y »), tracé dans `stock_adjustments`.

---

### [ADV-05] Critical — Bootstrap `ADMIN` manquant, prise de contrôle via Better Auth (`/api/auth/**`) et gardes `layout.tsx` insuffisants
- **Cibles :** `AD-6`, `AD-10`, `AD-11`, `src/app/admin/(protected)/layout.tsx`, `src/app/api/auth/[...all]/route.ts`
- **Scénario de divergence entre deux builders :**
  1. **Bootstrap `ADMIN` absent :** Aucun mécanisme de création du premier compte `ADMIN` n'est spécifié. Un développeur tenté de créer `/admin/setup` accessible tant qu'aucun admin n'existe expose une course critique à l'installation ; un autre ouvrant `role` dans l'inscription Better Auth ouvre une élévation de privilège triviale (`POST /api/auth/sign-up/email` avec `{ "role": "ADMIN" }`).
  2. **Gardes uniquement dans `layout.tsx` :** Le schéma d'arborescence commente `# Layout vérifiant role === 'ADMIN'` sur `src/app/admin/(protected)/`. Dans Next.js App Router, **`layout.tsx` ne protège ni les Server Actions (`'use server'`), ni les Route Handlers, ni ne bloque l'exécution parallèle des `page.tsx` enfants** lors d'une requête directe forgée.
  3. **Fuite de commandes invités via correspondance d'email non vérifié :** Si le module `customers-rgpd` affiche sur `/compte` les commandes où `user_id = session.user.id OR customer_email = session.user.email` sans vérification forte d'email, **n'importe quel attaquant peut créer un compte avec l'email d'une acheteuse invitée** et lire toutes ses commandes, adresses et factures PDF !
  4. **Proxy Traefik / Coolify :** Sans `trustedOrigins` et configuration proxy (`X-Forwarded-Proto`/`Host`) sur Better Auth, les cookies `Secure` et vérifications d'origine échouent silencieusement ou en `403` derrière Traefik.
- **Correction concrète (AD-6) :**
  1. **Schéma Better Auth durci :** Déclarer `role` en `additionalFields` avec `defaultValue: 'CUSTOMER'` et **`input: false`** (jamais modifiable via `signUp` ni `updateUser`). Interdire toute inscription sur `/admin/connexion`.
  2. **Bootstrap `ADMIN` hors HTTP :** Fournir un script CLI idempotent `src/db/seed-admin.ts` exécuté manuellement au premier déploiement (via terminal Coolify / commande release) lisant `ADMIN_EMAIL` et `ADMIN_BOOTSTRAP_PASSWORD` (puis suppression de la variable d'env après rotation du mot de passe) qui crée ou promeut un unique `ADMIN` uniquement si aucun `ADMIN` n'existe déjà.
  3. **Défense en profondeur côté serveur :** Créer un helper unique `requireAdmin()` appelé obligatoirement en première ligne de **chaque** Server Component `page.tsx`, **chaque** Server Action admin et **chaque** Route Handler `/api/admin/**` (en complément de `layout.tsx` et d'un proxy/middleware léger).
  4. **Cloisonnement strict `/compte` :** `/compte` filtre exclusivement `WHERE orders.user_id = session.user.id`. Un compte `CUSTOMER` nouvellement créé ne récupère **jamais** d'anciennes commandes invitées par simple correspondance d'email (sauf rattachement explicite après validation cryptographique d'un lien envoyé à l'email vérifié, ou non-rattachement en V1 et accès par `/suivi`). De même, protéger le compte `ADMIN` contre toute auto-anonymisation ou suppression via `customers-rgpd`.

---

### [ADV-06] Critical — IDOR et exposition de factures PII sur `/api/invoices/[orderNumber]` & confusion `order_number` / `invoice_number`
- **Cibles :** `AD-5`, `AD-6`, `ORDERS`, `INVOICES`, `src/app/api/invoices/[orderNumber]/route.ts`
- **Scénario de divergence entre deux builders :**
  - `AD-5` définit `invoice_number` comme strictement séquentiel (`PDC-AAAA-NNNNNN`), mais ne définit pas le format de `orders.order_number`. Si un builder réutilise `PDC-2027-000001` comme `order_number`, celui-ci devient prévisible par incrément.
  - Sur `/api/invoices/[orderNumber]` :
    - Si *Builder Invoicing* ne vérifie que `session?.user.id` ou accepte `?token=...` en query string pour les invités : soit les invités reçoivent `401` depuis `/suivi`, soit le jeton 256 bits fuite dans les logs Traefik/historique et **contourne la vérification secondaire (`email` ou `code postal`) imposée par `AD-6` sur `/suivi/[token]`** !
    - S'il fait confiance à un paramètre non signé (`?email=...`), n'importe qui énumère `PDC-2027-000001..N` pour aspirer les factures PDF contenant noms complets, adresses postales et montants.
- **Correction concrète (AD-5 & AD-6) :**
  1. **Séparer formellement les deux identifiants :**
     - `invoices.invoice_number` : séquentiel sans rupture `PDC-AAAA-NNNNNN` (ex. `PDC-2027-000001`), incrémenté selon l'année en fuseau `Europe/Paris` (`invoice_counters`).
     - `orders.order_number` : identifiant public **non séquentiel et imprévisible** (ex. `CMD-2027-<10 chars Base32 Crockford>` via `crypto.randomBytes`, >= 50 bits d'entropie), affiché aux clientes et utilisé dans `/suivi`.
  2. **Contrat d'autorisation strict de `GET /api/invoices/[orderNumber]` :** Autoriser le streaming R2 **uniquement** si l'une de ces 3 conditions est vérifiée côté serveur :
     - `session?.user.role === 'ADMIN'`, OU
     - `session?.user.id` non nul et égal à `order.user_id`, OU
     - Présence d'un **cookie de preuve d'accès signé HMAC-SHA256** (`HttpOnly; Secure; SameSite=Lax; Path=/api/invoices`, TTL `15 min`, payload `{ orderId, exp }`), émis **exclusivement** par la Server Action de `/suivi` ou de `/suivi/[token]` **après** réussite du contrôle secondaire (`email` normalisé ou `code postal` normalisé correspondant à la commande, et tant que `order.anonymized_at IS NULL`).
  3. Interdire tout `?token=` dans l'URL `/api/invoices/[orderNumber]`. Servir les en-têtes `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, `X-Robots-Tag: noindex`, `Content-Disposition: attachment; filename="facture-PDC-....pdf"`.

---

## Constats High

### [ADV-07] High — Absence d'ordre canonique de verrouillage `SELECT ... FOR UPDATE` (interblocages PostgreSQL)
- **Cibles :** `AD-3`, `AD-4`, `inventory`, `checkout-orders`, `pricing-shipping`
- **Scénario de divergence entre deux builders :**
  - Un panier contient les articles `[B, A]` ; un second panier simultané contient `[A, B]`. Si `inventory.reserveStock` verrouille `products` dans l'ordre du tableau reçu par le client (`[B, A]` vs `[A, B]`), PostgreSQL lève `40P01 deadlock detected`.
  - Le même interblocage survient si le webhook `payment_intent.succeeded` verrouille `promotions` avant `products` alors que `initiate-payment` verrouille `products` avant `promotions`, ou si `/admin/produits` modifie des lots sans trier par `product.id`.
- **Correction concrète (AD-3) :**
  - Imposer un **ordre total global de verrouillage** dans toutes les transactions PostgreSQL (`createReservation`, `confirmOrder`, `adjustStock`, `expireReservations`) :
    1. `products` : `SELECT ... FROM products WHERE id = ANY($1) ORDER BY id ASC FOR UPDATE` (après déduplication des `productId` en agrégeant les quantités).
    2. `promotions` : `ORDER BY id ASC FOR UPDATE` (si une promo à `max_uses` est concernée).
    3. `checkout_intents` / `stock_reservations`.
    4. `invoice_counters` (`WHERE fiscal_year = $1 FOR UPDATE` — toujours en dernier avant insertion `orders`/`invoices` pour tenir ce verrou chaud `< 5 ms`).

---

### [ADV-08] High — Panier mixte (`CLASSIQUE` + `PRECOMMANDE`), ambiguïté des statuts FR/EN et perte de snapshot par ligne (`ORDER_ITEMS`)
- **Cibles :** `AD-4`, `AD-7`, `AD-9`, `ORDERS`, `ORDER_ITEMS`, `CAP-6`, `CAP-9`
- **Scénario de divergence entre deux builders :**
  - **Enums incohérents dans l'épine :** `AD-4` écrit `PAID` ou `PRECOMMANDE_PAYEE`, alors que `AD-7` écrit `EXPEDIEE`, `PRETE_RETRAIT`, `ANNULEE` et `EXPERIENCE.md` mentionne « En attente d'arrivage ». Deux développeurs produiront `'SHIPPED'` vs `'EXPEDIEE'` ou `'PREORDER'` vs `'PRECOMMANDE'` et casseront les filtres `/admin/commandes` et triggers d'emails.
  - **Panier mixte non tranché :** Une cliente met un calendrier `CLASSIQUE` et un agenda `PRECOMMANDE` (« Expédition estimée mi-décembre ») dans un seul panier (1 seul calcul de frais de port dans `pricing-shipping-and-stock-rules.md`). Un dev met `order_type = 'MIXED'`, tandis que le filtre admin « Précommandes » cherche `order_type = 'PREORDER'` : la commande mixte disparaît du suivi précommandes !
  - **`ORDER_ITEMS` non spécifié dans le schéma :** Si `order_items` ne fige pas `sale_mode_snapshot` et `preorder_ship_window_snapshot`, le basculement ultérieur du produit vers `CLASSIQUE` efface l'historique de ce qui était précommandé et de la date promise.
- **Correction concrète (AD-4 & Schéma) :**
  1. Figer les enums canoniques uniques dans `src/db/schema/enums.ts` :
     - `product_sale_mode`: `'CLASSIC' | 'PREORDER'`
     - `order_type`: `'CLASSIC' | 'PREORDER' | 'MIXED'` (règle V1 explicite : panier mixte autorisé en **expédition unique groupée** à la date la plus tardive des lignes `PREORDER`, avec mention explicite à l'étape 2/3 et email ; les onglets admin « Précommandes » filtrent `order_type IN ('PREORDER', 'MIXED')`).
     - `order_status`: `'PAID' | 'PREORDER_PAID' | 'READY_FOR_PICKUP' | 'SHIPPED' | 'CANCELED' | 'REFUNDED'` (mappés vers les libellés UI français dans un dictionnaire unique partagé ; état initial `'PREORDER_PAID'` dès qu'au moins une ligne est `'PREORDER'`, sinon `'PAID'`).
  2. Détailler explicitement **`ORDER_ITEMS`** dans l'ER : `id uuid PK`, `order_id uuid FK`, `product_id uuid FK NULL` (voir ADV-14), `sku_snapshot`, `title_snapshot`, `sale_mode_snapshot`, `preorder_ship_window_snapshot`, `weight_grams_snapshot`, `shipping_format_snapshot`, `quantity integer`, `unit_price_ttc_cents integer`, `line_discount_cents integer`, `line_total_ttc_cents integer`, `vat_rate_bps_snapshot integer`, `line_vat_cents integer`.

---

### [ADV-09] High — Génération PDF & upload R2 à l'intérieur de la transaction PostgreSQL du webhook (`AD-5`)
- **Cibles :** `AD-4`, `AD-5`, `AD-9`, `INVOICES`, `INVOICE_COUNTERS`
- **Scénario de divergence entre deux builders :**
  - `AD-5` associe l'incrément `invoice_counters`, la génération `@react-pdf/renderer` et le téléversement `r2_private_key` à la confirmation du webhook `payment_intent.succeeded`.
  - Si un dev génère le PDF (CPU/mémoire Node) et appelle R2 (réseau HTTPS) **à l'intérieur** de `db.transaction(...)`, il maintient le verrou exclusif `FOR UPDATE` sur `invoice_counters` et `products` pendant plusieurs secondes -> contention sévère sous pic de lancement (`500` unités). S'il sort R2 de la transaction sans mécanisme de reprise et que l'upload R2 échoue après le `COMMIT`, `invoices.r2_private_key` reste vide ou brisé définitivement.
  - De même, si l'insertion dans `webhook_events` a lieu *avant* la transaction DB et que celle-ci échoue, le retry Stripe croira l'événement déjà traité !
- **Correction concrète (AD-4 & AD-5) :**
  1. **Transaction SQL ultra-courte sans I/O réseau :** `INSERT INTO webhook_events` (dans la même transaction !), verrous `FOR UPDATE`, mise à jour stocks/réservations, incrément `invoice_counters`, insertion `orders` + `order_items` + `invoices` (`pdf_status = 'PENDING'`, `invoice_snapshot_json` complet figé pour le rendu PDF, `r2_private_key = 'invoices/' || year || '/' || invoice_number || '.pdf'`). Commit immédiat.
  2. **Post-commit idempotent (Outbox) :** Juste après commit, rendre le PDF depuis `invoice_snapshot_json`, téléverser vers R2 (`PutObject`), passer `invoices.pdf_status = 'UPLOADED'`, puis envoyer les emails Resend (`AD-9`).
  3. **Auto-guérison :** Si R2 ou Resend échoue après commit (`pdf_status = 'PENDING'`), le cron 60s rejoue les factures `PENDING` (et `GET /api/invoices/[orderNumber]` peut régénérer/téléverser à la volée depuis `invoice_snapshot_json` si l'état est encore `PENDING`), garantissant zéro trou comptable et zéro contention DB.

---

### [ADV-10] High — Anonymisation RGPD (`AD-7`) vs conservation comptable 10 ans (`AD-5`), collision `users.email` et absence d'Avoirs (`CREDIT_NOTE`)
- **Cibles :** `AD-5`, `AD-7`, `USERS`, `ORDERS`, `INVOICES`, `contact_requests`, `rgpd_requests`, `CAP-6`, `CAP-7`
- **Scénario de divergence entre deux builders :**
  1. **Fuite de PII post-anonymisation :** `AD-5` parle d'un snapshot figé sur `orders` et `invoices`, mais `AD-7` ne mentionne que l'effacement des champs nominatifs sur le profil et `orders`. Si *Builder Invoicing* conserve un `buyer_snapshot_json` sur `invoices` contenant **l'email, le téléphone et l'adresse de livraison**, et que *Builder RGPD* ne purge que `users` et `orders`, la PII non comptable reste en clair en base (violation RGPD) — et pire, `tracking_token_hash` sur `orders` n'étant pas révoqué, l'ancien lien email `/suivi/[token]` pourrait rester actif !
  2. **Crash `UNIQUE` sur `users.email` :** Si *Builder RGPD* remplace `users.email` par `'anonymized@parfumduciel.fr'`, la **2e cliente anonymisée** déclenche une erreur PostgreSQL `23505 unique_violation` et casse la fonctionnalité ! De plus, si ses `sessions` / `accounts` Better Auth ne sont pas supprimées dans la même transaction, son cookie reste valide.
  3. **Remboursement sans Avoir comptable :** `AD-4` prévoit `refundIntent` et `/admin/commandes` permet l'annulation/remboursement, mais rien n'empêche un dev d'écraser le PDF ou les montants d'une facture déjà émise (illégal en comptabilité française : une facture émise ne se modifie/supprime jamais, elle se compense par un **avoir**).
- **Correction concrète (AD-5 & AD-7) :**
  1. **Périmètre exact d'anonymisation (transaction unique) :**
     - Sur `users` : `email = 'anonymized-' || id || '@anonymized.invalid'`, `name = 'Client anonymisé'`, `anonymized_at = NOW()`, et **suppression physique** de toutes les lignes `sessions`, `accounts` et `verifications` liées.
     - Sur `orders` (uniquement si toutes les commandes du client sont dans un état terminal `SHIPPED | READY_FOR_PICKUP | CANCELED | REFUNDED`) : remplacer `customer_email`, `customer_first_name`, `customer_last_name`, `customer_phone`, `shipping_address_json`, `billing_address_json`, `postal_code_normalized`, `tracking_token_hash = NULL`, `anonymized_at = NOW()`. **Conserver intacts** `order_number`, `total_cents`, `subtotal_cents`, `discount_cents`, `shipping_cents`, `vat_regime_snapshot`, `cgv_accepted_at`, `order_items` (totaux/SKU) et `invoices.r2_private_key` (PDF archivé en R2 privé 10 ans, accessible **uniquement** en `/admin` après anonymisation).
     - Sur `invoices` : si `invoice_snapshot_json` est stocké en base pour le rendu/audit, n'y conserver après anonymisation que le strict minimum comptable légal (`seller_snapshot`, `invoice_number`, `issued_at`, lignes et totaux HT/TVA/TTC, et nom/adresse de facturation uniquement dans le PDF R2 gelé ou restreint admin ; **ne jamais y stocker** téléphone, email ou adresse de livraison si distincte). Purge des `contact_requests` traitées, `checkout_intents` associés et remplacement de `email_logs.recipient_email` par un hash SHA-256 ou `'anonymized'` au terme du traitement RGPD.
     - Définir dans les Mentions légales la fenêtre glissante de rétention des sauvegardes `pg_dump` R2 (ex. `30 jours` chiffrés) et un journal des suppressions si restauration nécessaire.
  2. **Avoirs comptables (`CREDIT_NOTE`) :** Ajouter `document_type ('INVOICE' | 'CREDIT_NOTE')` et `related_invoice_id` sur `INVOICES`, partageant le compteur `invoice_counters` (ou séquence dédiée `AV-AAAA-NNNNNN`) : tout remboursement total/partiel Stripe émet un PDF d'avoir immuable dans R2 sans jamais altérer la facture d'origine.

---

### [ADV-11] High — Rate-limiter vague (`AD-11`) : remise à zéro au redéploiement Coolify, spoofing `X-Forwarded-For` et routes critiques oubliées
- **Cibles :** `AD-10`, `AD-11`, `/suivi`, `/suivi/[token]`, `/contact`, `/api/auth/**`, checkout
- **Scénario de divergence entre deux builders :**
  - `AD-11` autorise « table/fenêtre PostgreSQL **ou** limiteur mémoire borné ».
  - *Builder Auth/Suivi* choisit une `Map` en mémoire (qui s'efface à chaque redéploiement Coolify / redémarrage) et lit `request.headers.get('x-forwarded-for')?.split(',')[0]` :
    - **Contournement trivial :** Un attaquant forge `X-Forwarded-For: 10.0.0.$RANDOM` à chaque requête et contourne 100 % du rate-limiting ; à l'inverse, si le code lit l'IP TCP du socket, tous les utilisateurs derrière Traefik partagent l'IP interne Docker du reverse proxy et se bloquent mutuellement !
  - De plus, `AD-11` oublie **deux cibles critiques de DoS/abus** : `POST /api/checkout/initiate-payment` (un script peut bloquer tout le stock de 300 agendas pendant 10 minutes en boucle sans payer !) et la validation des codes promo (`applyPromoCode` brute-forceable).
- **Correction concrète (AD-11) :**
  1. Imposer **uniquement** une table PostgreSQL **`UNLOGGED TABLE rate_limits`** (`key text PK`, `count integer`, `window_reset_at timestamptz`) avec incrément atomique `INSERT ... ON CONFLICT (key) DO UPDATE` et nettoyage automatique dans le cron 60s (zéro dépendance Redis, survit aux redéploiements).
  2. Définir la fonction canonique `getClientIpKey(request)` adaptée à Traefik/Coolify : extraire l'IP fournie par le proxy de confiance (`x-real-ip` réécrit par Traefik ou dernier saut avant proxy de confiance, **jamais** le premier élément brut de `x-forwarded-for` contrôlé par le client ; et normaliser IPv6 au préfixe `/64`).
  3. Étendre explicitement la limitation de débit à : `/suivi`, `/suivi/[token]`, `/api/invoices/[orderNumber]`, `/contact`, `/api/auth/**`, `applyPromoCode` et `POST /api/checkout/initiate-payment` (plafond strict par IP + plafond d'unités réservables par `checkoutSessionToken`).

---

### [ADV-12] High — Cache Next.js 16 non spécifié (`revalidateTag` / `force-dynamic`), `images.remotePatterns` absent et double vérité `cdn_url` / `r2_key`
- **Cibles :** `AD-8`, `AD-10`, `CAP-3`, `CAP-4`, `CAP-5`, `CAP-8`, `next.config.ts`, `src/db/schema`
- **Scénario de divergence entre deux builders :**
  1. **Cache invisible en boutique après édition admin (`CAP-3`, `CAP-4`, `CAP-8`) :** Sans contrat explicite entre les Server Components vitrine et les Server Actions admin, un builder met en cache les pages/requêtes ou laisse Next.js pré-rendre `/cgv`, `/faq`, `/collections/[slug]` au `docker build` (où PostgreSQL est inaccessible ou obsolète !), tandis que le builder admin oublie `revalidateTag` / `revalidatePath` — les modifications de prix, bannières ou CGV n'apparaissent pas immédiatement, ou pire, **un cache sur les fiches produits fige `Temporairement indisponible` ou des bannières hors fenêtre `starts_at/ends_at`** !
  2. **`next/image` cassé en production & staging :** `next.config.ts` ne mentionne pas `images.remotePatterns` pour les buckets R2 (`staging` et `prod` ont des domaines différents !). Toute `<Image src={...} />` vers R2 lève une exception `Invalid src prop` au runtime.
  3. **Double vérité `cdn_url` + `r2_key` (`AD-8`) :** Persister les deux colonnes crée une dérive si le domaine CDN change ou si une base est clonée en staging, et ouvre une injection d'URL externe si le back-end accepte un `cdn_url` arbitraire envoyé par le client.
- **Correction concrète (AD-8 & Consistency Conventions) :**
  1. **Contrat de cache Next.js 16 explicite :**
     - Aucune route vitrine dépendant de PostgreSQL ne s'exécute au `next build` (marquer `export const dynamic = 'force-dynamic'` sur les pages contenant stock/disponibilité temps réel et fenêtres `NOW()`, ou isoler explicitement les lectures statiques avec `CACHE_TAGS` centralisés dans `src/lib/cache-tags.ts`).
     - Règle d'or : **`disponible_vente`, `reservations_actives`, `promotions` et les bannières planifiées (`starts_at`/`ends_at`) ne sont JAMAIS mises en cache entre requêtes** (ou le cache porte exclusivement sur les métadonnées descriptives invalidées par `revalidateTag(tag, 'max')` / `revalidatePath` à la fin de chaque mutation admin dans `catalog`, `editorial`, `settings`, `pricing-shipping`).
  2. **Médias R2 :** Ne stocker **que `r2_key`** en base (jamais `cdn_url` envoyé par le navigateur) ; dériver l'URL publique côté serveur via un helper unique `getPublicMediaUrl(r2Key)` utilisant `process.env.R2_PUBLIC_BASE_URL` ; configurer `images.remotePatterns` dynamiquement dans `next.config.ts` à partir de l'env R2 (ou `unoptimized: false` avec hostname R2 explicite par environnement).

---

## Constats Medium

### [ADV-13] Medium — Règles déterministes manquantes pour prix (TTC vs HT, arrondis, cumul promos), `franco de port`, DROM `971`–`976` et paniers multi-formats
- **Cibles :** `AD-2`, `PRODUCTS`, `promotions`, `shipping_zones`, `shipping_rates`, `pricing-shipping-and-stock-rules.md`
- **Scénario de divergence entre deux builders :**
  - **TVA activable (`vat_enabled = true`) :** Un dev considère `products.price_cents` comme **TTC** (et extrait HT + TVA pour la facture) ; un autre y ajoute `+20 %` par-dessus ! Le client est facturé 20 % de plus au checkout que le prix affiché en vitrine.
  - **Arrondis & cumul promos :** `compare_at_price_cents` vs campagne produit vs code promo panier ; arrondi `Math.round` à l'unité × quantité vs sur le sous-total ; calcul du seuil `franco de port` avant ou après remise, et inclusion ou non de `customs_surcharge_cents` dans le franco de port.
  - **DROM `971`–`976` vs `DROM_974` :** `AD-2` parle de détection automatique `971`–`976` et l'UI checkout peut utiliser les codes ISO pays (`RE`, `GP`, `MQ`, `GF`, `YT`) ou `FR` + code postal `97400`. Mais la liste `shipping_zones` de l'épine ne nomme que `DROM_974` ! Deux devs ne mapperont ni `971/972/973/976` ni `country === 'RE'` de la même façon.
  - **Panier multi-formats & trou de tranche poids :** Un panier mélangeant un article format `ENVELOPPE` (150 g) et un article `COLIS` (400 g) ne trouvera aucun tarif (ou le mauvais) si la règle de priorité de `shipping_format` et l'absence de chevauchement/trou de poids (`min_weight_grams`..`max_weight_grams`) ne sont pas figées.
- **Correction concrète (AD-2) :**
  1. Tous les prix `products.price_cents` et `shipping_rates.price_cents` sont **toujours TTC (net à payer)** ; si `vat_enabled = true`, ventilation inverse `line_vat_cents = line_total_ttc_cents - Math.round((line_total_ttc_cents * 10000) / (10000 + vat_rate_bps))` (sommée puis ajustée sur le total facture).
  2. Figer la règle de promo : campagne produit/catégorie appliquée d'abord (`unit_effective_cents`, affichée avec `price_cents` ou `compare_at_price_cents` barré), code promo non cumulable s'il est marqué exclusif (ou appliqué sur le sous-total après remises produits, arrondi `Math.round` par ligne proportionnellement pour garantir `sum(lines) - discount + shipping == total`), et `free_shipping_threshold_cents` évalué sur le **sous-total produits après remises**, exonérant `shipping_rates.price_cents` mais **n'exonérant pas** `customs_surcharge_cents` sauf option explicite.
  3. Remplacer `DROM_974` par un modèle explicite couvrant **La Réunion (`RE` / `974`)** et **Antilles-Guyane-Mayotte (`971, 972, 973, 976` / `GP, MQ, GF, YT`)** (soit deux zones `DROM_REUNION_974` et `DROM_AUTRES`, soit une table `zone_postal_rules` normalisant `(countryCode, postalCode)` avant évaluation tarifaire).
  4. Définir l'enum ordonné `shipping_format` (`SLIM_ENVELOPE < PARCEL_STANDARD < PARCEL_LARGE`) où le panier prend le `MAX(shipping_format)` des articles et la somme des `weight_grams * quantity`, avec validation bloquante dans `/admin/parametres` contre les trous de poids (et règle explicite de repli/indisponibilité au-delà du poids max configuré).

---

### [ADV-14] Medium — Suppression produit (`CAP-3`) vs clé étrangère `ORDER_ITEMS` & perte d'intégrité historique
- **Cibles :** `CAP-3`, `PRODUCTS`, `ORDER_ITEMS`, `PRODUCT_IMAGES`
- **Scénario de divergence entre deux builders :**
  - `SPEC.md` `CAP-3` exige que l'admin puisse « supprimer » un produit. Si *Builder Schema* met `ON DELETE RESTRICT` sur `order_items.product_id`, toute suppression d'un produit déjà commandé renvoie une erreur `500` ; s'il met `ON DELETE CASCADE`, la suppression détruit les lignes de commandes passées et fausse les factures/RGPD !
- **Correction concrète (Schéma `PRODUCTS` & `AD-1`/`AD-5`) :**
  - Ajouter `deleted_at timestamptz NULL` sur `PRODUCTS` (index partiels `UNIQUE (slug) WHERE deleted_at IS NULL` et `UNIQUE (sku) WHERE deleted_at IS NULL`, ou conservation du SKU unique avec renommage suffixé).
  - Règle uniforme dans `catalog` : si un produit est référencé par `order_items` ou `stock_reservations`, la suppression back-office réalise un **soft-delete** (`deleted_at = NOW()`, `is_active = false`), conservant les `order_items` et l'image principale tant que nécessaire ; sinon (brouillon jamais vendu), suppression physique + purge des `r2_key` dans `R2PUB` hors transaction.

---

### [ADV-15] Medium — Concurrence sur `promotions.max_uses` (`BIENVENUE10`) et divergence de total entre bouton `Payer` et serveur
- **Cibles :** `AD-2`, `AD-4`, `promotions`, `EXPERIENCE.md` Flow 1
- **Scénario de divergence entre deux builders :**
  - *Builder Pricing* vérifie `used_count < max_uses` au panier/checkout, mais n'incrémente `used_count` qu'au webhook `payment_intent.succeeded`. Si 1 seule utilisation reste et 5 clientes entrent en `3DS2` en même temps, soit `used_count` dépasse `max_uses` (jusqu'à 5 fois !), soit le webhook refuse une commande **déjà encaissée par Stripe à prix réduit** !
  - De plus, un `customer_email` invité peut utiliser un code « 1 fois par client » à l'infini s'il n'existe ni colonne `max_uses_per_customer` ni table de suivi par client.
- **Correction concrète (Schéma + AD-2 + AD-4) :**
  1. Ajouter `max_uses_per_customer integer NULL` sur `promotions` et une table `PROMOTION_REDEMPTIONS` (`promotion_id`, `checkout_intent_id UK`, `order_id`, `customer_key_hash` = HMAC-SHA256 de l'email normalisé, `status: 'RESERVED' | 'CONFIRMED' | 'RELEASED'`, `expires_at`) nettoyée par le même cron 60s.
  2. La réservation du quota promo (`RESERVED`) a lieu dans la même transaction `SELECT ... FOR UPDATE` que `stock_reservations`, garantissant qu'aucune cliente ne dépasse `max_uses` ni ne paie un montant Stripe invalidé pendant son `3DS2`.
  3. Toujours vérifier `expectedTotalCents === serverTotalCents` à l'initiation du paiement (`409 PRICE_CHANGED` sinon) avant `createIntent`.

---

### [ADV-16] Medium — Surface XSS (SVG en upload R2 présigné, Markdown pages fixes) et absence de politique CSP compatible Stripe SAQ A
- **Cibles :** `AD-4`, `AD-8`, `AD-11`, `editorial_pages`, `/api/admin/uploads/presign`, `next.config.ts`
- **Scénario de divergence entre deux builders :**
  - Si `/api/admin/uploads/presign` accepte `image/*` (incluant `image/svg+xml`) ou ne signe pas la borne de taille et le `Content-Type` exact, des fichiers SVG malveillants ou trop lourds peuvent atterrir dans `R2PUB`.
  - Si `/a-propos`, `/faq`, `/cgv` rendent `editorial_pages.body_markdown` avec HTML brut non assaini (`dangerouslySetInnerHTML`), un copier-coller tiers corrompu injecte du JS sur le domaine vitrine hébergeant le checkout Stripe (`SAQ A`).
  - Sans `Content-Security-Policy` documentée, soit aucune CSP n'est mise, soit une CSP trop stricte bloque les iframes `js.stripe.com` / `hooks.stripe.com` (`3DS2`) ou les images R2.
- **Correction concrète (AD-8 & AD-11) :**
  1. Whitelist stricte MIME sur `/api/admin/uploads/presign` : `['image/jpeg', 'image/png', 'image/webp', 'image/avif']` uniquement (**jamais `image/svg+xml`**), taille max `10 Mo` signée côté presigner (`ContentLength` exact vérifié dans les bornes Zod avant génération de l'URL), et préfixe imposé côté serveur (`products/...`, `editorial/...`).
  2. Rendu `editorial_pages.body_markdown` exclusivement via parseur sûr sans HTML brut autorisé (ou assainissement strict AST + filtrage protocoles URL `https:`, `mailto:`, `/`).
  3. Ajouter les en-têtes de sécurité dans `next.config.ts` (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` globalement et `no-referrer` sur `/suivi/[token]`, `Content-Security-Policy` autorisant explicitement `js.stripe.com`, `hooks.stripe.com`, `api.stripe.com` et `R2_PUBLIC_BASE_URL`).

---

## Constats Low

### [ADV-17] Low — Chevauchement d'exécution cron Coolify, `timingSafeEqual` sur secrets de longueurs différentes et exposition `/api/health`
- **Cibles :** `AD-10`, `AD-11`, `/api/internal/cron/expire-reservations`, `/api/health`
- **Scénario de divergence entre deux builders :**
  - Si le cron `60 s` met > 60 s lors d'un pic d'expirations Stripe, l'exécution suivante démarre en parallèle sur les mêmes réservations.
  - `crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))` **lève une exception `RangeError` non gérée (`500`)** si un client envoie un en-tête de longueur différente du secret attendu (absence de contrôle `bufA.length === bufB.length` préalable ou hashage SHA-256 à longueur fixe avant comparaison).
  - `/api/health` mal encadré pourrait renvoyer des messages d'erreur PostgreSQL bruts (chaîne de connexion, hôte, version) en `503`.
- **Correction concrète (AD-10 & AD-11) :**
  1. Verrou consultatif non bloquant PostgreSQL (`SELECT pg_try_advisory_lock(hashtext('cron_expire_reservations'))`) au début du cron avec libération en `finally`.
  2. Comparer les secrets HTTP via `sha256(provided)` vs `sha256(expected)` passés à `crypto.timingSafeEqual` (longueur constante 32 octets, zéro `RangeError`).
  3. `/api/health` ne renvoie jamais d'erreur détaillée ni de pile technique : uniquement `{ status: 'ok' | 'degraded' }` (`200` / `503`), détails journalisés uniquement côté serveur sans PII.

---

## Checklist des ajouts recommandés à `ARCHITECTURE-SPINE.md`

Pour fermer l'ensemble de ces trous avant de découper les stories, il suffit de :
1. **Durcir `AD-2` à `AD-8` et `AD-11`** avec les contrats ci-dessus (tie-breaker cron/webhook `3DS2`, Stripe Deferred Intent + auto-libération par `checkoutSessionToken`, ordre global `FOR UPDATE`, définition `preorder_quota - preorder_sold_count` + `reserved_pool`, outbox `pdf_status`, cookie HMAC `/api/invoices/[orderNumber]` + `order_number` aléatoire, bootstrap CLI `ADMIN` + `requireAdmin()`, `UNLOGGED rate_limits` + IP Traefik, `CACHE_TAGS` Next 16 + `r2_key` unique, règles TTC/promos/DROM/multi-formats et sanitisation RGPD/XSS).
2. **Compléter le schéma cœur (ER + liste)** avec `CHECKOUT_INTENTS`, `ORDER_ITEMS`, `INVOICE_COUNTERS`, `PROMOTION_REDEMPTIONS`, `RATE_LIMITS`, `deleted_at` sur `PRODUCTS`, `reserved_pool` sur `STOCK_RESERVATIONS`, et `document_type`/`pdf_status`/`invoice_snapshot_json` sur `INVOICES`.
