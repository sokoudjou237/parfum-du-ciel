---
title: 'Story 3.1 (variante reçu Stripe) : Reçu Stripe automatique et lien de reçu sur la commande'
type: 'feature'
created: '2026-11-30'
status: 'done'
baseline_commit: 'e35746f56e3d6e1af8663f4a7c24c2954e3a6578'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Après un paiement CB réussi, la cliente ne reçoit aucun justificatif et la commande ne garde aucune référence vers le reçu de paiement ; la facture légale maison (AD-5) est reportée.

**Approach:** Faire envoyer le reçu par Stripe (`receipt_email` sur le `PaymentIntent`) et enregistrer, après confirmation de la commande, l'URL du reçu Stripe dans `orders.receipt_url` pour les futurs emails et la page de suivi.

## Boundaries & Constraints

**Always:**
- Port `PaymentProvider` : `CreatePaymentIntentInput.receiptEmail` (email normalisé de l'acheteuse) transmis à Stripe en `receipt_email` par `createIntent` ; nouvelle méthode `getReceiptUrl(paymentIntentId): Promise<string | null>` implémentée par l'adaptateur (`paymentIntents.retrieve` avec `expand: ['latest_charge']`, retourne `receipt_url`). L'email n'est jamais placé dans `metadata`, ni journalisé.
- Après un webhook qui crée une commande (`ORDER_CREATED` ou `RECOVERED`), **hors transaction SQL** et au mieux : appeler `getReceiptUrl`, ne retenir que les URL `https://pay.stripe.com/...`, enregistrer via `repository.setOrderReceiptUrl({ orderId, receiptUrl })` (écriture conditionnelle `receipt_url IS NULL`). Toute erreur est journalisée sans PII et n'affecte ni la commande ni la réponse `200`.
- Migration Drizzle générée (`pnpm db:generate`) : `orders.receipt_url text` nullable. Aucun autre changement de schéma.
- `.env.example` / documentation : liste de mise en service Stripe — Dashboard, Paramètres > E-mails aux clients > activer « Paiements réussis » ; Paramètres > Entreprise > Informations publiques (dénomination sociale, adresse et email du support, URL de politique de confidentialité). Préciser qu'aucun reçu n'est envoyé en mode test et que les liens de reçu expirent après 30 jours (Stripe renvoie un lien après vérification de l'email).

**Never:**
- Facture PDF maison, `invoice_counters`/`invoices`, R2, SDK S3, avoirs, Stripe Invoicing, `invoice_creation` ou passage aux Checkout Sessions.
- Afficher ou envoyer le lien (emails = Story 3.2, `/suivi` = Story 3.3) ; modifier le tunnel, le cookie ou la logique de réservation.
- Appel Stripe dans une transaction SQL ; bloquer ou échouer le webhook à cause du reçu.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Initiation | email acheteuse valide | `createIntent` reçoit `receiptEmail`, Stripe `receipt_email` posé, rien dans `metadata` | N/A |
| Commande créée | `succeeded` -> `ORDER_CREATED` | `getReceiptUrl` appelé après commit, `orders.receipt_url` renseigné | N/A |
| Reçu indisponible | `getReceiptUrl` lève ou renvoie `null` | Commande intacte, `receipt_url` nul, webhook `200` | Log sans PII |
| URL hors domaine | URL non `https://pay.stripe.com/` | Non enregistrée | Log sans PII |
| Rejeu | même `event.id` | `DUPLICATE`, aucun second appel Stripe | N/A |
| Récupération tardive | `RECOVERED` | Reçu enregistré comme pour une commande normale | N/A |
| Remboursement / ignoré | `OVERSOLD_REFUNDED`, `EXPIRED_REFUNDED`, `IGNORED_*` | Aucun appel `getReceiptUrl` | N/A |

</frozen-after-approval>

## Code Map

- `src/ports/payment-provider.ts`, `src/infra/stripe/index.ts` -- ajouter `receiptEmail` à `createIntent` et `getReceiptUrl` ; `refundIntent`/`verifyWebhook` inchangés.
- `src/modules/checkout-orders/index.ts` -- appel `createIntent` (~l.1103, `initiatePayment`) : passer l'email normalisé ; `handleStripeWebhook` : appel post-commit après `ORDER_CREATED`/`RECOVERED` (résultat porte `orderId`).
- `src/modules/checkout-orders/repository.ts`, `src/infra/db/checkout-repository.ts` -- port et implémentation de `setOrderReceiptUrl` ; ne pas toucher `processPaymentWebhookInTx`.
- `src/db/schema/orders.ts`, `drizzle/0007_*` -- colonne `receipt_url`.
- `.env.example` -- liste de mise en service Stripe.
- `tests/unit/{stripe-provider.test.ts,checkout-webhook.test.ts,checkout-payment-api.test.ts,checkout-cron.test.ts,checkout-recovery.test.ts}` -- mettre à jour les faux `PaymentProvider` (nouvelle méthode) et couvrir la matrice ; `ad1-boundaries.test.ts` doit rester vert.

## Tasks & Acceptance

**Execution:**
- [x] `src/ports/payment-provider.ts`, `src/infra/stripe/index.ts` -- `receiptEmail` et `getReceiptUrl` -- justificatif Stripe `AD-1`/`AD-4`.
- [x] `src/db/schema/orders.ts`, `drizzle/0007_*`, `src/modules/checkout-orders/{repository.ts,index.ts}`, `src/infra/db/checkout-repository.ts` -- colonne, port, envoi de l'email et enregistrement post-commit du reçu -- `FR18` (variante).
- [x] `.env.example` -- liste de mise en service Stripe -- exploitation.
- [x] `tests/unit/*` -- matrice complète et faux fournisseurs à jour -- `NFR1`.

**Acceptance Criteria:**
- Given un paiement initié avec un email valide, when `createIntent` est appelé, then `receipt_email` est transmis à Stripe sans fuite dans `metadata` ni logs.
- Given une commande créée par le webhook, when Stripe fournit un reçu `pay.stripe.com`, then `orders.receipt_url` est renseigné après commit et une erreur Stripe ne casse jamais le webhook.

## Implementation Notes

## Spec Change Log

## Review Triage Log

| ID | Couche | Emplacement | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| BH-1 / EC-1 / EC-claim / VG-note | blind-hunter, edge-case, verification-gap | `recordStripeReceipt` sans reprise | medium | defer | Un échec transitoire laisse `receipt_url` nul ; le lien n'est consommé qu'en 3.2/3.3, qui peuvent le récupérer à la demande (`getReceiptUrl`) ; le reçu est de toute façon envoyé par Stripe. Noté dans `deferred-work.md`. |
| VG-1 / VG-2 | verification-gap | `setOrderReceiptUrl` PG (écriture unique, UUID) et contrat `processPaymentWebhook` -> reçu | medium | patch | Retirer `isNull(receipt_url)` ou renommer `orderId` ne fait échouer aucun test (dépôt mocké) ; ajouter un test PG réel. |
| BH-5 | blind-hunter | commentaire de remboursement orphelin | low | patch | Correction directe : replacer le commentaire. |
| BH-2 | blind-hunter | lien de reçu non exposé | low | reject | Le `Never` du frozen exclut l'affichage ou l'envoi (3.2/3.3). |
| BH-3 / EC-2 | blind-hunter, edge-case | appel Stripe inline dans le webhook | low | reject | Un `paymentIntents.retrieve` dure quelques centaines de ms, très en dessous du délai Stripe ; garde d'erreur déjà présente. |
| BH-4 / EC-8 / EC-9 | blind-hunter, edge-case | logs minces, `false` ignoré, câblage absent silencieux | low | reject | Même pattern accepté pour les remboursements ; aucun effet métier. |
| BH-6 / BH-9 | blind-hunter | `.env.example` (mode test, expiration 30 j) | low | reject | Le texte indique déjà qu'aucun reçu n'est envoyé en test et que le lien expire à 30 jours. |
| BH-7 / EC-4 | blind-hunter, edge-case | `receipt_email` invalide / clé d'idempotence | false | reject | L'email est validé par Zod (`.email`) avant `createIntent` ; la clé d'idempotence est l'id d'un intent créé à chaque initiation. |
| BH-8 | blind-hunter | information de confidentialité | low | reject | Contenu éditorial (page confidentialité), pas du code ; signalé à l'utilisatrice. |
| EC-3 | edge-case | identifiant PI de l'événement vs commande | false | reject | La commande est créée à partir de ce même `payment_intent_id`. |
| EC-5 / VG-note | edge-case, verification-gap | `startsWith` vs `new URL` | low | reject | Le préfixe se termine par `/` : un hôte voisin (`pay.stripe.com.evil.tld`) ne correspond pas. |
| EC-6 | edge-case | charge non réussie | false | reject | L'événement traité est `payment_intent.succeeded` : `latest_charge` est la charge réussie. |
| EC-10 | edge-case | autres implémentations du port | false | reject | `tsc` passe : toutes les implémentations et fakes sont à jour. |
| BH-10 | blind-hunter | migration sans saut de ligne, pas de contrainte de longueur | low | reject | Aucun effet. |

## Design Notes

- Le reçu Stripe n'est pas une facture légale numérotée : la facture `PDC-AAAA-NNNNNN` (AD-5, `FR18`, Story 3.1 d'origine) et les avoirs sont reportés (`deferred-work.md`) ; la documentation de planification n'est pas modifiée par cette story.
- En mode `succeeded`, Stripe envoie le reçu lui-même ; l'enregistrement de l'URL sert aux futurs emails (3.2) et au suivi (3.3).

## Verification

**Commands:**
- `pnpm db:generate && pnpm typecheck && pnpm lint && pnpm test` -- expected: migration propre, 0 erreur, tests verts.
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run tests/unit/stripe-provider.test.ts tests/unit/checkout-webhook.test.ts tests/unit/ad1-boundaries.test.ts` -- expected: 100 % vert, 0 skippé.
- `pnpm build` -- expected: build `standalone` OK.
