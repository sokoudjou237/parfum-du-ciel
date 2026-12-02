# Epic 4 Context: Back-Office Administrateur Sans Développeur (Boutique, Commandes, RGPD & Vitrine)

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Donner à la créatrice un back-office privé mono-marchand (`/admin`) pour piloter seule sa boutique PARFUM DU CIEL sans développeur : catalogue et visuels sur R2, précommandes et arrivages avion/bateau avec bascule en vente classique, promotions, grilles de livraison, TTL et TVA, commandes/expéditions/remboursements avec avoirs, annuaire clients et RGPD, bannières planifiées et 5 pages fixes. Chaque modification doit se refléter immédiatement en boutique, sans redéploiement. Conformément à la proposition de changement du 30 nov. 2026 (site unique du ministère), la Story 4.6 couvre aussi les pages éditoriales du ministère et le téléversement R2 livré en 4.1 sert de prérequis à l'Épic 7.

## Stories

- Story 4.1: Authentification privée `ADMIN` (`seed-admin.ts`), tableau de bord KPI et téléversements présignés R2
- Story 4.2: Gestion autonome du catalogue simple, catégories et visuels (`/admin/produits`)
- Story 4.3: Pilotage des précommandes, arrivages avion/bateau et bascule vente classique
- Story 4.4: Configuration autonome des promotions, livraisons multi-zones, TTL et TVA
- Story 4.5: Gestion des commandes, précommandes, expéditions et remboursements/avoirs
- Story 4.6: Annuaire clients & RGPD (`/admin/clients`) et éditeur bannières / 5 pages fixes (`/admin/contenu`)

## Requirements & Constraints

