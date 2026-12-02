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
- source_spec: `_bmad-output/implementation-artifacts/spec-3-1-recu-stripe-automatique-et-lien-de-recu-sur-la-commande.md`
  summary: Story 3.1 d'origine reportée — facture PDF séquentielle immuable `PDC-AAAA-NNNNNN` (`invoice_counters`/`invoices`, rendu `@react-pdf/renderer`, archivage R2 privé 10 ans avec adaptateur `ObjectStorage` et SDK S3, rattrapage cron/lecture) et avoirs `AV-AAAA-NNNNNN` ; à valider avec le comptable puis à reprendre si le reçu Stripe ne suffit pas. Prévoir l'adresse postale de la vendeuse dans `store_settings` et mettre à jour AD-5 / `FR18` / `NFR5` / epics 3.1 si la décision est définitive.
  evidence: décision utilisateur du 2026-11-30 « Reçu Stripe seulement » ; le reçu Stripe n'est pas une facture légale numérotée.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-1-recu-stripe-automatique-et-lien-de-recu-sur-la-commande.md`
  summary: Obtenir le lien de reçu à la demande (appeler `paymentProvider.getReceiptUrl` quand `orders.receipt_url` est nul) lors de l'envoi de l'email de confirmation (3.2) et de l'affichage dans `/suivi` (3.3) ; prévoir que le lien Stripe expire après 30 jours.
  evidence: `recordStripeReceipt` est best-effort, sans reprise ; un rejeu du webhook est un `DUPLICATE`.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-2-emails-transactionnels-clientes-infrastructure.md`
  summary: Story 3.2 (lot 2) — alertes admin par email vers `store_settings.admin_alert_email` : nouvelle commande (webhook `ORDER_CREATED`/`RECOVERED`) et franchissement descendant exact du seuil de stock/quota bas (`previousAvailable > low_stock_threshold && nextAvailable <= low_stock_threshold` sur le pool actif, à calculer dans la transaction de confirmation).
  evidence: scindé des emails clientes : lot indépendant réutilisant l'infrastructure `email_logs`/gabarits du lot 1.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-2-emails-transactionnels-clientes-infrastructure.md`
  summary: Story 3.2 (lot 3) — emails `SHIPPED`/`READY_FOR_PICKUP` et annulation/remboursement administratrice (déclencheurs = Épic 4 `/admin/commandes`), puis création de compte/mot de passe oublié (déclencheur = Better Auth, Story 3.4).
  evidence: aucun déclencheur métier n'existe encore ; les gabarits et le service d'envoi du lot 1 sont réutilisables.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-2-emails-transactionnels-clientes-infrastructure.md`
  summary: Balayage cron des emails : relancer les lignes `email_logs` `FAILED` (tentatives bornées) et reprendre les `PENDING` périmés (bail), puis purger `recipient_email` après une durée de conservation à définir (RGPD).
  evidence: `claim` ne reprend que `FAILED` sur nouveau déclenchement de l'événement ; un rejeu de webhook est un `DUPLICATE` et un crash laisse la ligne `PENDING` à jamais ; aucune purge n'existe.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-3-suivi-invite-anti-enumeration-et-recu.md`
  summary: Story 3.3 — formulaire de renvoi du lien de suivi sur `/suivi/[token]` (numéro + email, réponse neutre, nouvel email `TRACKING_LINK_RESEND`, limite de débit), garde `order.anonymized_at IS NULL` avec la Story 3.4, et endpoint `GET /api/invoices/[orderNumber]` si la facture PDF maison est reprise.
  evidence: AC d'origine de la 3.3 ; reportés pour tenir la spec et parce que la facture PDF est remplacée par le reçu Stripe.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-4-compte-client-authentification-et-historique.md`
  summary: Story 3.4 (lot 2) — onglet « Données personnelles & RGPD » de `/compte` : export JSON structuré des données de la cliente (profil, commandes, snapshots, consentements CGV), limité à `WHERE user_id = session.user.id`.
  evidence: scindé du lot 1 (authentification et historique) ; dépend de la table `users` et de `/compte` du lot 1.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-4-compte-client-authentification-et-historique.md`
  summary: Story 3.4 (lot 3) — anonymisation RGPD : `Dialog` (focus initial `Annuler`, rappel conservation 10 ans, case de confirmation), refus si une commande liée est `PAID`/`PREORDER_PAID`, transaction unique (tombstone `anonymized-[uuid]@anonymized.invalid`, purge `sessions`/`accounts`/`verifications`, effacement PII sur `orders` + `tracking_token_hash = NULL` + `anonymized_at`, purge `checkout_intents` liés et `contact_requests` clos, pseudonyme `email_logs.recipient_email`), déconnexion immédiate ; ajouter la garde `anonymized_at IS NULL` aux pages `/suivi` ; interdit sur le compte `ADMIN`.
  evidence: scindé du lot 1 ; dépend des tables et de la session du lot 1 ; `rgpd_requests` et la purge de rétention `email_logs` y seront traités.
- source_spec: `_bmad-output/implementation-artifacts/spec-3-4-compte-client-authentification-et-historique.md`
  summary: Story 3.4 — vérification d'email (inscription) puis rattachement vérifié des commandes invitées au compte ; lever la distinction de statut HTTP à l'inscription avec un email existant ; connexion/onglet "Compte" depuis l'en-tête et redirection vers la page d'origine après connexion.
  evidence: le lot 1 n'exige pas la vérification d'email et ne rattache que les commandes passées connectée (risque de captation d'anciennes commandes par usurpation d'email).
- source_spec: `_bmad-output/implementation-artifacts/spec-6-3-a-propos-du-ministere-et-contact-invitation.md`
  summary: Formulaire de contact — motif « sujet de prière » : mention de consentement et de conservation (une demande de prière révèle une conviction religieuse, donnée sensible RGPD art. 9), texte à valider avec le client, et durée de conservation ou purge des `contact_requests` correspondantes.
  evidence: le lot 6.3 collecte ces demandes sans mention ni traitement particulier ; l'email d'alerte part en clair vers l'adresse du ministère.

- source_spec: `_bmad-output/implementation-artifacts/spec-4-3-pilotage-precommandes-arrivages-et-bascule-classique.md`
  summary: Étendre le filtre `/admin/produits?filtre=reservations` aux produits inactifs et aux réservations actives cross-pool (ex. réservations `PREORDER` 3DS2 restées ouvertes après bascule `CLASSIC`).
  evidence: `listAdminCatalog` (`src/modules/catalog/index.ts`) force `dbStatusFilter = 'actifs'` et filtre sur `availability.activeReserved > 0` (pool courant uniquement), comportement hérité de la Story 4.2.
- source_spec: `_bmad-output/implementation-artifacts/spec-4-3-pilotage-precommandes-arrivages-et-bascule-classique.md`
  summary: Durcir `EditeurProduitAdmin` et le CRUD catalogue (validation stricte des entiers sans troncature `parseInt`, plafond 12 images vérifié avant upload R2 + `URL.revokeObjectURL`, invalidation `categorySlugs` sur `deleteAdminProductAction`, `productCount` réel sur `updateAdminCategory`, mapping PG `23503`).
  evidence: Défauts préexistants de la Story 4.2 relevés dans `src/components/admin/editeur-produit-admin.tsx`, `src/modules/catalog/index.ts`, `src/infra/db/catalog-repository.ts` et `src/app/admin/(protected)/produits/actions.ts`.
- source_spec: `_bmad-output/implementation-artifacts/spec-4-3-pilotage-precommandes-arrivages-et-bascule-classique.md`
  summary: Ajouter un bloc `catch` dans `GestionProduitsAdmin.handleConfirmDelete` pour fermer la modale et afficher un toast destructif en cas d'échec réseau/serveur.
  evidence: `src/components/admin/gestion-produits-admin.tsx` (Story 4.2) utilise `try/finally` sans `catch` autour de `actions.deleteProduct`.
