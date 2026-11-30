# Travail différé

*(Aucune tâche différée en attente — l'enveloppe Docker/Coolify v4.7/CI/sauvegardes R2 a été livrée et soldée avec la Story 1.1.)*

- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-traitement-idempotent-webhooks-stripe-creation-atomique-commandes.md`
  summary: Conserver ou régénérer le jeton de suivi brut (aujourd'hui seul `tracking_token_hash` est stocké) pour que l'email/`/suivi/[token]` de l'Épic 3 puisse émettre le lien.
  evidence: `generateTrackingTokenHash` jette `rawToken` ; aucun chemin ne peut transmettre le lien à la cliente.
- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-traitement-idempotent-webhooks-stripe-creation-atomique-commandes.md`
  summary: Story 2.5 — traiter `succeeded` sur intent `RELEASED`/`EXPIRED` (y compris retry après `payment_failed`), réservations perdues et stock insuffisant à la confirmation : `payment_incidents`, remboursement idempotent, libération des réservations laissées `RESERVED`.
  evidence: aujourd'hui ces cas journalisent `IGNORED_*` en HTTP 200 sans commande ni incident (sauf stock insuffisant), le client est débité sans commande.
- source_spec: `_bmad-output/implementation-artifacts/spec-2-5-tie-breaker-3ds2-tardif-recuperation-ou-remboursement-idempotent.md`
  summary: Story 2.5 (livrable 1) — cron `POST /api/internal/cron/expire-reservations` (secret sha256 + timingSafeEqual, `pg_try_advisory_lock`, lots `FOR UPDATE SKIP LOCKED`, `cancelIntent` tolérant « already succeeded », passage `EXPIRED`, libération promos, purge `rate_limits` et `checkout_intents` > 30 jours, rattrapage `PENDING` des factures).
  evidence: scindé du tie-breaker `3DS2` tardif : livrable indépendant (route interne + planification), relisible et fusionnable seul.
- source_spec: `_bmad-output/implementation-artifacts/spec-2-5-tie-breaker-3ds2-tardif-recuperation-ou-remboursement-idempotent.md`
  summary: Story 2.5 (livrable 3) — page `/commande/reprise/[token]` (`recovery_token_hash`, `Referrer-Policy: no-referrer`, `rate_limits`, réévaluation live stock/prix, nouveau cochage CGV, nouveau paiement) + E2E Playwright Flow 1 et Flow 2.
  evidence: scindé du tie-breaker : livrable UI/E2E distinct, ne dépend que des intents et de `recovery_token_hash` existants.
- source_spec: `_bmad-output/implementation-artifacts/spec-2-5-tie-breaker-3ds2-tardif-recuperation-ou-remboursement-idempotent.md`
  summary: Le cron `60 s` (Story 2.5 livrable 1) doit relancer `refundIntent` (clé `refund-{checkoutIntentId}`) pour les `payment_incidents` `REFUND_PENDING`/`REFUND_FAILED` encore `OPEN`, et traiter `RECOVERED` dans les emails/factures de l'Épic 3.
  evidence: le rejeu d'un événement webhook est un `DUPLICATE` ; un crash ou un échec Stripe après commit laisse la cliente débitée sans nouvelle tentative automatique.
