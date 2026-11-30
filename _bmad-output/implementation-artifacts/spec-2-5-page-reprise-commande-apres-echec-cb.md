---
title: 'Story 2.5 (livrable 3) : Page /commande/reprise/[token] — reprise sécurisée après échec ou expiration CB'
type: 'feature'
created: '2026-11-30'
status: 'done'
baseline_commit: 'a649cc3200cdca65f2884a7a0c5600319292962d'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Après un échec ou une expiration de paiement CB, la cliente n'a aucun moyen sûr de relancer sa commande : le `recovery_token_hash` généré à la réservation n'est jamais consommé et la route `/commande/reprise/[token]` n'existe pas.

**Approach:** Page serveur qui retrouve l'intent par `sha256(token)`, réévalue en direct stock, prix et promo, signale les articles indisponibles, puis recharge panier et coordonnées dans le tunnel `/commande` existant où le nouveau cochage CGV et le nouveau paiement restent obligatoires.

## Boundaries & Constraints

**Always:**
- Jeton : 256 bits ; recherche par `recovery_token_hash = sha256(token)` (index unique existant). Jeton malformé, inconnu ou purgé -> **la même** page neutre « lien invalide ou expiré » (liens `/collections/toutes` et `/contact`), sans distinguer les cas. Jamais de log ni de journalisation du jeton.
- En-têtes : `Referrer-Policy: no-referrer` (règle `next.config.ts` dédiée à `/commande/reprise/:token*`, prioritaire sur la règle globale), `robots noindex`, rendu `force-dynamic` sans cache. `rate_limits` par IP (`x-real-ip`, via `getClientIpFromHeaders`, `15 min`) ; dépassement -> message calme sans lecture de l'intent.
- Statuts : tout intent non confirmé (`INITIATED`, `PAYMENT_CREATED`, `EXPIRED`, `RELEASED`, `EXPIRED_REFUNDED`, `OVERSOLD_REFUNDED`) est reprenable ; `CONFIRMED`/`EXPIRED_RECOVERY_CONFIRMED` affichent « Votre commande est déjà confirmée » sans panier ni coordonnées.
- Réévaluation serveur uniquement (`pricingShipping.evaluateCart` sur `productId`/`quantity` + code promo du snapshot) : chaque ligne `Disponible`, `Quantité réduite` ou `Épuisé` avec nouveau total ; promo rejetée signalée. Les prix du snapshot ne sont jamais réutilisés.
- CTA `Reprendre ma commande` (`aria-disabled` si aucune ligne disponible, jamais `disabled:opacity-50`, cible `>= 44×44 px`) : écrit le panier (lignes disponibles, quantité ramenée au disponible, promo) dans `pdc_cart_v1`, dépose les coordonnées acheteuse (`BuyerFormState`, sans carte) dans `sessionStorage` `pdc_checkout_resume_v1`, puis navigue vers `/commande`. Le tunnel consomme et supprime cette clé au montage pour préremplir l'étape 1 ; l'étape 3 exige toujours un nouveau cochage CGV non pré-coché et un nouvel `initiate-payment`. Aucune donnée personnelle affichée à l'écran hors prénom.
- AD-1 : module `checkout-orders` + port repository ; la page n'importe jamais `src/infra/**`.

**Never:**
- Réutiliser l'ancien `PaymentIntent`, réserver du stock ou appeler Stripe depuis la page, modifier `initiate-payment`, ajouter une migration ou un email (Épic 3).
- Exposer le jeton, l'email ou l'adresse complète dans des logs, attributs `data-*` ou URL.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Reprise nominale | jeton valide, intent `EXPIRED`, stock suffisant | Récap réévalué, CTA actif ; clic -> panier + préremplissage -> `/commande` | N/A |
| Article épuisé | un produit à `0` | Ligne `Épuisé` signalée, exclue du panier ; CTA actif s'il reste une ligne | Tout épuisé -> CTA `aria-disabled` + lien collections |
| Prix changé | prix serveur ≠ snapshot | Total live affiché, aucun prix du snapshot | N/A |
| Jeton invalide | malformé / inconnu / purgé | Page neutre identique, aucun détail | Aucun log du jeton |
| Déjà confirmée | intent `CONFIRMED` | Message « commande déjà confirmée », ni panier ni coordonnées | N/A |
| Débit | > limite requêtes IP | Message calme « Réessayez dans quelques minutes », 0 lecture intent | N/A |
| Nouveau paiement | arrivée en étape 3 | CGV décochée, `initiate-payment` frais exigé | N/A |