- Un seul compte `ADMIN`, créé uniquement par script CLI hors HTTP (`src/db/seed-admin.ts`, seulement si aucun `ADMIN` n'existe) ; aucune inscription publique ni CAPTCHA sur `/admin/connexion` ; l'`ADMIN` ne peut pas s'auto-anonymiser. Non authentifié ou `CUSTOMER` : redirection ou `401`/`403` neutre.
- Catalogue : prix TTC en centimes, poids en grammes, formats d'expédition ; `alt_text` obligatoire sur chaque média (ou `is_decorative`/`alt=""`) ; suppression d'un produit déjà référencé par commandes/réservations = soft-delete (`deleted_at`, `is_active=false`), brouillon jamais vendu = suppression physique avec clés R2.
- Précommandes : `preorder_quota` + fenêtre d'expédition ; toute modification de stock/quota est journalisée (`stock_adjustments`, libellé d'arrivage) ; jamais de diminution sous les réservations actives ni sous le total déjà dû aux `PREORDER_PAID` ; la bascule `PREORDER -> CLASSIC` n'expose en vente immédiate que le surplus libre et conserve les précommandes payées.
- Promos : `%` en bps, `€` en cents, prix barré, cumul, plancher d'achat, plafonds d'usage global/par cliente, fenêtres de dates. Livraison : pas de trou ni de chevauchement de tranches de poids par zone/format/méthode, activation de destination, douane (mode/surcharge/notice), retrait Toulouse. TTL de réservation `5–10+ min` (défaut 10) ; régime TVA (`art. 293 B` <-> taux configurable en bps) avec double confirmation, sans jamais altérer les factures déjà émises.
- Commandes : filtres `Toutes`, `Précommandes` (`PREORDER`/`MIXED`), `Classiques`, `Prêtes au retrait` ; passage `READY_FOR_PICKUP` (adresse atelier Toulouse) ou `SHIPPED` (n° ou lien transporteur) envoie l'email correspondant ; remboursement total/partiel Stripe idempotent, commande `REFUNDED`/`CANCELED`, avoir `AV-AAAA-NNNNNN` immuable, email d'annulation/remboursement ; en cas d'échec PSP, statut intact, pas de double remboursement, toast persistant.
- Clients/RGPD : annuaire unifiant comptes, invités (regroupés par email normalisé) et demandes `/contact?objet=rgpd` ; export JSON ; anonymisation refusée tant qu'une commande liée est `PAID`/`PREORDER_PAID`, rappel conservation comptable 10 ans.
- Éditorial : bannières `ANNOUNCEMENT`, `HERO` (1–3), `COLLECTION_CARD` (2–4) avec visuels desktop/mobile, ordre et fenêtres `starts_at`/`ends_at` ; 5 slugs fixes uniquement (`/a-propos`, `/faq`, `/contact`, `/cgv`, `/mentions-legales`), titre/Markdown/SEO (couvrant les pages du ministère) ; prévisualisation avant publication ; aucune route libre.
- Alertes seuil bas et avis en attente mis en avant sur le tableau de bord (la modération des avis relève de l'Épic 5).

## Technical Decisions

- Défense en profondeur : `requireAdmin()` en première instruction de chaque page `/admin/(protected)/**`, Server Action admin et Route Handler `/api/admin/**` (jamais la garde `layout.tsx` seule) ; `src/proxy.ts` ne sert qu'à la redirection UX. Auth via Better Auth (`role` défaut `CUSTOMER`, `input: false`).
- Upload : `POST /api/admin/uploads/presign` (`S3Client` `src/infra/r2/`, checksums `WHEN_REQUIRED`), MIME `jpeg/png/webp/avif` uniquement (jamais SVG), `<= 10 Mo` signé, clé immuable sous `products/` ou `editorial/`, `Cache-Control: public, max-age=31536000, immutable`. La base ne persiste que `r2_key` (URL dérivée de `R2_PUBLIC_BASE_URL`) ; tout remplacement/suppression met à jour la DB puis fait `deleteObject` de l'ancienne clé.
- Cache : lectures temps réel (disponibilité, promos/bannières par `NOW()`) en `force-dynamic` ; métadonnées via `CACHE_TAGS` (`src/lib`) invalidés par `revalidateTag`/`revalidatePath` à chaque mutation admin.
- Modules concernés : `catalog`, `inventory`, `pricing-shipping`, `settings`, `checkout-orders`, `invoicing`, `customers-rgpd`, `editorial`, via leurs `index.ts` ; services externes uniquement par ports (`ObjectStorage`, `PaymentProvider.refundIntent`, `EmailSender`). Validation Zod à toutes les frontières, conservation des saisies sur erreur.
- Tables : `stock_adjustments` (`product_id`, `admin_user_id`, `sale_mode`, `delta`, `reason`, `batch_label`, `created_at`), `store_settings`, `shipping_zones`/`shipping_rates`, `promotions`/`promotion_targets`, `editorial_banners`, `editorial_pages`, `contact_requests`, `rgpd_requests`.
- Factures/avoirs : téléchargement via `GET /api/invoices/[orderNumber]` (admin autorisé) ; l'avoir est émis hors transaction SQL, la facture d'origine n'est jamais modifiée. Anonymisation en transaction unique (AD-7) ; les PDF restent accessibles en admin seul.
- Markdown éditorial strict, sans HTML brut.

## UX & Interaction Patterns

- Mise en page `shadcn/ui` : `barre-laterale-admin` (`240 px` `lg+`, `Sheet` `< lg`, items `>= 44 px`, badge avis en attente) ; entrées : Tableau de bord, Produits & Stocks, Promotions, Commandes & Précommandes, Avis clients, Clients & RGPD, Bannières & Pages, Livraison & Paramètres ; pas de barre de navigation mobile basse sur `/admin/*`.
- `carte-kpi-admin` : `tabular-nums`, alertes seuil bas en `status-preorder-bg`, clic filtrant l'écran cible.
- `tableau-gestion-admin` : pagination serveur (pas de scroll infini), onglets, tri `aria-sort`, actions `>= 44x44 px`, cartes empilées ou conteneur `tabindex="0"` sous `640 px`.
- `editeur-contenu-admin` : saisies conservées sur erreur ; aperçu encadré `accent-foil` avec bandeau `status-preorder-bg`.
- `modale-admin` : `Dialog` à 1 niveau, focus initial sur `Annuler` pour toute action irréversible (suppression/soft-delete, stock à `0`, bascule TVA, remboursement, anonymisation).
- `notification-toast` : bas-droite desktop, bas-centre mobile (`bottom-4` sur `/admin/*`), erreurs persistantes `destructive`, fermeture `>= 44x44 px`.
- Ton factuel et direct en admin ; WCAG 2.2 AA (focus visible, cibles `>= 44 px`).

## Cross-Story Dependencies

- 4.1 est le socle : `requireAdmin()`, layout/sidebar et présignature R2 servent 4.2 à 4.6 (et l'Épic 7 pour R2) ; le KPI avis/alertes s'appuie sur 4.3 et l'Épic 5.
- 4.2 et 4.3 partagent `/admin/produits` ; 4.3 repose sur les réservations/quotas de l'Épic 2 (`stock_reservations`, `reserved_pool`).
- 4.4 consomme les moteurs prix/livraison de l'Épic 1/2 ; la bascule TVA doit respecter l'immuabilité des factures de l'Épic 3.
- 4.5 s'appuie sur la facturation, les avoirs et les emails de l'Épic 3 (statuts, `/api/invoices`) et sur `refundIntent` de l'Épic 2.
- 4.6 réutilise l'anonymisation RGPD de l'Épic 3 (story 3.4) et l'affichage public éditorial de l'Épic 1 ; 4.2 et 4.6 réutilisent le presign de 4.1.
- L'Épic 5 (`/admin/avis`, favoris) s'appuie sur le socle admin de 4.1.
