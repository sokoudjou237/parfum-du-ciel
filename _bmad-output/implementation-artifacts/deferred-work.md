# Travail différé

*(Aucune tâche différée en attente — l'enveloppe Docker/Coolify v4.7/CI/sauvegardes R2 a été livrée et soldée avec la Story 1.1.)*

- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-traitement-idempotent-webhooks-stripe-creation-atomique-commandes.md`
  summary: Conserver ou régénérer le jeton de suivi brut (aujourd'hui seul `tracking_token_hash` est stocké) pour que l'email/`/suivi/[token]` de l'Épic 3 puisse émettre le lien.
  evidence: `generateTrackingTokenHash` jette `rawToken` ; aucun chemin ne peut transmettre le lien à la cliente.
- source_spec: `_bmad-output/implementation-artifacts/spec-2-4-traitement-idempotent-webhooks-stripe-creation-atomique-commandes.md`
  summary: Story 2.5 — traiter `succeeded` sur intent `RELEASED`/`EXPIRED` (y compris retry après `payment_failed`), réservations perdues et stock insuffisant à la confirmation : `payment_incidents`, remboursement idempotent, libération des réservations laissées `RESERVED`.
  evidence: aujourd'hui ces cas journalisent `IGNORED_*` en HTTP 200 sans commande ni incident (sauf stock insuffisant), le client est débité sans commande.
