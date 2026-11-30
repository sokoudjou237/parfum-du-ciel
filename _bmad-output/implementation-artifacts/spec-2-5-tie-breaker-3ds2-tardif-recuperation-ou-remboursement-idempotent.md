---
title: 'Story 2.5 (livrable 2) : Tie-breaker 3DS2 tardif — récupération de commande ou remboursement idempotent'
type: 'feature'
created: '2026-11-30'
status: 'done'
baseline_commit: 'd86f0c08cdbc0aad21e0cbd58353ea9d1ce3fab8'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Un `payment_intent.succeeded` reçu après `EXPIRED`/`RELEASED` (3DS2 tardif, retry après `payment_failed`), ou lorsque le stock est insuffisant à la confirmation, est aujourd'hui journalisé `IGNORED_*` en `200` : la cliente est débitée sans commande ni remboursement.

**Approach:** Dans la transaction webhook existante, reverrouiller `products` (`ORDER BY id ASC FOR UPDATE`) : si le stock résiduel suffit, récupérer la commande (`EXPIRED_RECOVERY_CONFIRMED`) ; sinon marquer l'intent remboursé sans stock négatif et déclencher `refundIntent` idempotent après commit, avec `payment_incidents` en secours.

## Boundaries & Constraints

**Always:**
- Périmètre : `succeeded` sur intent `EXPIRED` ou `RELEASED`, et stock/quota insuffisant à la confirmation d'un intent `PAYMENT_CREATED`. Le contrôle montant/devise de la 2.4 reste prioritaire (écart -> incident `AMOUNT_MISMATCH`, ni commande ni remboursement automatique).
- Stock résiduel = capacité du pool réservé (`stock_quantity` en `CLASSIC`, `preorder_quota - preorder_sold_count` en `PREORDER`) moins la somme des réservations `RESERVED` non expirées (`expires_at > now`) des **autres** intents. Suffisant pour toutes les lignes -> décrément/incrément par `reserved_pool` exact, réservations et `promotion_redemptions` -> `CONFIRMED` (promo honorée car déjà encaissée, `order_id` renseigné), commande créée comme en 2.4, intent -> `EXPIRED_RECOVERY_CONFIRMED` (`confirmed_at`).
- Insuffisant -> aucune quantité physique modifiée ; intent -> `OVERSOLD_REFUNDED` si l'intent était `PAYMENT_CREATED`, `EXPIRED_REFUNDED` s'il était `EXPIRED`/`RELEASED`. La transaction insère un `payment_incidents` `REFUND_PENDING` (`OPEN`, `details` : montant, clé d'idempotence) ; **après commit** le module appelle `paymentProvider.refundIntent` (clé `refund-{checkoutIntentId}`, montant = `amount_received`) puis passe l'incident à `RESOLVED` (`refundId` en `details`) ; en cas d'échec il reste `OPEN` avec `kind = 'REFUND_FAILED'`, sans erreur remontée à Stripe (`200`).
- Verrous toujours dans l'ordre `products` triés puis intent ; un rejeu du même `event.id` reste un `200` idempotent sans second remboursement. Journal `webhook_events.outcome` : `RECOVERED`, `OVERSOLD_REFUNDED`, `EXPIRED_REFUNDED`. AD-1 : aucun import `stripe`/`infra` hors adaptateurs ; logs sans PII.

**Never:**
- Cron `60 s`, `/commande/reprise/[token]`, emails/alertes (Épic 3), facture, nouvelle migration de schéma ni nouvel enum.
- Stock négatif, appel Stripe dans la transaction SQL, remboursement sur écart de montant.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Récupération | `succeeded`, intent `EXPIRED`, stock résiduel suffisant | Commande `PAID`, stock décrémenté, intent `EXPIRED_RECOVERY_CONFIRMED`, outcome `RECOVERED` | N/A |
| Retry après échec | `payment_failed` (intent `RELEASED`) puis `succeeded`, stock suffisant | Commande récupérée comme ci-dessus | N/A |
| Stock pris par une autre | `succeeded` tardif, stock résiduel < quantité | Pas de commande, quantités intactes, intent `EXPIRED_REFUNDED`, `refundIntent` appelé 1 fois | Échec Stripe -> incident `REFUND_FAILED` `OPEN`, `200` |
| Survente à la confirmation | intent `PAYMENT_CREATED`, stock/quota insuffisant | Intent `OVERSOLD_REFUNDED`, réservations libérées, remboursement idempotent | idem |
| Précommande | pool `PREORDER` tardif | Quota résiduel contrôlé, `preorder_sold_count` jamais > quota | idem |
| Rejeu | même `event.id` | `200` `duplicate`, aucun second remboursement | N/A |
| Écart de montant | tardif avec `amount_received` ≠ total | Incident `AMOUNT_MISMATCH`, ni commande ni remboursement | N/A |

</frozen-after-approval>

## Code Map

- `src/infra/db/checkout-repository.ts` -- `processPaymentWebhookInTx` : remplacer les branches `IGNORED_INELIGIBLE` (CONFIRM) et `IGNORED_INSUFFICIENT_STOCK` par le tie-breaker ; extraire la création de commande déjà présente pour la réutiliser ; garder les verrous triés ; ne pas toucher `releaseSessionRowsInTx`.
- `src/modules/checkout-orders/{repository.ts,index.ts}` -- étendre `ProcessPaymentWebhookResult`/`PaymentWebhookOutcome` (`RECOVERED`, `OVERSOLD_REFUNDED`, `EXPIRED_REFUNDED`, `refund?: { paymentIntentId, amountCents, idempotencyKey, incidentId }`) ; port `resolvePaymentIncident` ; orchestration post-commit dans `handleStripeWebhook` (déjà branché sur `paymentProvider`).
- `src/infra/stripe/index.ts`, `src/ports/payment-provider.ts` -- `refundIntent` existant, inchangé.
- `src/db/schema/orders.ts` (`paymentIncidents`) -- colonnes existantes suffisantes ; statuts texte `OPEN`/`RESOLVED`.
- `tests/unit/checkout-webhook.test.ts` -- fixtures PG et `fakeProvider` à étendre (spy `refundIntent`) ; `tests/unit/ad1-boundaries.test.ts` doit rester vert.

## Tasks & Acceptance

**Execution:**
- [x] `src/infra/db/checkout-repository.ts` -- tie-breaker tardif/survente : stock résiduel, récupération ou intent remboursé + incident `REFUND_PENDING` -- `AD-3`/`AD-4`.
- [x] `src/modules/checkout-orders/{repository.ts,index.ts}` -- types, `refundIntent` post-commit idempotent, résolution/échec d'incident -- `AD-11`.
- [x] `tests/unit/checkout-webhook.test.ts` -- matrice complète (dont parallélisme de 2 webhooks et rejeu, jamais de stock négatif) -- `FR12`, `FR16`, `NFR1`.

**Acceptance Criteria:**
- Given un `succeeded` tardif, when le stock résiduel suffit, then exactement une commande est créée et le stock décrémenté une seule fois, même en cas de livraisons parallèles ; sinon aucun stock n'est modifié et un seul remboursement est émis.
- Given un échec de `refundIntent`, when le webhook répond, then la réponse reste `200` et un incident `OPEN` permet la reprise.

## Implementation Notes

## Spec Change Log

## Review Triage Log

| ID | Couche | Emplacement | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| BH-1 / EC-11 | blind-hunter, edge-case | `runPostCommitRefund` `reason: 'duplicate'` | medium | patch | Motif Stripe inexact pour survente/expiration, visible dans les données de litige ; remplacer par `requested_by_customer`. |
| EC-1 / BH-4 | edge-case, blind-hunter | `runPostCommitRefund` try/catch unique et `?.` silencieux | medium | patch | Si `resolvePaymentIncident` échoue après un remboursement réussi, l'incident est marqué `REFUND_FAILED` à tort (risque de double remboursement manuel) ; dépendances absentes silencieuses. |
| BH-2 / BH-3 / EC-10 / VG-note | blind-hunter, edge-case, verification-gap | incidents `REFUND_PENDING`/`REFUND_FAILED` sans reprise | high | defer | Aucun balayage ne relance le remboursement (rejeu du même `event.id` = `DUPLICATE`) ; le cron de la Story 2.5 livrable 1 doit relancer ces incidents avec la même clé d'idempotence. |
| BH-6 / EC-6 | blind-hunter, edge-case | plafond promo non revérifié à la récupération | low | reject | Le frozen impose « promo honorée car déjà encaissée » : l'intent exclut ce contrôle. |
| BH-7 | blind-hunter | tout intent `RELEASED` récupérable | false | reject | `release-draft` annule le PaymentIntent côté Stripe ; un `succeeded` après annulation n'arrive que si Stripe a déjà encaissé (« already succeeded »), cas à récupérer. |
| BH-8 | blind-hunter | écart de montant sans remboursement | low | reject | Le frozen `Never` exclut le remboursement sur écart de montant ; incident `AMOUNT_MISMATCH` conservé. |
| BH-9 | blind-hunter | valeurs d'enum non migrées | false | reject | `checkout_intent_status` contient déjà les trois statuts ; `incidents.kind/status` et `outcome` sont du texte. |
| BH-5 | blind-hunter | `resolvePaymentIncident` laxiste | low | reject | Appelée uniquement depuis le chemin post-commit avec un `incidentId` fraîchement créé ; aucun cas de réouverture atteignable. |
| BH-10 | blind-hunter | hygiène test (`console.spy`, blancs) | low | reject | Aucun effet observable. |
| EC-2 | edge-case | `reservations.length === 0` en tardif | low | reject | Les lignes de réservation d'un intent persistent (aucune suppression avant la purge 30 j du cron) : état non atteignable. |
| EC-3 / EC-5 / EC-9 / EC-13 | edge-case | réservations partielles, produit absent, `split(':')`, intent update sans garde | false | reject | Jeu de réservations figé à la création, `productIds` calculé sans filtre de statut, clés `uuid:POOL`, intent verrouillé `FOR UPDATE`. |
| EC-7 | edge-case | horloge appli vs DB | low | reject | Même `now` utilisé dans toute la transaction ; écart de quelques ms sans conséquence. |
| EC-8 | edge-case | `resolvePaymentIncident` ligne absente | low | reject | Idem BH-5. |
| EC-12 | edge-case | consommateurs de `ORDER_CREATED` seulement | false | reject | Aucun consommateur dans le code actuel (emails/facture = Épic 3, qui devra traiter `RECOVERED`). |
| EC-14 | edge-case | produit désactivé / pool modifié | low | reject | Le pool figé de la réservation est la source de vérité ; client déjà débité, refuser serait pire. |
| VG-1 | verification-gap | aucun trou de couverture | low | reject | Les 7 comportements modifiés ont des assertions (lignes 492-642). |

## Design Notes

- Les réservations d'un intent expiré ont un statut `RELEASED`/`EXPIRED` mais leurs lignes persistent : elles fournissent `reserved_pool` et quantités pour la récupération.
- L'incident `REFUND_PENDING` est écrit dans la transaction pour qu'un crash entre commit et appel Stripe laisse une trace ; la clé d'idempotence Stripe évite tout double remboursement.

## Verification

**Commands:**
- `pnpm typecheck && pnpm lint && pnpm test` -- expected: 0 erreur ; seuls 2 échecs préexistants (`checkout-ui`, `checkout-payment-api`) tolérés.
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run tests/unit/checkout-webhook.test.ts tests/unit/checkout-orders.test.ts tests/unit/ad1-boundaries.test.ts` -- expected: 100 % vert, 0 skippé.
- `pnpm build` -- expected: build `standalone` OK.