</frozen-after-approval>

## Code Map

- `src/app/(checkout)/commande/reprise/[token]/page.tsx` -- nouvelle page serveur (modèle `src/app/(checkout)/commande/page.tsx`) ; compose `checkoutOrders.getRecoveryIntent` + `pricingShipping.evaluateCart`.
- `src/components/checkout/reprise-commande.tsx` -- panneau client : lignes, avertissements `aria-live="polite"`, CTA, écriture `pdc_cart_v1` (`src/lib/cart-storage.ts`) et `sessionStorage`.
- `src/modules/checkout-orders/{repository.ts,index.ts}`, `src/infra/db/checkout-repository.ts` -- port `findRecoveryIntentByTokenHash` (lecture seule, snapshots + statut) et `getRecoveryIntent(rawToken, { clientIpKey })` avec `rateLimitStore` ; `sha256Hex` existant.
- `src/components/checkout/tunnel-checkout.tsx` -- au montage, lire/supprimer `pdc_checkout_resume_v1` et préremplir `form` (`BuyerFormState`) ; ne rien changer d'autre.
- `next.config.ts` -- règle `Referrer-Policy: no-referrer` pour `/commande/reprise/:token*` (ordre : après la règle globale).
- `tests/unit/checkout-recovery.test.ts`, `tests/unit/checkout-recovery-ui.test.tsx`, `tests/unit/next-config.test.ts`, `tests/e2e/checkout-reprise.spec.ts` -- modèles `checkout-webhook.test.ts`, `checkout-ui.test.tsx`, `checkout.spec.ts` (insertion SQL d'un intent expiré).

## Tasks & Acceptance

**Execution:**
- [x] `src/modules/checkout-orders/{repository.ts,index.ts}` + `src/infra/db/checkout-repository.ts` -- lookup par hash, rate-limit IP, statuts reprenables -- `AD-4`/`AD-11`.
- [x] `src/app/(checkout)/commande/reprise/[token]/page.tsx`, `src/components/checkout/reprise-commande.tsx`, `next.config.ts` -- page, panneau et en-tête `no-referrer` -- `UX-DR`/`FR12`.
- [x] `src/components/checkout/tunnel-checkout.tsx` -- préremplissage via `pdc_checkout_resume_v1` -- continuité de session.
- [x] `tests/unit/*`, `tests/e2e/checkout-reprise.spec.ts` -- matrice complète, `Flow 1`/`Flow 2` (`320px`/`375px`/`1280px`) -- `FR12`/`FR16`.

**Acceptance Criteria:**
- Given un lien valide après échec ou expiration, when la cliente l'ouvre puis clique `Reprendre ma commande`, then elle arrive sur `/commande` avec panier et coordonnées préremplis, doit cocher de nouveau les CGV et obtient un nouveau paiement.
- Given un jeton invalide ou une rafale de requêtes, when la page est demandée, then la réponse est neutre/limitée sans aucune fuite d'existence du jeton.

## Implementation Notes

## Spec Change Log

## Review Triage Log

| ID | Couche | Emplacement | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| BH-8 / EC-2 / EC-3 / EC-6 | blind-hunter, edge-case | `page.tsx` si `evaluateCart` échoue (`ok:false`/exception) | high | patch | `cart = null` -> toutes les lignes `Épuisé`, total 0, CTA désactivé : une panne transitoire fait croire à l'épuisement ; la promo disparaît sans message. Afficher une page calme « Service momentanément indisponible ». |
| BH-2 / BH-3 / EC-15 | blind-hunter, edge-case | `getRecoveryIntent` erreurs de store/DB renvoyées `invalid` | medium | patch | Une panne rate-limit/DB dit à une cliente valide que son lien est expiré ; renvoyer un résultat `error` distinct (même page « indisponible »), `invalid` réservé aux jetons malformés/inconnus. |
| EC-4 | edge-case | ligne `evaluateCart` de quantité 0 | low | patch | Correction directe : traiter `quantity <= 0` comme `Épuisé`, même patch que ci-dessus. |
| VG-1 | verification-gap | logique de la page (`REDUCED`, promo rejetée, `ok:false`) sans test | high | patch | `<` -> `<=` ou inversion `promoApplied ? ... : null` ne fait échouer aucun test ; ajouter un test vitest de la page avec conteneur mocké. |
| VG-3 | verification-gap | arguments de `consume` non figés | medium | patch | Limite/fenêtre/clé modifiables sans test rouge ; ajouter `toHaveBeenCalledWith(limit 15, windowSeconds 900, clé avec IP)`. |
| VG-2 | verification-gap | hydratation `TunnelCheckout` et lookup PG non couverts en vitest | low | reject | Couverts par l'E2E Playwright du spec (étape de vérification obligatoire, 9/9 verts) ; rendre un tunnel de 2 000 lignes en jsdom coûte plus qu'il ne protège. |
| BH-1 / EC-1 | blind-hunter, edge-case | limite de débit consommée à chaque requête, IP partagée | low | reject | Prescrit par l'intent (`rate_limits` par IP `x-real-ip`) ; 15 requêtes/15 min suffisent à une cliente légitime. |
| BH-4 / EC-16 | blind-hunter, edge-case | pas d'âge maximal du jeton / liste de statuts | low | reject | Le frozen rend reprenable tout statut non confirmé ; la purge cron supprime les intents `EXPIRED`/`RELEASED` après 30 jours. |
| BH-5 | blind-hunter | texte pour statuts `*_REFUNDED` | low | reject | Copie générique correcte (« paiement n'a pas abouti ») ; remboursement notifié par l'email de l'Épic 3. |
| BH-6 / EC-8 / EC-9 / EC-10 | blind-hunter, edge-case | écrasement du panier, PII `sessionStorage` persistante, double clic, écriture échouée | low | reject | Comportement prévu au frozen (panier remplacé par la reprise) ; donnée de la cliente elle-même, limitée à l'onglet ; la navigation ne se fait qu'après écriture. |
| BH-9 / EC-17 | blind-hunter, edge-case | `aria-describedby`, `aria-live` à l'init | low | reject | CTA `aria-disabled` accompagné d'un texte visible adjacent ; cohérent avec les patterns de la 2.3. |
| BH-10 / EC-18 / EC-19 | blind-hunter, edge-case | motif `:token*`, absence de `Cache-Control` explicite | low | reject | `force-dynamic` produit déjà `no-store` côté Next ; chemin sans jeton sans objet (404). |
| EC-5 | edge-case | `productId` dupliqués dans le snapshot | false | reject | `UNIQUE(checkout_intent_id, product_id)` sur les réservations : les lignes du snapshot sont uniques par produit. |
| EC-11 / EC-12 / EC-13 / EC-14 | edge-case | parse `{}`/tableau, `countryCode`, `billingCountryCode` | low | reject | La clé n'est écrite que par notre composant (valeurs validées côté page avec défaut `FR`). |
| EC-7 | edge-case | snapshot sans `customerSnapshot` | false | reject | Colonnes `NOT NULL` jsonb ; lignes purgées à 30 jours en entier. |
| BH-7 / BH-11 | blind-hunter | hygiène des tests E2E, `slice(0,200)` | low | reject | Aucun effet observable. |

## Design Notes

- Le jeton brut n'existe qu'en réponse de `reserveCheckoutIntent` ; son envoi par email est livré en Story 3.2, cette page ne dépend que de son hash.
- Le panier recharge `pdc_cart_v1` plutôt que d'ouvrir un second tunnel : un seul chemin de paiement, un seul garde CGV.

## Verification

**Commands:**
- `pnpm typecheck && pnpm lint && pnpm test` -- expected: 0 erreur ; seuls les 2 échecs préexistants (`checkout-ui`, `checkout-payment-api`) tolérés.
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run tests/unit/checkout-recovery.test.ts tests/unit/checkout-recovery-ui.test.tsx tests/unit/next-config.test.ts tests/unit/ad1-boundaries.test.ts` -- expected: 100 % vert, 0 skippé.
- `pnpm build && pnpm exec playwright test tests/e2e/checkout-reprise.spec.ts --workers=2` -- expected: build OK, E2E verts sur les 3 viewports.
