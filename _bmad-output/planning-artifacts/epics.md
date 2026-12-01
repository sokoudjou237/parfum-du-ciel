---
status: final
stepsCompleted:
  - step-01-validate-prerequisites
  - step-02-design-epics
  - step-03-create-stories
  - step-04-final-validation
inputDocuments:
  - _bmad-output/specs/spec-ecommerce-agendas-calendriers/SPEC.md
  - _bmad-output/specs/spec-ecommerce-agendas-calendriers/pricing-shipping-and-stock-rules.md
  - _bmad-output/specs/spec-ecommerce-agendas-calendriers/payment-compliance-and-notifications.md
  - _bmad-output/specs/spec-ecommerce-agendas-calendriers/editorial-banners-and-pages-rules.md
  - _bmad-output/specs/spec-ecommerce-agendas-calendriers/brand-and-design-direction.md
  - _bmad-output/planning-artifacts/ux-designs/ux-chlorophyll-2026-11-26/DESIGN.md
  - _bmad-output/planning-artifacts/ux-designs/ux-chlorophyll-2026-11-26/EXPERIENCE.md
  - _bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/ARCHITECTURE-SPINE.md
---

# PARFUM DU CIEL - Découpage en Épics et Stories

## Overview

Ce document fournit le découpage complet en épics et user stories de la boutique e-commerce **PARFUM DU CIEL** (*Ministère des Femmes*, code projet `chlorophyll`), en décomposant de façon traçable l'ensemble des exigences extraites du contrat produit (`CAP-1` à `CAP-11`), du système UX (`DESIGN.md` & `EXPERIENCE.md`) et de l'architecture technique (`ARCHITECTURE-SPINE.md`).

## Requirements Inventory

### Functional Requirements

- **FR1:** Les visiteurs peuvent parcourir le catalogue simple d'agendas 2027, calendriers 2027 et futurs accessoires pré-personnalisés depuis l'accueil, les collections (`/collections/toutes`, `/collections/[slug]`) et les catégories, avec tri et filtrage sur mobile et desktop (`CAP-1`).
- **FR2:** Les visiteurs peuvent rechercher des créations par titre ou catégorie via un champ de recherche à la demande et accéder directement aux résultats ou à la fiche produit correspondante (`CAP-1`).
- **FR3:** Les visiteurs peuvent consulter chaque fiche produit (`/produits/[slug]`) présentant galerie photos `3:4`, titre, note moyenne des avis approuvés, badge d'état (`En stock`, `Précommande` avec fenêtre estimée, `Temporairement indisponible`, `Épuisé`), prix TTC (et prix barré si remise), mention fiscale (`art. 293 B du CGI` par défaut), description, poids/format indicatif et 2 encarts récapitulatifs de livraison (`CAP-1`, `CAP-5`, `CAP-9`, `CAP-11`).
- **FR4:** Les visiteurs peuvent ajouter des produits au panier, modifier les quantités dans le tiroir panier dynamique dans la limite de `disponible_vente`, ou supprimer un article avec recalcul immédiat côté serveur du sous-total et rappel explicite de non-réservation du stock avant paiement (`CAP-1`, `CAP-5`).
- **FR5:** Les acheteurs peuvent saisir et appliquer au maximum un code promo au panier/checkout (avec gestion des remises `%`, `€` fixe, prix barré, dates de validité, plafond d'usage global et par client, non-cumul par défaut sauf option explicite et plancher à `0,00 €`) (`CAP-1`, `CAP-4`).
- **FR6:** Les acheteurs peuvent finaliser une commande ou précommande via le tunnel checkout en 3 étapes en mode invité (sans création de compte obligatoire) ou authentifié, en renseignant leur identité, leur adresse de facturation distincte et, le cas échéant, leur adresse de livraison sans ressaisie inutile (`CAP-2`).
- **FR7:** Le tunnel checkout détecte automatiquement les destinations ultramarines DROM (`RE`, `GP`, `MQ`, `GF`, `YT` et préfixes postaux `971`–`976`, notamment La Réunion `974`) pour router vers la grille tarifaire DROM dédiée (`CAP-2`).
- **FR8:** Les acheteurs peuvent sélectionner au checkout l'une des options de livraison actives éligibles : `Retrait Toulouse` (`0,00 €` sans adresse transporteur, quartier affiché avant paiement puis adresse exacte et consignes après confirmation), `France métropolitaine` (Standard, Express, Point Relais, franco de port configurable), `La Réunion / DROM` et `International` (`Île Maurice`, `Madagascar`, Afrique, Monde) (`CAP-2`, `CAP-4`).
- **FR9:** Le système calcule autoritairement côté serveur les frais de livraison selon la zone active, le poids total cumulé (`SUM(weight_grams * quantity)`), le format maximal enveloppant du panier, le mode d'expédition et les éventuels suppléments ou notices douanières (`NONE`, `AT_ARRIVAL`, `SURCHARGE_INCLUDED`), avec persistance de la notice jusqu'à l'étape 3 et sur la commande (`CAP-2`, `CAP-4`).
- **FR10:** Le tunnel checkout impose une case à cocher CGV explicite et non pré-cochée (dont l'acceptation est horodatée en base) avant tout déclenchement de réservation stock TTL, d'Apple Pay / Google Pay ou de paiement par carte bancaire (`CAP-2`).
- **FR11:** Les acheteurs règlent en euro (`EUR`) par carte bancaire via formulaire tokenisé SAQ A et authentification forte `3DS2` ; le paiement est vérifié exclusivement par webhook PSP signé idempotent et protégé par un contrôle d'écart de montant (`409 PRICE_CHANGED`) (`CAP-2`, `CAP-9`).
- **FR12:** En cas d'échec ou d'expiration du paiement CB, la réservation est libérée et l'acheteur reçoit un lien sécurisé (`/commande/reprise/[token]`) permettant de recharger sa session checkout, réévaluer le stock/les prix en direct, cocher de nouveau les CGV et relancer le paiement (`CAP-2`, `CAP-5`, `CAP-7`).
- **FR13:** Chaque produit fonctionne soit en mode `CLASSIC` (capacité basée sur `stock_quantity`), soit en mode `PREORDER` (capacité `preorder_quota - preorder_sold_count` avec fenêtre d'expédition estimée affichée en boutique, encaissement CB immédiat et statut commande `PREORDER_PAID`) (`CAP-9`).
- **FR14:** Les paniers mixtes mêlant articles `CLASSIC` et `PREORDER` sont traités en commande unique et paiement unique (`order_type = 'MIXED'`, statut initial `PREORDER_PAID`) avec expédition groupée consolidée à la date de précommande la plus tardive (`CAP-2`, `CAP-9`).
- **FR15:** Au déclenchement du paiement CB, le système verrouille atomiquement les quantités demandées pendant un TTL paramétrable en administration (`10 min` par défaut, plage recommandée `5–10+ min`), affiche « Temporairement indisponible » aux autres visiteurs lorsque `disponible_vente == 0` avec réservations actives, et bloque l'achat avec « Épuisé » à capacité réelle nulle (`CAP-2`, `CAP-5`).
- **FR16:** Une tâche automatisée libère chaque minute les réservations expirées et annule les intentions de paiement PSP non capturées ; si un webhook `payment_intent.succeeded` (`3DS2`) arrive tardivement après expiration, le système confirme la commande si du stock résiduel suffit, sinon déclenche automatiquement un remboursement intégral sans survente et alerte client + administratrice (`CAP-2`, `CAP-5`).
- **FR17:** L'administratrice peut ajuster manuellement stocks physiques et quotas (y compris réception de vagues partielles avion/bateau) avec traçabilité d'écart, et basculer un produit `PREORDER -> CLASSIC` sur surplus libre net sans altérer les `PREORDER_PAID` existantes (`CAP-5`, `CAP-9`).
- **FR18:** À confirmation définitive par webhook, le système attribue un identifiant public de commande non séquentiel (`CMD-...`) et un numéro de facture séquentiel sans rupture (`PDC-AAAA-NNNNNN`), génère puis archive la facture PDF (`art. 293 B du CGI` par défaut ou ventilation HT/TVA/TTC si TVA activée) et émet un avoir immuable (`AV-AAAA-NNNNNN`) lors de tout remboursement (`CAP-2`, `CAP-6`, `CAP-7`).
- **FR19:** Le système envoie les 7 notifications email transactionnelles contractuelles (confirmation commande/précommande + lien suivi + facture PDF ; échec/expiration CB + lien reprise ; passage à `SHIPPED` / `READY_FOR_PICKUP` ; annulation/remboursement ; création compte / mot de passe oublié ; alerte admin nouvelle commande ; alerte admin au franchissement descendant du seuil de stock/quota bas) (`CAP-5`, `CAP-7`, `CAP-9`).
- **FR20:** Tout acheteur (y compris invité) peut suivre sa commande ou précommande et télécharger sa facture PDF via `/suivi` (`n° de commande` + vérification secondaire `email` ou `code postal`, réponse neutre) ou via le lien sécurisé `/suivi/[token]` (avec contrôle secondaire avant d'exposer adresse complète, consignes Toulouse et facture) (`CAP-7`).
- **FR21:** Les acheteurs peuvent optionnellement créer et utiliser un compte client (`/connexion`, `/compte`) pour retrouver leur historique commandes/précommandes, télécharger leurs factures PDF, exporter leurs données RGPD et demander l'anonymisation de leur compte (différée tant qu'une commande/précommande reste ouverte) (`CAP-2`, `CAP-7`).
- **FR22:** Les visiteurs et clients connectés peuvent ajouter ou retirer des produits dans leurs `Favoris` (persistés en navigateur pour les invités, synchronisés en base lors de la connexion) et consulter `/favoris` avec disponibilité et prix actualisés en direct pour ajouter au panier en un clic (`CAP-10`).
- **FR23:** Les fiches produits affichent la note moyenne et les avis approuvés (`APPROVED`) paginés, tandis que les clientes authentifiées ou justifiant d'une commande finalisée (`SHIPPED` / `READY_FOR_PICKUP`) peuvent déposer au maximum `1` avis (`1–5` étoiles et commentaire texte) mis en file d'attente `PENDING` (avec badge *Achat vérifié* si lié à une commande livrée/retirée) (`CAP-11`).
- **FR24:** L'administratrice s'authentifie sur `/admin/connexion` dans un espace privé mono-marchand (`/admin`) exposant les KPI clés (commandes du jour, précommandes en attente, réservations actives, alertes seuil bas, avis en attente de modération) (`CAP-3`, `CAP-5`, `CAP-6`, `CAP-11`).
- **FR25:** L'administratrice crée, modifie et supprime (soft-delete si déjà commandé) fiches produits simples, catégories, prix TTC, poids en grammes, formats d'expédition et photographies (upload direct R2 + `alt_text` obligatoire) sans intervention d'un développeur (`CAP-3`).
- **FR26:** L'administratrice crée, planifie et désactive campagnes promotionnelles et codes promo (`/admin/promotions`) et paramètre zones de livraison, grilles tarifaires `poids × format × mode`, frais/notices douaniers, option retrait Toulouse, durée TTL de réservation et régime/taux TVA (`/admin/parametres`) (`CAP-4`).
- **FR27:** L'administratrice consulte, filtre (`Toutes`, `Précommandes`, `Classiques`, `Prêtes au retrait`), met à jour (`READY_FOR_PICKUP`, `SHIPPED` avec numéro de suivi) et annule/rembourse les commandes et précommandes avec accès direct aux factures PDF et avoirs (`/admin/commandes`) (`CAP-6`, `CAP-7`).
- **FR28:** L'administratrice consulte l'annuaire unifié des clients (comptes + acheteurs invités consolidés par email) et des messages `/contact`, puis exécute export ou anonymisation RGPD sous contrainte de conservation comptable de 10 ans (`/admin/clients`) (`CAP-6`, `CAP-7`, `CAP-8`).
- **FR29:** L'administratrice édite et planifie (`starts_at` / `ends_at`) les bannières à champs fixes (`bandeau-annonce`, `1–3` slides Hero desktop/mobile, `2–4` cartes *Collections* `3:4`) et édite avec prévisualisation les 5 pages informatives fixes (`/a-propos`, `/faq`, `/contact`, `/cgv`, `/mentions-legales`) dans `/admin/contenu` (`CAP-8`).
- **FR30:** L'administratrice modère les avis clients dans `/admin/avis` (`Approuver` / `Rejeter`), provoquant l'actualisation immédiate des avis visibles et de la note moyenne sur les fiches produits (`CAP-11`).
- **FR31:** Le site unique du ministère expose une navigation à 9 rubriques (Accueil, À propos, Enseignements, Devant le trône, Formations, Actualités, Boutique, Nous soutenir, Nous contacter) dont la visibilité est configurable : une rubrique non prête est masquée, jamais un lien mort ; la boutique reste accessible sous `/boutique` sans changer les adresses transactionnelles (`CAP-12`).
- **FR32:** L'accueil `/` présente le ministère (images, citations, aperçu des conférences et retraites, accès à la boutique et à la chaîne YouTube) ; l'ancien accueil boutique devient `/boutique` (`CAP-12`, `CAP-1`).
- **FR33:** La page `/a-propos` présente la vision, la mission et le fondement biblique du ministère, et `/contact` accepte les demandes d'invitation de la servante Déborah Giroux, les questions et les sujets de prière (`CAP-12`, `CAP-8`).
- **FR34:** Les rubriques Enseignements et Devant le trône publient vidéos (YouTube sans suivi, chargement au clic), podcasts, prédications et prières audio, sans traceur tiers (`CAP-12`).
- **FR35:** La rubrique Formations présente les formations au ministère (classes nouvelle naissance et maturité), les formations et retraites des chantres et les retraites (`CAP-12`).
- **FR36:** La rubrique Actualités publie l'agenda (conférences, retraites, sorties, voyages), les galeries photos et les témoignages (`CAP-12`).
- **FR37:** La rubrique Nous soutenir présente l'espace partenaire et permet un don (lien de paiement Stripe en V1, don natif ensuite) (`CAP-12`).

### NonFunctional Requirements

- **NFR1 (Sécurité & PCI-DSS SAQ A):** Zéro collecte, transit ou stockage de numéros de carte bancaire sur le serveur applicatif ; authentification forte `3DS2` et vérification cryptographique HMAC brute de tous les webhooks Stripe.
- **NFR2 (Isolation des accès & Anti-IDOR):** Contrôle serveur strict du rôle unique `ADMIN` sur chaque page, Server Action et Route Handler `/admin/**` ; prévention stricte des élévations de privilèges lors des inscriptions clients ; protection du téléchargement PDF invité (`/api/invoices/[orderNumber]`) contre toute énumération ou IDOR via identifiants non séquentiels et cookie signé courte durée après contrôle secondaire.
- **NFR3 (Protection anti-abus & XSS):** Validation typée systématique aux frontières HTTP/Actions ; limitation de débit persistante par IP sur l'authentification, le suivi `/suivi`, le formulaire `/contact`, les codes promo, la soumission d'avis et l'initiation paiement ; interdiction des uploads SVG (`image/svg+xml`) et du HTML brut dans le Markdown éditorial et les avis clients ; en-têtes `CSP` compatibles Stripe SAQ A, `Referrer-Policy: no-referrer` et `X-Robots-Tag: noindex` sur `/suivi/[token]`.
- **NFR4 (Concurrence & Atomicité sans survente):** Garantie transactionnelle ACID empêchant toute survente et tout interblocage multi-produits/promos sous forte concurrence au lancement (~500 pièces et pics de préventes) grâce au verrouillage pessimiste ordonné et aux transactions SQL courtes isolées de tout appel réseau.
- **NFR5 (Exactitude financière & immuabilité comptable):** Calculs exclusivement en centimes entiers (`integer`), poids en grammes (`integer`) et taux en points de base (`_bps`) ; numérotation séquentielle sans rupture et archivage privé immuable 10 ans des factures PDF et avoirs sans modification rétroactive en cas d'évolution de la boutique ou du régime TVA.
- **NFR6 (Conformité micro-entreprise & RGPD):** Régime de franchise en base de TVA par défaut (`art. 293 B du CGI`) activable en admin ; minimisation des données invitées ; absence totale de traceurs publicitaires/analytiques tiers ; export RGPD complet et anonymisation complète des tables opérationnelles, favoris et avis dès clôture logistique tout en préservant l'archive comptable 10 ans ; purge sous 30 jours des sessions checkout non abouties.
- **NFR7 (Accessibilité WCAG 2.2 AA):** Conformité WCAG 2.2 AA sur toute la boutique et l'administration (contrastes >= `4,5:1` / `3:1`, cibles tactiles >= `44×44 px`, navigation complète au clavier, anneaux `focus-visible` jamais masqués sous la barre fixe mobile, `prefers-reduced-motion`, zéro CAPTCHA cognitif).
- **NFR8 (Compatibilité plateformes & mobile-first):** Web responsive sur navigateurs mobiles (iOS Safari, Android Chrome dès `320 px` de largeur) et desktop récents sans application native ni mode hors-ligne V1.
- **NFR9 (Résilience d'exploitation & souveraineté UE):** Hébergement européen (VPS Hetzner Europe + Coolify) sans logs PII en clair, environnement `staging` isolé et protégé contre l'indexation, gestion maîtrisée de la RAM (`4 Go` avec swap/CI) et sauvegardes quotidiennes chiffrées externalisées (rétention glissante 30 jours sur R2 privé) avec sonde de santé `/api/health`.
- **NFR10 (Évolutivité modulaire V2):** Isolement strict des frontières domaines et ports externes permettant d'ajouter en V2 paiements locaux africains (Mobile Money) / multi-devises, `Newsletter` et `Journal / Blog` sans refonte transactionnelle.

### Additional Requirements

- **Socle technique & démarrage greenfield (pour Épic 1, Story 1) :** Initialisation d'un projet **Next.js `16.4.6`** (`App Router`, `output: 'standalone'`, `src/proxy.ts` remplaçant `middleware.ts`), **React `19.3.1`**, **TypeScript `6.0.2`** (`"types": ["node"]`, sans `"baseUrl"`, `strict: true`), **Tailwind CSS `4.3.5`**, **shadcn/ui CLI `4.23.0`**, **lucide-react `1.81.0`**, **Zod `4.6.7`** sous **Node.js `26.13.1 LTS`** et lockfile `pnpm` (instance React unique).
- **Architecture modulaire & graphe acyclique (`AD-1`) :** Monolithe modulaire organisé sous `src/modules/` (`catalog`, `pricing-shipping`, `inventory`, `checkout-orders`, `invoicing`, `editorial`, `customers-rgpd`, `wishlist`, `reviews`, `settings`) dépendant uniquement des schémas `src/db/` et des ports `src/ports/` (`PaymentProvider`, `ObjectStorage`, `EmailSender`, `PdfRenderer`) injectés depuis `src/infra/` à la racine applicative.
- **Persistance PostgreSQL `18.7` & Drizzle (`0.45.4` / `drizzle-kit 0.31.11` / `postgres 4.1.1`) :** Utilisation native de `drizzle-orm/zod` (interdiction de `drizzle-zod`), zéro `JSON.stringify` manuel dans `sql`, montage Docker obligatoire `/var/lib/postgresql`, migrations pré-boot avant démarrage Next.js et énumérations canoniques centralisées (`src/db/schema/enums.ts` : `product_sale_mode`, `order_type`, `order_status`).
- **Modèle de données complet :** Implémentation des tables `users`/`sessions`/`accounts`/`verifications` (Better Auth), `categories`, `products` (avec `deleted_at` et index partiels uniques), `product_categories`, `product_images`, `stock_reservations` (avec `reserved_pool`), `stock_adjustments`, `promotions`, `promotion_targets`, `promotion_redemptions`, `shipping_zones` (`LOCAL_TOULOUSE`, `FR_METRO`, `DROM_971_976`, `INTL_MAURICE_MADAGASCAR`, `INTL_WORLD`), `shipping_rates`, `checkout_intents`, `orders`, `order_items`, `invoices` (avec `document_type` `'INVOICE' | 'CREDIT_NOTE'`, `pdf_status`, `invoice_snapshot_json`), `invoice_counters`, `webhook_events`, `payment_incidents`, `email_logs`, `contact_requests`, `rgpd_requests`, `editorial_banners`, `editorial_pages`, `store_settings`, `wishlist_items`, `product_reviews` et `UNLOGGED TABLE rate_limits`.
- **Intégration Paiement Stripe (`23.2.0` / `stripe-js 10.3.0` / `react-stripe-js 7.1.0`) :** Pattern **Stripe Deferred Intent** (`mode: 'payment'`, `elements.update()`) pour monter `PaymentElement` dès l'étape 3 sans appeler `createIntent` avant validation CGV ; routes dédiées `/api/checkout/initiate-payment` (libérant toute réservation préalable du même `checkoutSessionToken`) et `/api/checkout/release-draft` ; déduplication `webhook_events` et réconciliation `cron 60s` (`pg_try_advisory_lock`) vs `payment_intent.succeeded` tardif.
- **Intégration Factures PDF (`@react-pdf/renderer 4.9.0`) & Cloudflare R2 (`@aws-sdk/client-s3 3.1178.0` / `s3-request-presigner 3.1177.0`) :** Déclaration `serverExternalPackages: ['@react-pdf/renderer', '@react-pdf/pdfkit']` et `export const runtime = 'nodejs'` (smoke test build Turbopack dès le Lot 1) ; outbox `pdf_status` (`PENDING -> UPLOADED`) hors transaction SQL ; `S3Client` configuré impérativement avec `requestChecksumCalculation: 'WHEN_REQUIRED'` et `responseChecksumValidation: 'WHEN_REQUIRED'` pour R2 ; stockage base uniquement par `r2_key` et configuration `images.remotePatterns`.
- **Intégration Emails & Authentification (`Resend 6.40.0`, `react-email 6.11.16`, `Better Auth 1.7.28`, `@better-auth/drizzle-adapter 1.7.28`) :** Enregistrement de `nextCookies()` en dernier plugin Better Auth, `role` `input: false`, `trustedOrigins` Traefik, script CLI idempotent `src/db/seed-admin.ts` hors HTTP et vérification systématique `requireAdmin()`.
- **Stratégie de cache Next.js 16 & exploitation Coolify v4.7 / Hetzner CX23 :** Lectures temps réel (`disponible_vente`, fenêtres `NOW()`) en `force-dynamic`, métadonnées invalidées par `CACHE_TAGS` (`revalidateTag`/`revalidatePath`), `staging` verrouillé Basic Auth + `X-Robots-Tag: noindex`, `swap 4 Go` + build CI GHCR (ou `NODE_OPTIONS=--max-old-space-size=2048`), job quotidien `pg_dump 18.7` chiffré vers R2 privé, et suites **Vitest `5.1.2`** + **Playwright `1.65.1`**.

### UX Design Requirements

- **UX-DR1 (Design Tokens & Couche marque `shadcn/ui`) :** Implémenter la palette *Galerie Épure & Or Brossé + Rose poudré* en mode clair uniquement (`#FFFFFF` dominant >= 70 %, `#FAF9F7` albâtre, `#18181B` encre, `#52525B` secondaire, `#7E5E16` accent doré sur `#FFFFFF`, `#C5A049` filets décoratifs, `#FBF0F2` / `#6B3541` / `#EBD5DA` rose poudré, `#E4E2DD` filets, `#71717A` bordures contrôles `>= 4,5:1`, `#FAF3E1` / `#6E4F0E` précommande, `#F1F0EE` / `#52525B` indisponible, `#B91C1C` destructif) et son mappage exact vers les variables Tailwind v4 `@theme` / `shadcn/ui`.
- **UX-DR2 (Typographie & Règle `tabular-nums`) :** Apparier `Cormorant Garamond` (graisse `600`, repli Georgia) pour titres et noms produits avec `DM Sans` (graisses `400/600/700`) pour navigation, libellés majuscules et formulaires en `rem` (`base 16px`), plancher `12px` sur badges et barre basse mobile, et appliquer `font-variant-numeric: tabular-nums` sur tous prix, stocks, remises, totaux et horaires TTL (`[HH:MM]`).
- **UX-DR3 (Grille responsive & Dégagement mobile) :** Appliquer les 3 paliers (`< 640 px`, `640–1023 px`, `>= 1024 px`, max `1200 px` vitrine / `960 px` checkout), les marges/gouttières dédiées, l'en-tête collant (`scroll-padding-top: 104px` vitrine / `64px` checkout) et le dégagement mobile bas (`padding-bottom` et `scroll-padding-bottom` `72 px + env(safe-area-inset-bottom)` sur vitrine `< 640 px`).
- **UX-DR4 (Élévation, Rayons & Mouvement réduit) :** Construire la hiérarchie par étagement tonal + filets `1 px`, voiles sombres dégradés (`0.72` / `0.65`) sur Hero/Collections, graduation des arrondis (`0 px`, `4 px`, `6 px`, `8 px`, `12 px`, `14 px`, `9999 px`), transitions `180–220 ms ease-out` et règle complète `@media (prefers-reduced-motion: reduce)` coupant transitions/animations, `scale-105`, fondu survol carte, auto-avance Hero et remplaçant `animate-spin` PSP par texte statique.
- **UX-DR5 (Socle d'accessibilité WCAG 2.2 AA) :** Garantir >= `44×44 px` sur chaque cible tactile, anneaux `focus-visible` contrastés (`ring-offset-white` ou `#FFFFFF` sur fond sombre), `underline underline-offset-4` sur tout lien en ligne, neutralisation de `disabled:opacity-50` sur boutons indisponibles, `autocomplete` normalisés, zéro CAPTCHA et autorisation du copier-coller / gestionnaires de mots de passe.
- **UX-DR6 (Ton éditorial, Modales & Anti-patterns) :** Appliquer un vouvoiement chaleureux artisanal sans fausse urgence marketing ni comptes à rebours seconde par seconde ; limiter les modales à `1` niveau (`Sheet` ou `Dialog` jamais empilés), interdire le défilement infini (pagination explicite) et garantir des réponses neutres anti-énumération.
- **UX-DR7 (États transverses & Parcours `Flow 1`–`Flow 5`) :** Implémenter des `Skeleton` proportionnés sans saut de mise en page, la conservation systématique des saisies sur erreur, le sondage post-3DS2 borné à `25 s` avec écran d'actualisation/support, et l'ensemble des états vides/erreurs des `Flow 1` à `Flow 5`.
- **UX-DR8 (Composant `bandeau-annonce`) :** Bandeau pleine largeur rose poudré actif uniquement dans `starts_at`–`ends_at` (omis sans espace vide sinon), `min-height: 44px` si cliquable avec retour à la ligne souple et lien souligné.
- **UX-DR9 (Composant `barre-navigation-vitrine`) :** En-tête collant `56 px` avec logo `imports/logo.jpeg` + `PARFUM DU CIEL`, liens horizontaux (`Collections`, `À propos`, `FAQ`, `Suivi commande`, `Contact`), recherche dépliable accessible (`aria-expanded`, `Esc`, pleine largeur mobile `320 px`), icône Favoris `/favoris` avec pastille compteur optionnelle, Compte et Panier (`aria-label` dynamique), plus tiroir burger `Sheet` mobile exposant favoris, suivi, compte, collections et les 5 pages légales.
- **UX-DR10 (Composant `barre-navigation-mobile-basse`) :** Barre fixe `< 640 px` (`56 px` de haut, `sm:hidden`, absente sur `/commande` et `/admin/*`) à 5 cibles `grid-cols-5` >= `44×44 px` (`Accueil`, `Boutique`, `Suivi`, `Panier` avec compteur, `Menu`) avec `12px` minimum et `aria-current="page"`.
- **UX-DR11 (Composant `pied-de-page`) :** Pied de page sombre `#18181B` sur `sm+` à 3 colonnes (`Boutique` incluant `/favoris`, `Informations` incluant les 5 pages fixes + `/suivi` + cookies/médiateur, `Livraison`) + bloc marque/Instagram, avec miroir intégral de ses liens sur mobile dans le tiroir `Menu` `Sheet`.
- **UX-DR12 (Composant `barre-categories-pilules`) :** Rangée de pilules (`flex-wrap` `md+`, boutons Précédent/Suivant >= `44×44 px` en mobile si débordement) utilisant `<a aria-current="page">` pour les collections ou `<button aria-pressed>` + `aria-live="polite"` pour filtrage sur place.
- **UX-DR13 (Composant `banniere-hero`) :** Carrousel plein écran (`70vh` mobile, `80–90vh` desktop) de `1–3` slides planifiables, voile `0.72`, `display-hero`, CTA unique `rounded.full`, contrôles `>= 44×44 px` au clavier, sans auto-avance agressive (suspendue au survol/focus/`prefers-reduced-motion`) et repli éditorial texte sur `#FAF9F7` si aucun visuel actif.
- **UX-DR14 (Composant `encarts-promotionnels`) :** Grille *Collections* `grid-cols-2 md:grid-cols-3` de `2–4` cartes `3:4` plein visuel avec voile `0.65`, libellé majuscule suivi blanc et pastille offre optionnelle, chaque carte formant un lien `<a>` unique sans double arrêt `Tab`.
- **UX-DR15 (Composant `carte-produit`) :** Grille `grid-cols-2 md:grid-cols-4` `aspect-[3/4]` avec lien principal unique sur le titre, photo alternative `aria-hidden="true"` au survol desktop, `badge-etat-produit`, `bouton-favori-wishlist` autonome en frère hors `<a>`, prix `tabular-nums` (préfixes `sr-only` sur prix barré) et bouton CTA permanent en bas de carte (`aria-disabled="true"` + `aria-describedby` si indisponible/épuisé).
- **UX-DR16 (Composant `bandeau-suivi-reassurance`) :** Encart sobre « Suivre ma commande » vers `/suivi` suivi d'un bandeau `#FAF9F7` à 3 piliers non interactifs en `<ul>` (`Créations 2027 Illustrées à la Main`, `France & Retrait Atelier Toulouse`, `La Réunion & International`).
- **UX-DR17 (Composant `galerie-fiche-produit`) :** Mise en page `2` colonnes `lg+` (galerie `3:4` navigable clavier/tactile >= `44×44 px`, `<h1>` Serif + `bouton-favori-wishlist`, `badge-etat-produit`, résumé note vers `#avis`, prix + `art. 293 B`, poids/format, sélecteur `− / Qté / +`, CTA pleine largeur, et 2 encarts récapitulatifs livraison côte à côte).
- **UX-DR18 (Composant `bouton-favori-wishlist`) :** Bouton `<button aria-pressed>` `>= 44×44 px` indépendant (jamais imbriqué dans `<a>`), états `#FFFFFF` / `#71717A` -> `#FBF0F2` / `#6B3541` (`8,53:1`), annonce `aria-live="polite"`, persistance `localStorage` invité synchronisée à la connexion.
- **UX-DR19 (Composant `section-avis-clients`) :** Section sous la fiche produit affichant note moyenne (`tabular-nums` + texte `sr-only`), étoiles `#7E5E16` (`6,00:1`), cartes d'avis `APPROVED` paginées avec badge *Achat vérifié*, et formulaire accessible (`RadioGroup` `1–5` étoiles + `Textarea` texte brut) pour clientes authentifiées ou acheteurs finalisés.
- **UX-DR20 (Composant `badge-etat-produit`) :** Pastille multi-lignes sans ellipse sur les fenêtres de précommande distinguant visuellement et textuellement les 4 états exclusifs (`En stock`, `Précommande`, `Temporairement indisponible`, `Épuisé`).
- **UX-DR21 (Composant `tiroir-panier`) :** Panneau `Sheet` affichant notice non-réservation, lignes `+/-`/`Supprimer` >= `44×44 px` (avec gestion focus après suppression), champ code promo vérifié serveur, mention `art. 293 B du CGI` / TVA, note précommande consolidée et état vide chaleureux.
- **UX-DR22 (Composant `tunnel-checkout`) :** Conteneur `960 px` à `3` étapes (`aria-current="step"`, focus déplacé vers `<h2>` cible à chaque transition), facturation séparée captée une seule fois et récapitulatif sticky recalculé serveur jusqu'à l'étape 3.
- **UX-DR23 (Composant `selecteur-livraison`) :** Cartes `RadioGroup` >= `44×44 px` présentant uniquement les zones actives éligibles, bascule `Retrait Toulouse (0,00 €)` masquant l'adresse transporteur (quartier pré-paiement, adresse exacte post-confirmation), détection `971`–`976`, Point Relais / franco de port et notice douane/octroi de mer persistante.
- **UX-DR24 (Composant `module-paiement-cb`) :** Montage Stripe `PaymentElement` Deferred Intent à l'étape 3 (`title` sur chaque `<iframe>` + Apple/Google Pay), verrouillé tant que la case CGV (>= `44×44 px`, `/cgv` isolé) n'est pas cochée, encart débit immédiat précommande, bandeau TTL calme (`jusqu'à [HH:MM]`, `aria-live` uniquement à l'init et 2 min restantes), CTA `Payer [XX,XX €] (commande avec obligation de paiement)` et restitution focus `3DS2`.
- **UX-DR25 (Composant `suivi-commande-facture`) :** Double vue `/suivi` (formulaire `n° commande` + `email/code postal` anti-énumération) et `/suivi/[token]` (vérification secondaire avant exposition PII/consignes Toulouse/facture PDF), frise d'état, lien rapide d'avis vérifié sur commande finalisée, espace `/compte` + export/anonymisation RGPD (`Dialog` focus `Annuler`, report si précommande active).
- **UX-DR26 (Composant `formulaire-contact`) :** Formulaire `/contact` (objet pré-sélectionnable dont *« Demande RGPD (export / effacement) »*, nom, email, commande optionnelle, message), verrouillage anti double-envoi, confirmation durable ou conservation saisie en erreur.
- **UX-DR27 (Composant `barre-laterale-admin`) :** Barre latérale admin `240 px` `lg+` / `Sheet` `< lg` à items >= `44 px` couvrant Tableau de bord, Produits & Stocks, Promotions, Commandes & Précommandes, Avis clients (badge en attente), Clients & RGPD, Bannières & Pages et Livraison & Paramètres.
- **UX-DR28 (Composant `carte-kpi-admin`) :** Cartes KPI tableau de bord en `tabular-nums` mettant en évidence les alertes seuil bas et avis/précommandes en attente, avec navigation filtrée directe vers la vue cible.
- **UX-DR29 (Composant `tableau-gestion-admin`) :** Tableaux back-office à pagination serveur (zéro scroll infini), onglets rapides, tri `aria-sort`, actions `>= 44×44 px` et adaptation `< 640 px` en cartes empilées ou conteneur `tabindex="0"`.
- **UX-DR30 (Composant `editeur-contenu-admin`) :** Formulaires back-office conservant les saisies sur erreur, imposant `Texte alternatif (alt)` (ou `alt=""` décoratif) sur médias R2, prévisualisation encadrée or + bandeau contraste `#FAF3E1` sur bannières/pages, et assistant de bascule `PREORDER -> CLASSIC` sans perte des précommandes.
- **UX-DR31 (Composant `modale-admin`) :** `Dialog` à 1 niveau plaçant le focus initial sur `Annuler` pour toute action irréversible (suppression/soft-delete produit, stock à `0`, bascule TVA, remboursement, rejet/suppression avis, anonymisation RGPD 10 ans).
- **UX-DR32 (Composant `notification-toast`) :** Toasts bas-droite desktop et bas-centre mobile (`bottom-20` au-dessus de la barre basse en vitrine, `bottom-4` sur `/commande` et `/admin/*`), durée `>= 6 s` (`role="status"`), fermeture manuelle >= `44×44 px` persistante (`duration: Infinity`) dès erreur ou action.

### FR Coverage Map

- **FR1:** Épic 1 - Catalogue simple, collections (`/collections/toutes`, `/collections/[slug]`) et navigation mobile/desktop
- **FR2:** Épic 1 - Recherche instantanée (`?q=`) par titre ou catégorie
- **FR3:** Épic 1 - Fiche produit `3:4` (`/produits/[slug]`), badges d'état, prix TTC/barré, `art. 293 B du CGI` et 2 encarts livraison
- **FR4:** Épic 1 - Tiroir panier dynamique borné à `disponible_vente`, sans réservation avant paiement
- **FR5:** Épic 1 - Promotions (`%`, `€` fixe, prix barré) et codes promo validés côté serveur (non-cumul par défaut, plancher `0,00 €`)
- **FR6:** Épic 2 - Tunnel checkout 3 étapes invité/compte, facturation distincte de la livraison sans ressaisie
- **FR7:** Épic 2 - Détection automatique DROM (`971`–`976`, `RE`, `GP`, `MQ`, `GF`, `YT`)
- **FR8:** Épic 2 - Sélecteur de livraison (`Retrait Toulouse 0 €`, `France`, `La Réunion / DROM`, `International`)
- **FR9:** Épic 2 - Calcul serveur `destination × poids × format × mode (+ douane)` et persistance notice douane
- **FR10:** Épic 2 - Case CGV explicite non pré-cochée horodatée avant verrouillage TTL et initiation CB
- **FR11:** Épic 2 - Paiement CB `EUR` Stripe Deferred `PaymentElement` SAQ A / `3DS2`, `409 PRICE_CHANGED`, webhook signé idempotent
- **FR12:** Épic 2 - Reprise après échec ou expiration CB sur `/commande/reprise/[token]`
- **FR13:** Épic 2 - Mode `PREORDER` (quota `preorder_quota - preorder_sold_count`, fenêtre estimée, débit immédiat, `PREORDER_PAID`)
- **FR14:** Épic 2 - Paniers mixtes `MIXED` (commande/paiement unique, expédition consolidée à la date précommande la plus tardive)
- **FR15:** Épic 2 - Verrouillage atomique `SELECT ... FOR UPDATE`, TTL configurable (`10 min`), états `Temporairement indisponible` et `Épuisé`
- **FR16:** Épic 2 - Cron `60 s` d'expiration/annulation `PaymentIntent` et tie-breaker déterministe sur webhook `3DS2` tardif
- **FR17:** Épic 4 - Ajustements manuels stock/quota (vagues avion/bateau tracées) et bascule `PREORDER -> CLASSIC` sur surplus libre net
- **FR18:** Épic 3 - Factures séquentielles `PDC-AAAA-NNNNNN`, outbox PDF R2 privé 10 ans (`art. 293 B du CGI` configurable) et avoirs `AV-AAAA-NNNNNN`
- **FR19:** Épic 3 - 7 emails transactionnels Resend/`react-email` et alerte seuil bas sur franchissement descendant
- **FR20:** Épic 3 - Suivi invité `/suivi` et `/suivi/[token]` anti-énumération avec cookie HMAC pour facture PDF
- **FR21:** Épic 3 - Compte client facultatif `/connexion`, `/compte`, export RGPD JSON et anonymisation différée si commande ouverte
- **FR22:** Épic 5 - Liste d'envies `Favoris` (`/favoris`, cœur sur cartes/fiches, `localStorage` invité synchronisé à la connexion, ajout panier)
- **FR23:** Épic 5 - Affichage note moyenne et avis `APPROVED` sur fiches produits + dépôt noté `1–5` modéré (*Achat vérifié*)
- **FR24:** Épic 4 - Authentification stricte `/admin/connexion` (`seed-admin.ts`, `requireAdmin()`) et Dashboard KPI `/admin`
- **FR25:** Épic 4 - CRUD catalogue simple `/admin/produits`, soft-delete et upload direct R2 présigné + `alt`
- **FR26:** Épic 4 - Configuration autonome promos/codes (`/admin/promotions`), zones/grilles/Toulouse, TTL et TVA (`/admin/parametres`)
- **FR27:** Épic 4 - Gestion commandes & précommandes (`/admin/commandes`, `READY_FOR_PICKUP`, `SHIPPED`, remboursements Stripe + avoirs)
- **FR28:** Épic 4 - Annuaire clients unifié (comptes + invités + `/contact` RGPD) et anonymisation back-office sous rétention 10 ans (`/admin/clients`)
- **FR29:** Épic 4 - Éditeur/planification bannières (`ANNOUNCEMENT`, `HERO 1–3`, `COLLECTION_CARD 2–4`) et 5 pages fixes avec prévisualisation (`/admin/contenu`, affichage public socle en Épic 1)
- **FR30:** Épic 5 - File de modération avis clients (`/admin/avis` : `Approuver` / `Rejeter`) et invalidation cache produit
- **FR31:** Épic 6 - Navigation 9 rubriques à visibilité configurable et `/boutique`
- **FR32:** Épic 6 - Accueil du ministère
- **FR33:** Épic 6 - À propos du ministère et contact d'invitation
- **FR34:** Épic 7 - Enseignements et Devant le trône (médias sans traceur)
- **FR35:** Épic 7 - Formations
- **FR36:** Épic 7 - Actualités (agenda, galeries, témoignages)
- **FR37:** Épic 8 - Nous soutenir (partenaires et dons)

## Epic List

### Épic 1 : Vitrine PARFUM DU CIEL, Catalogue 2027, Promotions & Pages Éditoriales
Les visiteurs découvrent la boutique **PARFUM DU CIEL** (*Galerie Épure & Or Brossé + Rose poudré*) sur mobile et desktop, consultent les bannières et les 5 pages informatives publiques (y compris `/contact`, `/cgv`, `/mentions-legales`), parcourent et recherchent les agendas/calendriers 2027 et accessoires, construisent leur panier temps réel et appliquent promotions et codes promo valides. *(Inclut le socle applicatif greenfield Next.js 16 / PostgreSQL 18 / Drizzle / Coolify & Design System en Story 1.1.)*
**FRs couverts :** FR1, FR2, FR3, FR4, FR5 (+ exposition publique vitrine des bannières/pages fixes de FR29 et formulaire `/contact`)

### Épic 2 : Tunnel Checkout Multi-Zones, Paiement CB SAQ A & Moteur Précommandes / Stocks
Les acheteurs en mode invité ou connecté finalisent leurs achats classiques, précommandes ou paniers mixtes avec calcul exact de livraison (Retrait Toulouse `0 €`, France métropolitaine dont Point Relais/franco, La Réunion / DROM `971–976`, International + douane), réservation atomique de stock/quota pendant le paiement (`TTL` configurable `10 min`), paiement CB `EUR` via Stripe Deferred `PaymentElement` / `3DS2`, expiration automatisée `60 s` et reprise sécurisée après échec CB.
**FRs couverts :** FR6, FR7, FR8, FR9, FR10, FR11, FR12, FR13, FR14, FR15, FR16

### Épic 3 : Facturation PDF, Emails Transactionnels, Suivi Invité & Espace Client RGPD
Chaque commande confirmée produit automatiquement une facture PDF numérotée sans rupture archivée 10 ans en stockage privé (et un avoir en cas de remboursement), déclenche les 7 emails transactionnels requis, offre un suivi public sécurisé (`/suivi` et `/suivi/[token]`) aux invités, et permet la gestion facultative du compte client (`/connexion`, `/compte`) incluant export et anonymisation RGPD.
**FRs couverts :** FR18, FR19, FR20, FR21

### Épic 4 : Back-Office Administrateur Sans Développeur (Boutique, Commandes, RGPD & Vitrine)
La créatrice authentifiée dans son espace privé `/admin` pilote de bout en bout son activité sans développeur : gestion produits/photos R2, réception des arrivages avion/bateau et bascule précommande → vente classique, promotions, grilles de livraison/TTL/TVA, suivi/expédition/remboursement des commandes, annuaire clients et demandes RGPD (`/contact`), et mise à jour avec prévisualisation des bannières et 5 pages fixes.
**FRs couverts :** FR17, FR24, FR25, FR26, FR27, FR28, FR29

### Épic 5 : Engagement Acheteuses — Wishlist / Favoris & Avis Clients Modérés
Les visiteurs et clients conservent et retrouvent leurs créations préférées sur `/favoris` (persistance navigateur fusionnée à la connexion et nettoyée au titre du RGPD) et consultent ou déposent des avis notés `1–5` étoiles (*Achat vérifié* lorsque rattaché à une commande livrée/retirée), validés en amont depuis `/admin/avis` avant affichage public.
**FRs couverts :** FR22, FR23, FR30

### Épic 6 : Socle du site du ministère (V1, avant mise en production)
Le site devient celui du ministère PARFUM DU CIEL : navigation à 9 rubriques à visibilité configurable, accueil du ministère, boutique sous `/boutique`, À propos et contact d'invitation, domaine `ministèreparfumduciel.com`, sans changer les adresses transactionnelles (collections, produits, commande, suivi, compte).
**FRs couverts :** FR31, FR32, FR33

### Épic 7 : Rubriques éditoriales du ministère (après la V1)
Enseignements, Devant le trône, Formations et Actualités publient vidéos (YouTube sans suivi, chargement au clic), audios, agenda, galeries et témoignages, gérés par la créatrice depuis `/admin` sans développeur. Prérequis : téléversement présigné R2 (reporté de la Story 4.1).
**FRs couverts :** FR34, FR35, FR36

### Épic 8 : Nous soutenir — Partenaires et dons (plus tard)
Page partenaires et don par lien de paiement Stripe en V1, puis don natif (reçu fiscal si applicable) et espace partenaire.
**FRs couverts :** FR37

---

## Epic 1: Vitrine PARFUM DU CIEL, Catalogue 2027, Promotions & Pages Éditoriales

Permettre aux visiteurs de découvrir la boutique **PARFUM DU CIEL** sur mobile et desktop, consulter les bannières et les 5 pages informatives publiques (y compris `/contact`, `/cgv` et `/mentions-legales`), parcourir/rechercher le catalogue 2027 par catégories, gérer leur panier temps réel et appliquer promotions et codes promo valides.

### Story 1.1: Initialisation de la boutique PARFUM DU CIEL, design system et enveloppe d'accueil

As a visiteuse,
I want accéder à l'enveloppe applicative **PARFUM DU CIEL** sur mobile ou desktop dans son identité blanc, doré et rose poudré avec sa navigation complète,
So that je puisse explorer la boutique de manière fluide, accessible et fiable sur tout écran.

**Acceptance Criteria:**

**Given** le dépôt greenfield initialisé avec `pnpm`, Node.js `26.13.1 LTS`, Next.js `16.4.6` (`output: 'standalone'`), React `19.3.1`, TypeScript `6.0.2` (`"types": ["node"]`, sans `"baseUrl"`, `strict: true`), Tailwind CSS `4.3.5`, `shadcn/ui 4.23.0`, Zod `4.6.7`, Drizzle `0.45.4` + `postgres 4.1.1`
**When** la créatrice ou un développeur démarre l'application connectée à PostgreSQL `18.7` (table initiale `store_settings` migrée par `drizzle-kit`) et visite `/` puis `/api/health`
**Then** `/api/health` vérifie PostgreSQL et retourne HTTP `200` `{ status: 'ok' }` (ou `503` `{ status: 'degraded' }` sans fuite SQL ni version), et la boutique affiche la charte *Galerie Épure & Or Brossé + Rose poudré* (`#FFFFFF`, `#FAF9F7`, `#7E5E16`, `#C5A049`, `#FBF0F2`, `#6B3541`, `Cormorant Garamond` + `DM Sans` en `rem`, `tabular-nums`, `WCAG 2.2 AA`)
**And** `next.config.ts` active `serverExternalPackages` (`@react-pdf/renderer`, `@react-pdf/pdfkit`), `images.remotePatterns` (`R2_PUBLIC_BASE_URL`), la `Content-Security-Policy` Stripe/R2 et `X-Content-Type-Options: nosniff`, `src/proxy.ts` remplace `middleware.ts`, la structure modulaire `src/modules/` + `src/ports/` + `src/infra/` est câblée (`AD-1`), le `Dockerfile` standalone + étape pré-boot `drizzle-kit migrate` + scripts d'exploitation Coolify v4.7 (`staging` Basic Auth + `noindex`, `swap 4 Go`, CI GHCR, `pg_dump 18.7` chiffré R2, `NFR9`, `AD-10`) sont préparés, `barre-navigation-vitrine` (avec médaillon `logo.jpeg`, recherche `Esc`, Favoris, Compte, Panier, burger mobile `Sheet`), `barre-navigation-mobile-basse` (`< 640 px`, `56 px`, `5` onglets, `padding-bottom: 72 px`), `pied-de-page` (`sm+`) et `notification-toast` respectent `>= 44×44 px`, `prefers-reduced-motion` et le ton éditorial sobre sans fausse urgence (`UX-DR1`, `UX-DR2`, `UX-DR3`, `UX-DR4`, `UX-DR5`, `UX-DR6`, `UX-DR9`, `UX-DR10`, `UX-DR11`, `UX-DR32`), et le smoke test `next build` + suite `Vitest` / `Playwright` démarrent sans erreur (`NFR8`, `NFR10`).

### Story 1.2: Vitrine éditoriale d'accueil, bannières planifiées et pages informatives fixes

As a visiteuse,
I want visualiser sur l'accueil les bandeaux d'annonce, le carrousel Hero, les cartes Collections et la réassurance, puis consulter les pages informatives et le formulaire de contact,
So that je découvre l'histoire de **PARFUM DU CIEL**, ses conditions de vente/livraison et puisse écrire à la créatrice.

**Acceptance Criteria:**

**Given** les tables `editorial_banners`, `editorial_pages`, `contact_requests` et `rate_limits` (`UNLOGGED TABLE`) créées par migration Drizzle avec le jeu initial des 5 pages fixes (`a-propos`, `faq`, `contact`, `cgv`, `mentions-legales`) et le module `src/modules/editorial/`
**When** une visiteuse charge `/` ou l'une des 5 routes informatives publiques en dynamique serveur (`NOW()` non mis en cache statiquement)
**Then** `bandeau-annonce` ne s'affiche que si `is_active = true` dans sa fenêtre `starts_at`–`ends_at` (omis sans espace vide sinon), `banniere-hero` présente `1–3` slides avec contrôle clavier `>= 44×44 px` sans défilement automatique agressif (ou repli éditorial `#FAF9F7`), `encarts-promotionnels` affiche `2–4` cartes `3:4` liens uniques, `bandeau-suivi-reassurance` expose l'accès `/suivi` et les 3 piliers, et `/a-propos` affiche le médaillon officiel `logo.jpeg`
**And** les pages `/cgv`, `/faq`, `/mentions-legales` (incluant confidentialité, traceurs techniques stricts sans cookies publicitaires et médiateur de la consommation) rendent `body_markdown` via un parseur strict bloquant tout HTML brut (`AD-8`, `NFR3`)
**And** sur `/contact` (`formulaire-contact`), le champ `objet` supporte la pré-sélection `?objet=rgpd` (*« Demande RGPD (export / effacement) »*), la soumission est validée par Zod, protégée par `rate_limits` (`x-real-ip` Traefik), empêche le double envoi, enregistre la demande en base, déclenche l'email via le port `EmailSender` hors erreur bloquante et conserve les saisies locales si une erreur survient (`FR29` public, `UX-DR8`, `UX-DR13`, `UX-DR14`, `UX-DR16`, `UX-DR26`).

### Story 1.3: Catalogue collections, recherche instantanée et fiche produit détaillée

As a visiteuse,
I want parcourir les agendas 2027, calendriers 2027 et accessoires par catégories ou recherche, et consulter chaque fiche produit complète,
So that je vérifie les visuels, le prix TTC, la disponibilité réelle ou précommande et les délais de livraison avant d'acheter.

**Acceptance Criteria:**

**Given** le schéma `enums.ts` (`product_sale_mode`), `categories`, `products` (prix TTC `_cents`, `compare_at_price_cents`, `weight_grams`, `shipping_format`, `preorder_quota`, `preorder_sold_count`, `preorder_ship_window`, `deleted_at` + index partiels uniques `WHERE deleted_at IS NULL`), `product_categories`, `product_images` (`r2_key` unique, `alt_text`, `is_decorative`, `is_primary`, `is_hover_alt`, `sort_order`) et les modules `catalog` & `inventory` (lecture `disponible_vente` en `force-dynamic`, incluant un jeu initial de démonstration 2027)
**When** une visiteuse navigue sur `/`, `/collections/toutes`, `/collections/[slug]`, filtre via `barre-categories-pilules`, recherche via la loupe (`?q=`) ou ouvre `/produits/[slug]`
**Then** les grilles `carte-produit` (`2` col mobile / `4` col desktop `3:4`) affichent un lien principal unique sur le titre, une image alternative `aria-hidden="true"` au survol desktop, le `badge-etat-produit` (`En stock`, `Précommande` + fenêtre complète sans troncature, ou `Épuisé` à capacité `0`), le prix en `tabular-nums` (préfixes `sr-only` sur prix barré) et un bouton CTA toujours visible sans survol
**And** sur `/produits/[slug]`, `galerie-fiche-produit` expose les photos `3:4` navigables au clavier/tactile (`>= 44×44 px`), la description, le poids/format indicatif, la mention `art. 293 B du CGI` (ou TVA active), le sélecteur `− / Qté / +` borné par `disponible_vente`, un CTA pleine largeur et les **2 encarts récapitulatifs de livraison** (*France & Retrait Toulouse* \| *La Réunion & International*)
**And** toute recherche sans résultat affiche un message sobre avec CTA vers toute la collection sans défilement infini (pagination serveur explicite), et toute fiche ou collection inexistante/supprimée (`deleted_at IS NOT NULL`) retourne une page 404 éditoriale propre (`FR1`, `FR2`, `FR3`, `UX-DR6`, `UX-DR12`, `UX-DR15`, `UX-DR17`, `UX-DR20`).

### Story 1.4: Panier temps réel, promotions et validation serveur des codes promo

As a visiteuse,
I want ajouter ou ajuster des créations dans mon panier et saisir un code promo avec calcul serveur immédiat,
So that je maîtrise le sous-total net de ma commande avant d'entrer en paiement sans bloquer prématurément les stocks.

**Acceptance Criteria:**

**Given** les tables `promotions` (`scope`, `discount_type`, `discount_bps`, `discount_cents`, `code`, `is_stackable`, `min_subtotal_cents`, `max_uses`, `used_count`, `max_uses_per_customer`, `starts_at`, `ends_at`, `is_active`) et `promotion_targets`, le module `pricing-shipping`, et un stockage panier invité minimal (`[{ productId, quantity }, promoCode?]` sans cache de prix)
**When** une visiteuse clique sur « Ajouter au panier » / « Précommander » sur une fiche ou `carte-produit`, modifie des quantités (`+/-` ou `Supprimer`) dans `tiroir-panier` ou applique un code promo
**Then** l'ajout ouvre `tiroir-panier` avec la notice explicite *« L'ajout au panier ne réserve pas le stock ; vos articles seront réservés au moment du paiement »*, borne les quantités à `disponible_vente` avec annonce `aria-live="polite"`, et transfère proprement le focus lors d'une suppression ou passage à `0`
**And** `pricing-shipping` recalcule côté serveur les remises campagnes puis au maximum `1` code promo (vérifiant `is_active`, fenêtre `starts_at`–`ends_at`, `min_subtotal_cents`, `max_uses`, règle `is_stackable = false` par défaut, plancher à `0,00 €`, arrondis `Math.round` réconciliés) sans jamais utiliser de calcul flottant, protégé par `rate_limits` sur `applyPromoCode`
**And** le tiroir affiche la ligne `Total net à payer (TVA non applicable, art. 293 B du CGI)` (ou TVA active), l'avertissement précommande si `>= 1` article est `PREORDER`, un message inline `{colors.destructive}` conservant la saisie si le code est invalide/expiré, l'état vide chaleureux lorsque le panier est vidé, et des tests unitaires Vitest valident l'ensemble des règles de remise et d'arrondis (`FR4`, `FR5`, `NFR3`–`NFR5`, `AD-2`, `UX-DR21`).

---

## Epic 2: Tunnel Checkout Multi-Zones, Paiement CB SAQ A & Moteur Précommandes / Stocks

Permettre aux acheteurs en mode invité ou connecté de finaliser leurs achats classiques, précommandes ou paniers mixtes avec calcul exact de livraison multi-zones ou retrait Toulouse `0 €`, verrouillage atomique des stocks/quotas, paiement CB `EUR` via Stripe Deferred SAQ A / `3DS2`, expiration automatisée `60 s` et reprise sécurisée après échec CB.

### Story 2.1: Calcul multi-zones de livraison et tunnel checkout (Étapes 1 & 2)

As a acheteuse (invitée ou connectée),
I want saisir une seule fois mon adresse de facturation, puis choisir mon retrait Toulouse ou mon mode de livraison avec calcul serveur exact selon poids, format et destination,
So that je connaisse le montant total net à payer et les éventuelles conditions douanières avant d'entrer ma carte bancaire.

**Acceptance Criteria:**

**Given** les tables `shipping_zones` (`LOCAL_TOULOUSE`, `FR_METRO`, `DROM_971_976` avec `country_codes` & `postal_prefixes`, `INTL_MAURICE_MADAGASCAR`, `INTL_WORLD`, `free_shipping_threshold_cents`, `customs_mode`, `customs_surcharge_cents`, `customs_notice`, `pickup_instructions`, `is_active`) et `shipping_rates` (`carrier_method`, `format_filter`, `min_weight_grams`, `max_weight_grams`, `price_cents`, `estimated_days_label`) créées et peuplées d'un jeu initial
**When** une acheteuse accède à `/commande` (`tunnel-checkout` `960 px` sans `barre-navigation-mobile-basse`, redirigée proprement si panier vide) et complète l'étape 1 (Coordonnées & facturation avec `autocomplete` normalisé) puis l'étape 2 (`selecteur-livraison`)
**Then** les codes postaux `971`–`976` et pays `RE`, `GP`, `MQ`, `GF`, `YT` routent automatiquement vers `DROM_971_976`, `LOCAL_TOULOUSE` passe le port à `0,00 €` tout en masquant l'adresse transporteur (quartier toulousain affiché pré-paiement), et `France métropolitaine` / `La Réunion` / `International` calculent côté serveur le palier correspondant à `total_weight_grams = SUM(weight_grams * quantity)` et `max_format = MAX(shipping_format)` (`STANDARD < GRAND_FORMAT`), appliquant `franco de port` sur le sous-total remisé hors `customs_surcharge_cents`
**And** les destinations inactives sont masquées avec message `aria-live="polite"`, la notice douane/octroi de mer reste visible jusqu'à l'étape 3, chaque transition déplace le focus sur le titre `<h2>` cible (`aria-current="step"`), l'éventuelle bascule TVA extrait inversement `HT + TVA` sans modifier le TTC (`AD-2`), et Vitest vérifie toutes les combinaisons de zones/poids/formats/franco (`FR6`, `FR7`, `FR8`, `FR9`, `UX-DR22`, `UX-DR23`).

### Story 2.2: Verrouillage atomique de stock, quotas précommande et paniers mixtes

As a acheteuse sur une fin de stock ou prévente,
I want que mes articles classiques, précommandes ou mixtes soient réservés atomiquement lors du clic de paiement pendant un délai borné,
So that aucune autre commande ne prenne mon article pendant mon authentification bancaire et qu'aucune survente n'ait lieu.

**Acceptance Criteria:**

**Given** les tables `checkout_intents` (`checkout_session_token_hash`, `recovery_token_hash` 256 bits, `user_id` nullable dont la contrainte FK sera attachée lors de la création de `users` en Story 3.4, `buyer_snapshot_json`, `pricing_snapshot_json`, `cgv_accepted_at`, `payment_provider`, `payment_intent_id`, `status`, `expires_at`), `stock_reservations` (`checkout_intent_id FK`, `product_id FK`, `reserved_pool` `'CLASSIC' | 'PREORDER'`, `quantity`, `status`, `expires_at`), `promotion_redemptions` (`promotion_id FK`, `checkout_intent_id FK`, `customer_key_hash`, `status`, `expires_at`) et le module `inventory` mis à jour
**When** deux acheteuses initient simultanément un paiement sur les dernières unités physiques (`CLASSIC`) ou de quota (`PREORDER` = `GREATEST(0, preorder_quota - preorder_sold_count)`) ou sur un panier mixte (`CLASSIC` + `PREORDER`)
**Then** une transaction SQL courte verrouille d'abord `products WHERE id = ANY(...) ORDER BY id ASC FOR UPDATE` puis `promotions` (`ORDER BY id ASC FOR UPDATE`), libère toute réservation `'RESERVED'` antérieure appartenant au même `checkoutSessionToken` (zéro auto-blocage client en ré-essai), réserve atomiquement `promotion_redemptions` (`max_uses_per_customer` via `user_id` ou `HMAC-SHA256(email)`) et insère `checkout_intents` + `stock_reservations` avec `expires_at = NOW() + reservation_ttl_minutes` (`10 min` défaut) avant tout appel PSP
**And** un panier mixte est consolidé en `order_type = 'MIXED'` avec expédition à la date de précommande la plus tardive affichée clairement, tandis qu'en vitrine toute autre visiteuse voit exclusivement `Temporairement indisponible` (bouton `aria-disabled="true"` sans `opacity-50`) si `disponible_vente == 0` et `reservations_actives > 0`, ou `Épuisé` si la capacité active tombe à `0`
**And** des tests d'intégration Vitest prouvent l'absence de deadlock multi-articles et l'absence de survente sous requêtes concurrentes (`FR13`–`FR15`, `NFR4`, `AD-3`, `UX-DR20`).

### Story 2.3: Paiement CB `EUR` via Stripe Deferred PaymentElement (SAQ A / 3DS2) et garde CGV

As a acheteuse à l'étape 3 du checkout,
I want régler ma commande ou précommande par carte bancaire (ou Apple Pay / Google Pay) en toute sécurité après avoir accepté les CGV,
So that mon paiement soit authentifié (`3DS2`) sans exposer mes coordonnées bancaires et au montant exact vérifié par le serveur.

**Acceptance Criteria:**

**Given** le port `PaymentProvider` (`src/ports/payment-provider.ts`) et l'adaptateur `StripePaymentProvider` (`src/infra/stripe/`, `stripe 23.2.0`), ainsi que les routes `POST /api/checkout/initiate-payment` et `POST /api/checkout/release-draft`
**When** l'acheteuse atteint l'étape 3 (`module-paiement-cb`) avec `<Elements options={{ mode: 'payment', amount, currency: 'eur' }}>` (`elements.update()` si retour à l'étape 2)
**Then** les champs `PaymentElement` s'affichent (chaque `<iframe>` portant un `title`), la soumission CB, Apple Pay/Google Pay et tout verrouillage TTL sont strictement bloqués tant que la `Checkbox` `CGV` (`>= 44×44 px`, `/cgv` isolé en `Dialog` ou nouvel onglet) n'est pas cochée (focus déplacé et message `{colors.destructive}` sinon) ; le récapitulatif final affiche `art. 293 B du CGI`, la notice douane et l'encart débit immédiat si précommande
**And** au clic sur `Payer [XX,XX €] (commande avec obligation de paiement)` (après `elements.submit()`), `/api/checkout/initiate-payment` vérifie Zod + `rate_limits`, retourne HTTP `409 PRICE_CHANGED` si le total client diffère du calcul serveur, exécute la réservation courte (`Story 2.2`), crée le `PaymentIntent` Stripe en `EUR` hors transaction DB, pose un cookie `HttpOnly` signé `checkout_session`, affiche le bandeau TTL calme horodaté (`jusqu'à [HH:MM]`, `aria-live` uniquement à l'init et à 2 min restantes) et sonde la confirmation post-3DS2 pendant `25 s` max avant d'offrir un bouton d'actualisation et un lien `/contact` (`FR10`, `FR11`, `NFR1`, `NFR3`, `NFR10`, `AD-4`, `UX-DR24`).

### Story 2.4: Traitement idempotent des webhooks Stripe et création atomique des commandes

As a boutique **PARFUM DU CIEL**,
I want confirmer définitivement les commandes, précommandes et paniers mixtes uniquement à réception du webhook Stripe authentifié et dédupliqué,
So that les stocks/quotas ne soient décrémentés qu'une seule fois après encaissement réel.

**Acceptance Criteria:**

**Given** les tables `orders` (`order_number = CMD-AAAA-[10 Base32]` non séquentiel, `order_type`: `'CLASSIC' | 'PREORDER' | 'MIXED'`, `status`: `'PAID' | 'PREORDER_PAID' | 'READY_FOR_PICKUP' | 'SHIPPED' | 'CANCELED' | 'REFUNDED'`, `user_id` nullable indexé dont la FK vers `users` sera ajoutée en Story 3.4, snapshots totaux/livraison/douane/promo/TVA/CGV, `tracking_token_hash` 256 bits), `order_items` (snapshots complets par ligne), `webhook_events` (`UNIQUE(provider, event_id)`) et `payment_incidents`, la colonne `promotion_redemptions.order_id`, et la route `POST /api/webhooks/stripe`
**When** Stripe émet un événement signé `payment_intent.succeeded`, `payment_intent.payment_failed` ou `payment_intent.canceled`
**Then** `/api/webhooks/stripe` lit le corps brut (`request.text()`) et vérifie la signature HMAC avant tout parsing ; un `payment_intent.succeeded` exécute une transaction SQL courte insérant `webhook_events` (rejetant les doublons en `200` idempotent), décrémente `products.stock_quantity` ou incrémente `products.preorder_sold_count` selon le champ exact `stock_reservations.reserved_pool`, confirme `promotion_redemptions`, passe `checkout_intents` à `'CONFIRMED'`, génère le jeton suivi `256 bits` et insère `orders` + `order_items` (`status = 'PREORDER_PAID'` dès `>= 1` ligne `PREORDER`, sinon `'PAID'`)
**And** `payment_intent.payment_failed` et `payment_intent.canceled` libèrent immédiatement les `stock_reservations` et `promotion_redemptions` liées (`'FAILED'` / `'CANCELED'`) sans toucher aux quantités physiques, avec couverture complète par tests Vitest (`FR11`, `FR13`, `FR14`, `NFR1`, `NFR4`, `AD-4`, `AD-11`).

### Story 2.5: Cron d'expiration `60 s`, tie-breaker `3DS2` tardif et reprise après échec CB

As a acheteuse ayant subi un refus ou un dépassement `3DS2`,
I want que les paniers abandonnés libèrent automatiquement le stock sous `1 minute`, qu'un paiement `3DS2` validé à la limite ne provoque jamais de survente ni de perte d'argent, et pouvoir reprendre ma commande via un lien sécurisé,
So that l'expérience soit fiable et sans double vente pour toutes les clientes.

**Acceptance Criteria:**

**Given** la route `POST /api/internal/cron/expire-reservations` sécurisée par secret `sha256` comparé via `crypto.timingSafeEqual`, le verrou consultatif `pg_try_advisory_lock(hashtext('cron_expire_reservations'))` et la route vitrine `/commande/reprise/[token]`
**When** le cron `60 s` s'exécute ou qu'un webhook `payment_intent.succeeded` tardif arrive sur un `checkout_intent` déjà expiré ou qu'une acheteuse ouvre `/commande/reprise/[token]`
**Then** le cron parcourt par lots (`FOR UPDATE SKIP LOCKED`) les réservations dont `expires_at <= NOW()`, tente `cancelIntent` côté Stripe (en tolérant `'already succeeded'` sans erreur bloquante), passe les intentions annulées à `'EXPIRED'`, libère `promotion_redemptions` et purge les entrées expirées de `rate_limits` et les `checkout_intents` non confirmés de plus de `30 jours`
**And** si `payment_intent.succeeded` arrive après `'EXPIRED'`/`'RELEASED'`, la transaction webhook reverrouille `products` (`ORDER BY id ASC FOR UPDATE`) : si le stock résiduel suffit, elle récupère la commande (`'EXPIRED_RECOVERY_CONFIRMED'`) ; sinon, elle marque `'OVERSOLD_REFUNDED'` / `'EXPIRED_REFUNDED'` sans stock négatif, déclenche post-commit `refundIntent` avec clé d'idempotence (`payment_incidents` en secours si échec) et prépare l'alerte client/admin
**And** `/commande/reprise/[token]` vérifie `recovery_token_hash` (`256 bits`, `Referrer-Policy: no-referrer`, `rate_limits`), réévalue en direct `disponible_vente` et les prix serveur, signale tout article épuisé, impose un nouveau cochage `CGV` et initie un nouveau paiement, validé par tests Vitest et E2E Playwright sur `Flow 1` et `Flow 2` (`FR12`, `FR16`, `AD-3`, `AD-4`, `AD-11`).

---

## Epic 3: Facturation PDF, Emails Transactionnels, Suivi Invité & Espace Client RGPD

Délivrer automatiquement des factures PDF séquentielles immuables (archivées 10 ans en stockage privé R2) et des avoirs, assurer les 7 notifications email transactionnelles, offrir un suivi invité anti-IDOR (`/suivi` et `/suivi/[token]`) et permettre la gestion facultative d'un compte client (`/connexion`, `/compte`) incluant export et anonymisation RGPD.

### Story 3.1: Facturation PDF séquentielle immuable, outbox R2 privé (10 ans) et avoirs comptables

As a acheteuse ou comptable de **PARFUM DU CIEL**,
I want qu'une facture PDF séquentielle sans rupture (et un avoir en cas de remboursement) soit générée et archivée de manière immuable dès l'encaissement confirmé,
So that chaque justificatif fiscal (`art. 293 B du CGI` ou TVA activée) soit conservé 10 ans sans bloquer ni ralentir les paiements simultanés.

**Acceptance Criteria:**

**Given** les tables `invoice_counters` (`fiscal_year PK`, `last_invoice_seq`, `last_credit_note_seq`) et `invoices` (`order_id FK`, `related_invoice_id FK`, `document_type`: `'INVOICE' | 'CREDIT_NOTE'`, `invoice_number UK`, `pdf_status`: `'PENDING' | 'UPLOADED'`, `r2_private_key`, `invoice_snapshot_json`, `issued_at`), les ports `PdfRenderer` & `ObjectStorage`, l'adaptateur `@react-pdf/renderer 4.9.0` (`runtime = 'nodejs'`, `serverExternalPackages`) et le client Cloudflare R2 `S3Client` (`requestChecksumCalculation: 'WHEN_REQUIRED'`, `responseChecksumValidation: 'WHEN_REQUIRED'`)
**When** le webhook `payment_intent.succeeded` confirme une commande ou lorsqu'un remboursement Stripe est enregistré
**Then** dans la transaction SQL courte du webhook, `invoice_counters` (verrouillé en dernier selon l'année `Europe/Paris`) attribue un numéro séquentiel sans rupture `PDC-AAAA-NNNNNN` (et `AV-AAAA-NNNNNN` pour tout avoir sans jamais écraser la facture d'origine) et insère `invoices` avec `pdf_status = 'PENDING'` et `invoice_snapshot_json` limité aux mentions comptables légales (vendeuse/SIRET, régime TVA/art. 293 B au jour T, nom/adresse facturation, lignes, frais, remise, réf PSP, fenêtre précommande — sans téléphone ni adresse de livraison distincte)
**And** le rendu PDF et le `PutObject` vers le bucket privé **Cloudflare R2** (`r2_private_key`, `pdf_status = 'UPLOADED'`) s'exécutent **hors transaction SQL** (avec rattrapage automatique par le cron `60 s` et génération/archivage paresseux idempotent à la première lecture si encore `'PENDING'`), vérifiés par smoke test build `next build` (`standalone`) et tests Vitest (`FR18`, `NFR5`, `NFR6`, `AD-5`).

### Story 3.2: Notifications email transactionnelles Resend (`react-email v6`) et alerte seuil bas

As a acheteuse et créatrice de **PARFUM DU CIEL**,
I want recevoir et émettre automatiquement des emails fiables pour chaque étape de commande, précommande, compte client et alerte de stock,
So that personne ne reste sans confirmation, lien de suivi, facture PDF ou alerte de réapprovisionnement.

**Acceptance Criteria:**

**Given** la table `email_logs` (journalisant type, destinataire sans fuite PII sur `stdout`, statut et identifiant Resend), le port `EmailSender` et l'adaptateur `ResendEmailSender` (`resend 6.40.0` + gabarits `react-email 6.11.16` blanc/doré/rose poudré)
**When** l'un des événements métier suivants survient (hors transaction SQL de verrouillage `AD-3`) : confirmation commande/précommande, échec/expiration CB, passage à `SHIPPED` / `READY_FOR_PICKUP`, annulation/remboursement, création compte / mot de passe oublié, nouvelle commande admin, ou franchissement de seuil de stock bas
**Then** les **7 notifications contractuelles** sont envoyées avec leur contenu exact (commande/précommande + facture PDF + lien `/suivi/[token]` et mention précommande/Toulouse le cas échéant ; échec/expiration CB + lien `/commande/reprise/[token]` ; remboursement automatique sur course `3DS2` tardif ; alerte admin)
**And** l'alerte de stock/quota bas vers `store_settings.admin_alert_email` ne se déclenche qu'au **franchissement descendant exact** (`previousAvailable > low_stock_threshold && nextAvailable <= low_stock_threshold`) sur le pool actif (`stock_quantity` ou `preorder_quota - preorder_sold_count`) pour éviter les doublons à chaque vente suivante (`FR19`, `AD-9`, `UX-DR7`).

### Story 3.3: Suivi invité anti-énumération (`/suivi`, `/suivi/[token]`) et téléchargement facture sécurisé

As a acheteuse en mode invité,
I want retrouver l'avancement de ma commande ou précommande et télécharger ma facture PDF sans compte client ni fuite de données personnelles,
So that je vérifie ma livraison, mon retrait Toulouse ou exerce mes droits même si j'ai acheté en invitée.

**Acceptance Criteria:**

**Given** les routes vitrine `/suivi` et `/suivi/[token]` (`suivi-commande-facture` `UX-DR25`), le endpoint `GET /api/invoices/[orderNumber]` (`runtime = 'nodejs'`) et `rate_limits` (`x-real-ip` Traefik)
**When** une acheteuse consulte `/suivi` (`n° de commande CMD-...` + `email ou code postal` normalisés) ou ouvre `/suivi/[token]` (`256 bits`, en-têtes `Referrer-Policy: no-referrer` et `X-Robots-Tag: noindex`) puis télécharge sa facture PDF
**Then** toute combinaison invalide ou expirée sur `/suivi` ou `/suivi/[token]` renvoie une réponse neutre anti-énumération (`aria-live="polite"`) accompagnée du lien vers `/contact` (et formulaire de renvoi sur `/suivi/[token]`), sans jamais divulguer si le numéro ou l'email existe en base
**And** sur `/suivi/[token]`, une vérification secondaire (`email` ou `code postal`) est exigée avant d'afficher l'adresse complète, les consignes exactes de retrait Toulouse ou la facture ; dès validation réussie sur `/suivi` ou `/suivi/[token]`, le serveur pose un cookie signé `HMAC-SHA256` (`HttpOnly; Secure; SameSite=Lax; Path=/api/invoices`, TTL `15 min`, scope `orderId`)
**And** `GET /api/invoices/[orderNumber]` refuse tout paramètre `?token=` en URL et ne streame le PDF privé R2 (`Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`) que si l'utilisateur est `ADMIN`, propriétaire connecté (`order.user_id === session.user.id`) ou porteur du cookie HMAC valide tant que `order.anonymized_at IS NULL` (`FR20`, `NFR2`, `NFR3`, `AD-6`, `AD-11`, `UX-DR25`).

### Story 3.4: Compte client facultatif (`/connexion`, `/compte`), historique et droits RGPD

As a cliente souhaitant un compte personnel,
I want me connecter, consulter mon historique commandes/précommandes et factures, exporter mes données RGPD ou demander l'anonymisation de mon profil,
So that je centralise mes achats et maîtrise mes données personnelles dans le respect de la loi française.

**Acceptance Criteria:**

**Given** **Better Auth `1.7.28`** + **`@better-auth/drizzle-adapter 1.7.28`** (`nextCookies()` en dernier plugin, `trustedOrigins` Traefik, `role` en `additionalFields` avec `defaultValue: 'CUSTOMER'` et **`input: false`** inviolable via API), les tables `users`, `sessions`, `accounts`, `verifications`, `rgpd_requests` (plus attachement SQL des contraintes FK `user_id -> users(id)` sur `checkout_intents` et `orders`), et le module `src/modules/customers-rgpd/`
**When** une cliente s'inscrit/se connecte sur `/connexion` (collage et gestionnaires de mots de passe autorisés, zéro CAPTCHA, réinitialisation mot de passe par email Resend) ou visite `/compte` (redirigé vers `/connexion` si non authentifié)
**Then** `/compte` filtre strictement `WHERE orders.user_id = session.user.id` (jamais par simple correspondance d'email invité non vérifié), distingue visuellement précommandes (`En attente d'arrivage`) et commandes classiques, permet le téléchargement direct des factures PDF et offre un onglet `Données personnelles & RGPD` avec export structuré JSON
**And** lorsqu'elle déclenche l'anonymisation dans la `Dialog` (focus initial sur `Annuler`, rappel de conservation comptable `10 ans`, case de confirmation explicite), l'opération est refusée avec report intégral (email + adresse) si au moins une commande liée reste `PAID` ou `PREORDER_PAID` (`SHIPPED`, `READY_FOR_PICKUP`, `CANCELED`, `REFUNDED` requis)
**And** lorsque l'anonymisation est éligible, une transaction unique remplace `users.email` par `anonymized-[uuid]@anonymized.invalid`, purge `sessions`/`accounts`/`verifications`, efface email/noms/téléphone/adresses/`postal_code_normalized` et révoque `tracking_token_hash = NULL` sur `orders` (conservant montants, lignes et CGV), purge `checkout_intents` liés et `contact_requests` clos, pseudonyme `email_logs.recipient_email`, préserve le PDF privé R2 accessible uniquement en `/admin` et déconnecte immédiatement la cliente (`FR21`, `NFR2`, `NFR6`, `NFR7`, `AD-6`, `AD-7`, `Flow 3`).

---

## Epic 4: Back-Office Administrateur Sans Développeur (Boutique, Commandes, RGPD & Vitrine)

Offrir à la créatrice un back-office privé mono-marchand (`/admin`) permettant de gérer en autonomie catalogue et visuels R2, arrivages avion/bateau et bascule précommandes, promotions, grilles livraison/TTL/TVA, commandes/remboursements, clients/RGPD et contenu éditorial (bannières planifiées + 5 pages fixes).

### Story 4.1: Authentification privée `ADMIN` (`seed-admin.ts`), tableau de bord KPI et téléversements présignés R2

As a créatrice administratrice de **PARFUM DU CIEL**,
I want me connecter à un espace back-office privé strictement protégé, visualiser les indicateurs clés du jour et disposer d'un téléversement sécurisé de mes visuels,
So that aucune personne extérieure ni compte client ne puisse accéder à l'administration et que mes photos soient stockées sur Cloudflare R2 sans saturer le serveur.

**Acceptance Criteria:**

**Given** le script CLI hors HTTP `src/db/seed-admin.ts` (créant l'unique compte `ADMIN` depuis `ADMIN_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD` uniquement si aucun `ADMIN` n'existe encore), le helper serveur `requireAdmin()`, la route `/admin/connexion` (sans inscription publique ni CAPTCHA) et `POST /api/admin/uploads/presign`
**When** une personne non authentifiée ou connectée en `CUSTOMER` tente `/admin/**`, une Server Action admin ou `/api/admin/**`, ou lorsque Claire authentifiée visite `/admin` et charge un fichier image
**Then** toute page `/admin/(protected)/**`, Server Action admin et API `/api/admin/**` exécute `requireAdmin()` en première ligne (jamais la garde `layout.tsx` seule) et redirige ou retourne `401`/`403` avec réponse neutre sur `/admin/connexion`, tandis que le compte `ADMIN` est bloqué contre toute auto-anonymisation
**And** `/admin` affiche `barre-laterale-admin` (`240 px` `lg+` / `Sheet` `< lg`, lignes `>= 44 px`) et les `carte-kpi-admin` (`tabular-nums` : commandes du jour, précommandes en attente, réservations actives, alertes seuil bas mises en avant `{colors.status-preorder-bg}`) filtrant directement les écrans cibles au clic
**And** `POST /api/admin/uploads/presign` génère via `S3Client` (`WHEN_REQUIRED`) une URL présignée vers `R2PUB` strictement limitée aux types MIME `image/jpeg`, `image/png`, `image/webp` et `image/avif` (**jamais `image/svg+xml`**), taille `<= 10 Mo` signée et préfixe `products/` ou `editorial/`, avec en-tête `Cache-Control: public, max-age=31536000, immutable` (`FR24`, `FR25` média, `NFR2`, `NFR3`, `AD-6`, `AD-8`, `AD-11`, `UX-DR27`, `UX-DR28`).

### Story 4.2: Gestion autonome du catalogue simple, catégories et visuels (`/admin/produits`)

As a créatrice administratrice,
I want créer, modifier ou supprimer mes agendas, calendriers, futurs accessoires, catégories et photos avec texte alternatif depuis mon back-office,
So that mon catalogue soit immédiatement à jour en boutique sans intervention d'un développeur.

**Acceptance Criteria:**

**Given** les écrans `/admin/produits` (`tableau-gestion-admin`, `editeur-contenu-admin`, `modale-admin`) reliés au module `catalog` et au port `ObjectStorage`
**When** Claire crée un produit ou catégorie, téléverse une image principale ou alternative hover avec `Texte alternatif (alt)` (ou case décorative `alt=""`), remplace un visuel ou supprime une fiche
**Then** la base ne persiste que `r2_key` (jamais d'URL CDN arbitraire), `editeur-contenu-admin` impose `alt_text` (ou `is_decorative`) et préserve les saisies locales en cas d'erreur avec toast persistant `{colors.destructive}`, tandis que tout remplacement d'image supprime l'ancienne clé sur `R2PUB` via `deleteObject` après mise à jour DB
**And** la suppression d'un produit déjà référencé par `order_items` ou `stock_reservations` applique automatiquement un soft-delete (`deleted_at = NOW()`, `is_active = false`, préservant les commandes/factures historiques), alors qu'un brouillon jamais vendu est supprimé physiquement avec ses clés R2, précédé d'une confirmation `modale-admin` (focus initial sur `Annuler`)
**And** chaque mutation invalide immédiatement `CACHE_TAGS` (`revalidateTag` / `revalidatePath`) pour refléter les changements sans redéploiement sur `/`, `/collections/[slug]` et `/produits/[slug]` (`FR25`, `NFR3`, `NFR7`, `AD-8`, `UX-DR29`–`UX-DR32`).

### Story 4.3: Pilotage des précommandes, arrivages avion/bateau et bascule vente classique

As a créatrice gérant mes vagues de fabrication 2027,
I want activer le mode précommande avec quota et fenêtre d'expédition, enregistrer mes arrivages physiques (avion/bateau) et basculer un produit en vente classique sans perdre les précommandes payées,
So that je vende d'abord sur précommande (ex. 300 agendas) puis bascule proprement en stock réel (ex. 100 puis 200) sans jamais revendre des exemplaires déjà dus.

**Acceptance Criteria:**

**Given** la table `stock_adjustments` (`product_id`, `admin_user_id`, `sale_mode`, `delta`, `reason`, `batch_label`, `created_at`) et l'écran `/admin/produits`
**When** Claire bascule un produit entre `CLASSIC` et `PREORDER`, ajuste une quantité reçue (vague avion `100` puis bateau `200`) ou passe un stock/quota à `0`
**Then** en mode `PREORDER`, elle définit `preorder_quota` et `preorder_ship_window` ; lors de toute réduction manuelle ou bascule `PREORDER -> CLASSIC`, le formulaire affiche en garde-fou le total d'unités déjà dues aux commandes `PREORDER_PAID` en attente et assiste la saisie de `stock_quantity` exclusivement sur le **surplus libre disponible à la vente immédiate**, tout en refusant toute diminution sous les réservations actives sans avertissement explicite
**And** toute modification de quantité/quota est journalisée dans `stock_adjustments` avec libellé d'arrivage, conserve intactes toutes les commandes `PREORDER_PAID` et réservations `reserved_pool = 'PREORDER'` en cours (`3DS2`), déclenche une confirmation `modale-admin` (focus initial sur `Annuler`) si l'ajustement passe le produit à `Épuisé` (`0` disponible) et rafraîchit immédiatement les badges boutique via `CACHE_TAGS` (`FR17`, `NFR4`, `AD-3`, `UX-DR30`, `UX-DR31`, `Flow 4`).

### Story 4.4: Configuration autonome des promotions, livraisons multi-zones, TTL et TVA

As a créatrice administratrice,
I want configurer mes campagnes promo, codes promo, grilles de livraison par zone/poids/format/douane, retrait Toulouse, durée TTL de réservation et régime TVA,
So that j'adapte mes prix, frais postaux et règles fiscales sans modifier de code ni redéployer.

**Acceptance Criteria:**

**Given** les écrans `/admin/promotions` et `/admin/parametres` (`tableau-gestion-admin`, `editeur-contenu-admin`, `modale-admin`) reliés aux modules `pricing-shipping` et `settings`
**When** Claire crée/planifie une campagne ou code promo (`%` `_bps`, `€` `_cents`, prix barré, `is_stackable`, `min_subtotal_cents`, `max_uses`, `max_uses_per_customer`, `starts_at`/`ends_at`), modifie `shipping_zones` / `shipping_rates` / `Retrait Toulouse`, ajuste `reservation_ttl_minutes` (`5–10+ min`) ou bascule `vat_enabled` (`art. 293 B du CGI` <-> taux TVA configurable `_bps`)
**Then** l'éditeur des grilles de livraison empêche les trous ou chevauchements de tranches de poids (`min_weight_grams`..`max_weight_grams`) par zone/format/méthode, autorise l'activation/désactivation d'une destination et la configuration de `customs_mode` / `customs_surcharge_cents` / `customs_notice`, ainsi que le résumé pré-paiement et l'adresse/consignes post-confirmation de Toulouse
**And** le changement de régime TVA exige une double confirmation explicite dans `modale-admin` (focus sur `Annuler`), n'altère jamais les factures déjà émises (`AD-5`), conserve les saisies sur erreur de validation Zod et applique immédiatement les paramètres côté boutique (`CACHE_TAGS` + lecture dynamique `settings`) (`FR26`, `NFR5`, `NFR6`, `AD-2`, `AD-5`, `AD-8`, `UX-DR29`–`UX-DR32`).

### Story 4.5: Gestion des commandes, précommandes, expéditions et remboursements/avoirs

As a créatrice gérant les envois quotidiens,
I want consulter et filtrer mes commandes et précommandes, marquer les colis expédiés ou prêts au retrait à Toulouse, télécharger les factures PDF et déclencher un remboursement CB générant un avoir,
So that chaque cliente reçoive son suivi exact et ma comptabilité reste irréprochable.

**Acceptance Criteria:**

**Given** l'écran `/admin/commandes` (`tableau-gestion-admin` avec pagination serveur, tri `aria-sort`, onglets `Toutes`, `Précommandes` filtrant `order_type IN ('PREORDER', 'MIXED')`, `Classiques`, `Prêtes au retrait`, et adaptation cartes/défilement focalisable `< 640 px`)
**When** Claire inspecte une commande, clique sur « Prête au retrait (Toulouse) », saisit un numéro/lien transporteur pour passer à `SHIPPED`, ouvre la facture PDF ou déclenche un remboursement total/partiel Stripe
**Then** le détail affiche articles, mode livraison/retrait Toulouse, référence transaction Stripe, factures/avoirs PDF téléchargeables via `/api/invoices/[orderNumber]`, et notice douane/précommande figée ; le passage à `READY_FOR_PICKUP` ou `SHIPPED` met à jour le statut et envoie l'email `AD-9` correspondant (avec adresse exacte atelier Toulouse ou lien transporteur)
**And** le remboursement appelle `PaymentProvider.refundIntent` avec clé d'idempotence (confirmé dans `modale-admin` focus `Annuler`), passe la commande à `REFUNDED` (ou `CANCELED`), émet un document comptable `CREDIT_NOTE` (`AV-AAAA-NNNNNN`) immuable en R2 privé et envoie l'email d'annulation/remboursement ; en cas d'échec PSP, un `notification-toast` `{colors.destructive}` persistant s'affiche et le statut reste intact sans double remboursement (`FR27`, `FR18` avoirs, `FR19`, `NFR5`, `AD-4`, `AD-5`, `AD-9`, `UX-DR29`, `UX-DR31`, `UX-DR32`).

### Story 4.6: Annuaire clients & RGPD (`/admin/clients`) et éditeur bannières / 5 pages fixes (`/admin/contenu`)

As a créatrice administratrice,
I want traiter les demandes RGPD de mes clientes (avec compte ou invitées via `/contact`), et mettre à jour avec prévisualisation les bannières planifiées et mes 5 pages informatives fixes,
So that j'assure la conformité légale de ma boutique et l'animation commerciale de l'accueil sans développeur.

**Acceptance Criteria:**

**Given** les surfaces `/admin/clients` et `/admin/contenu` (`tableau-gestion-admin`, `editeur-contenu-admin`, `modale-admin`) connectées à `customers-rgpd` et `editorial`
**When** Claire ouvre `/admin/clients` pour traiter une demande `/contact?objet=rgpd` ou compte client, ou édite une bannière (`bandeau-annonce`, `1–3` slides `banniere-hero`, `2–4` cartes `Collections 3:4`) ou l'une des 5 pages fixes (`/a-propos`, `/faq`, `/contact`, `/cgv`, `/mentions-legales`) dans `/admin/contenu`
**Then** `/admin/clients` consolide comptes `users`, acheteurs invités (regroupés par `customer_email` normalisé) et requêtes `contact_requests`, permet l'export JSON et l'anonymisation transactionnelle complète (`AD-7`) avec rappel `10 ans` dans `modale-admin` (bloquant l'anonymisation si une commande liée reste `PAID` ou `PREORDER_PAID`) (`Flow 5`)
**And** `/admin/contenu` permet d'éditer images desktop/mobile R2 avec `alt_text` obligatoire (ou `is_decorative`), ordres d'affichage et fenêtres `starts_at`/`ends_at` sur `editorial_banners`, ainsi que titre/Markdown sûr/SEO sur `editorial_pages` (`5` slugs fixes uniquement), offre une prévisualisation fidèle (`{colors.status-preorder-bg}` + bordure `{colors.accent-foil}`) avant publication et rafraîchit immédiatement la boutique via `CACHE_TAGS` sans créer de routes libres (`FR28`, `FR29`, `NFR3`, `NFR6`, `AD-7`, `AD-8`, `UX-DR29`–`UX-DR31`, `Flow 4`).

---

## Epic 5: Engagement Acheteuses — Wishlist / Favoris & Avis Clients Modérés

Permettre aux visiteurs et clients d'enregistrer et retrouver leurs créations favorites sur `/favoris` (sans PII serveur pour les invités, synchronisées au compte lors de la connexion) et de consulter ou déposer des avis produits notés `1–5` étoiles (*Achat vérifié* sur commande finalisée) modérés avant publication dans `/admin/avis`.

### Story 5.1: Wishlist / Favoris hybride (`localStorage` invité + synchronisation `/favoris` et `/compte`)

As a visiteuse ou cliente connectée,
I want enregistrer mes agendas, calendriers ou accessoires préférés en un clic sur un cœur et les retrouver sur `/favoris` avec leurs disponibilités réelles pour les ajouter au panier,
So that je conserve mes sélections sans créer de compte tout en les retrouvant sur mon profil si je me connecte.

**Acceptance Criteria:**

**Given** la table `wishlist_items` (`id uuid PK`, `user_id uuid FK`, `product_id uuid FK`, `created_at`, `UNIQUE (user_id, product_id)`), le module `src/modules/wishlist/` (`WSH --> CAT`), l'icône Cœur dans `barre-navigation-vitrine` / `Menu` `Sheet` / `pied-de-page`, la route `/favoris` et le composant `bouton-favori-wishlist`
**When** une visiteuse clique sur `bouton-favori-wishlist` sur `carte-produit` ou `galerie-fiche-produit`, ouvre `/favoris` ou se connecte sur `/connexion`
**Then** `bouton-favori-wishlist` (`<button aria-pressed>` `>= 44×44 px`, autonome et jamais imbriqué dans un lien `<a>`, états `{colors.surface-base}`/`{colors.border-control}` → `{colors.blush-soft}`/`{colors.blush-ink}` `8,53:1`, annonce `aria-live="polite"`) bascule le produit dans `localStorage` en invité sans aucune écriture serveur PII, puis fusionne de manière idempotente ces identifiants vers `wishlist_items` lors de la connexion `/connexion`
**And** `/favoris` (ainsi que la section Favoris de `/compte`) recalcule toujours côté serveur en `force-dynamic` les prix TTC, remises et états `disponible_vente` (`En stock`, `Précommande`, `Temporairement indisponible`, `Épuisé`), propose l'ajout direct au `tiroir-panier`, affiche un état vide sobre avec CTA catalogue si vide, et les `wishlist_items` sont physiquement supprimés lors d'une anonymisation RGPD (`FR22`, `NFR6`, `NFR7`, `AD-7`, `AD-12`, `UX-DR18`).

### Story 5.2: Affichage et dépôt modéré d'avis clients (`section-avis-clients`) sur fiches produits

As a acheteuse ou visiteuse consultant un produit,
I want lire la note moyenne et les avis vérifiés d'autres clientes, et pouvoir déposer un avis après ma commande ou connexion,
So that j'évalue la qualité artisanale des créations en toute confiance avant d'acheter.

**Acceptance Criteria:**

**Given** la table `product_reviews` (`id uuid PK`, `product_id uuid FK`, `user_id uuid FK NULL`, `order_id uuid FK NULL`, `reviewer_identity_hash text`, `author_display_name text`, `rating smallint CHECK (rating BETWEEN 1 AND 5)`, `comment text`, `is_verified_purchase boolean`, `status text CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED'))`, `moderated_by uuid FK NULL`, `moderated_at timestamptz NULL`, `created_at`, `UNIQUE (product_id, reviewer_identity_hash)`) et le module `src/modules/reviews/` (`REV --> CAT & ORD & SET & PORTS`)
**When** une visiteuse ouvre `/produits/[slug]` ou qu'une cliente connectée (ou invitée authentifiée via son cookie HMAC `/suivi` sur commande `SHIPPED` ou `READY_FOR_PICKUP` contenant ce produit) soumet un avis dans `section-avis-clients`
**Then** `/produits/[slug]` (et le résumé compact éventuel sur `carte-produit`) n'affiche que les avis `'APPROVED'` paginés et leur note moyenne (`tabular-nums`, étoiles `{colors.accent-gold}` `6,00:1` + texte `sr-only`), avec badge *Achat vérifié* (`{colors.blush-soft}` / `{colors.blush-ink}`) lorsque `is_verified_purchase = true`, ou un état vide sobre à `0` avis approuvé
**And** le formulaire de dépôt (`RadioGroup` `1–5` étoiles accessible au clavier `>= 44×44 px` + `Textarea` texte brut validé par Zod sans HTML brut, protégé par `rate_limits` sur `submitProductReview`) n'accepte au plus qu'`1` avis par couple `(product_id, reviewer_identity_hash)`, crée l'entrée strictement en statut `'PENDING'` sans jamais l'afficher immédiatement ni modifier la moyenne, et affiche une confirmation calme d'attente de modération (avec raccourci depuis `suivi-commande-facture` après livraison/retrait) (`FR23`, `NFR3`, `NFR7`, `AD-11`, `AD-12`, `UX-DR19`, `UX-DR25`).

### Story 5.3: Modération administrateur des avis (`/admin/avis`) et intégration RGPD

As a créatrice administratrice,
I want consulter la file des avis en attente, approuver ou rejeter chaque avis et garantir le respect des demandes RGPD sur les avis publiés,
So that seuls des retours authentiques et respectueux apparaissent sur ma boutique et que la vie privée des clientes reste protégée.

**Acceptance Criteria:**

**Given** la route `/admin/avis` (exposée dans `barre-laterale-admin` avec compteur éventuel d'avis `'PENDING'` et accessible depuis `carte-kpi-admin`), protégée en première ligne par `requireAdmin()`, et raccordée à `customers-rgpd` (`AD-7`)
**When** Claire ouvre `/admin/avis` (`tableau-gestion-admin` paginé serveur avec onglets `En attente`, `Approuvés`, `Rejetés` et `modale-admin` focus `Annuler`), approuve ou rejette un avis, ou exécute une anonymisation RGPD client
**Then** l'action `Approuver` ou `Rejeter` enregistre `moderated_by` et `moderated_at`, invalide immédiatement `CACHE_TAGS` (`AD-8`) pour mettre à jour la fiche `/produits/[slug]` et sa note moyenne sans redéploiement, et met à jour le compteur admin
**And** lors d'une anonymisation RGPD (`Story 3.4` / `Story 4.6`), les avis liés passent `author_display_name = 'Client anonymisé'` avec `user_id = NULL` et `reviewer_identity_hash = NULL` (ou sont supprimés sur demande explicite d'effacement), le tout validé par tests Vitest et E2E Playwright sur `Flow 3` (`FR30`, `NFR2`, `NFR6`, `AD-7`, `AD-8`, `AD-12`, `UX-DR27`, `UX-DR29`, `UX-DR31`).

---

## Epic 6: Socle du site du ministère (V1, avant mise en production)

Transformer le site en site unique du ministère PARFUM DU CIEL sans modifier les parcours d'achat : navigation à 9 rubriques, accueil du ministère, boutique sous `/boutique`, À propos et contact d'invitation, domaine de production.

### Story 6.1: Navigation à 9 rubriques configurable et page `/boutique`

As a visiteuse du site du ministère,
I want naviguer entre les rubriques du ministère et la boutique sans jamais tomber sur un lien mort,
So that je trouve l'information ou la boutique au même endroit.

**Acceptance Criteria:**

**Given** `barre-navigation-vitrine`, `barre-navigation-mobile-basse` (5 cibles : Accueil, Boutique, Suivi, Panier, Menu) et `pied-de-page` alimentés par une configuration de rubriques (libellé, adresse, visibilité) et la page `/boutique`
**When** une rubrique est marquée non visible ou qu'une visiteuse ouvre le menu sur mobile ou desktop
**Then** seules les rubriques visibles sont affichées ; `/boutique` reprend la grille, les catégories et le bandeau de suivi de l'ancien accueil ; `/collections/*`, `/produits/*`, `/commande`, `/suivi`, `/compte` et `/connexion` conservent leurs adresses ; la redirection du panier vide mène à `/boutique`
**And** les suites Playwright (`cart`, `catalog`, `checkout`, `editorial`, `shell`) et Vitest sont adaptées et passent sur `320`/`375`/`1280 px` (`FR31`, `UX-DR1`, `UX-DR9`, `UX-DR10`).

### Story 6.2: Accueil du ministère

As a visiteuse,
I want découvrir le ministère dès la page d'accueil,
So that je comprenne sa mission avant de choisir une rubrique ou la boutique.

**Acceptance Criteria:**

**Given** l'accueil `/` composé de bannières à champs fixes (module éditorial existant), de citations et d'un aperçu des conférences et retraites
**When** une visiteuse ouvre `/`
**Then** elle voit les images et citations du ministère, un accès à la boutique (`/boutique`) et un lien sortant vers la chaîne YouTube sans embed ni traceur tiers, avec des visuels de remplacement tant que les images du client ne sont pas fournies
**And** la page respecte la palette doré / blanc / rose, `prefers-reduced-motion` et ne déborde pas à `320 px` (`FR32`, `NFR6`, `UX-DR2`).

### Story 6.3: À propos du ministère et contact d'invitation

As a visiteuse ou organisatrice d'événement,
I want comprendre la vision du ministère et inviter la servante Déborah Giroux,
So that je puisse rejoindre le ministère ou l'inviter à intervenir.

**Acceptance Criteria:**

**Given** la page fixe `/a-propos` (contenu par défaut éditable) et le formulaire `/contact` existant
**When** la visiteuse lit la page ou envoie une demande
**Then** `/a-propos` présente la vision, la mission et le fondement biblique fournis par le client, et `/contact` propose les motifs « Inviter la servante Déborah Giroux » (fiche d'invitation), « Poser une question » et « Sujet de prière » avec validation Zod, limitation de débit et envoi à l'adresse d'alerte (`FR33`, `AD-11`).

### Story 6.4: Déploiement sur adresse provisoire (staging) et guide d'installation du serveur

As a créatrice du ministère,
I want mettre le site en ligne sur une adresse provisoire protégée, même sans nom de domaine,
So that je teste le parcours complet (achat test, emails, webhooks) avant la bascule vers le domaine définitif.

**Acceptance Criteria:**

**Given** un serveur Hetzner `CX23` avec Coolify v4, l'image GHCR publiée par la CI et un guide `docs/deploiement-staging.md`
**When** la créatrice suit le guide (création du serveur, Coolify, PostgreSQL, variables d'environnement, adresse `sslip.io` en HTTPS, protection par mot de passe, webhook Stripe en mode test, tâche planifiée du cron `60 s`)
**Then** le site répond sur l'adresse provisoire avec `APP_ENV=staging` (`noindex`, secrets obligatoires comme en production), l'URL publique est lue à l'exécution (aucune reconstruction d'image pour changer d'adresse) et un script `scripts/ops/smoke-test.sh` valide santé, pages clés, en-têtes, webhook et cron sans secret (`NFR8`, `AD-10`, `AD-13`).

### Story 6.5: Bascule vers le domaine définitif `ministèreparfumduciel.com`

As a créatrice,
I want que le site réponde sous `ministèreparfumduciel.com` avec la version sans accent redirigée,
So that les clientes arrivent toujours sur le bon site, avec des emails et des paiements cohérents.

**Acceptance Criteria:**

**Given** l'accès au domaine fourni par le client (DNS) et le déploiement provisoire de la Story 6.4
**When** le domaine est ajouté dans Coolify et les variables `NEXT_PUBLIC_SITE_URL`, `BETTER_AUTH_URL`, l'URL du webhook Stripe et le domaine d'envoi Resend (SPF / DKIM) sont mis à jour
**Then** `ministèreparfumduciel.com` (forme punycode) et `ministereparfumduciel.com` répondent en HTTPS avec redirection vers le domaine canonique, les emails et liens (suivi, reprise, réinitialisation) utilisent ce domaine, Apple Pay est enregistré chez Stripe, `robots` et sitemap sont corrects et un achat de test réussit de bout en bout (`NFR8`, `AD-10`, `AD-13`).

---

## Epic 7: Rubriques éditoriales du ministère (après la V1)

Publier les contenus du ministère (enseignements, prières, formations, actualités) et permettre à la créatrice de les gérer sans développeur.

### Story 7.1: Modèle de contenu média sans traceur tiers

As a créatrice,
I want publier des vidéos et des audios sur le site,
So that les visiteuses les consultent sans être suivies par des tiers.

**Acceptance Criteria:**

**Given** un modèle de contenu média (vidéo YouTube, audio hébergé sur R2, titre, description, date, rubrique) et la CSP étendue à `youtube-nocookie.com` en `frame-src` et à R2 en `media-src`
**When** une visiteuse ouvre un contenu vidéo ou audio
**Then** la vidéo n'est chargée qu'après un clic explicite sur un aperçu local, l'audio utilise un lecteur accessible au clavier, et aucun script ni cookie tiers n'est chargé avant ce clic (`FR34`, `NFR6`).

### Story 7.2: Enseignements et Devant le trône

As a visiteuse,
I want écouter ou regarder les enseignements, louanges et prières,
So that je suis nourrie spirituellement entre deux événements.

**Acceptance Criteria:**

**Given** les rubriques `/enseignements` et `/devant-le-trone` alimentées par le modèle de la Story 7.1
**When** la visiteuse parcourt les listes (vidéos, podcasts, prédications audio ; musique d'adoration, prières proclamées, audios et écrites)
**Then** les contenus sont triés, paginés et accessibles, avec transcription ou texte pour les prières écrites (`FR34`).

### Story 7.3: Formations et retraites

As a visiteuse,
I want connaître les formations (nouvelle naissance, maturité, chantres) et les retraites,
So that je choisis celles qui me concernent.

**Acceptance Criteria:**

**Given** la rubrique `/formations` à contenus structurés (classes, dates, lieu, public, inscription par contact)
**When** la visiteuse consulte une formation ou une retraite
**Then** elle voit le programme, les dates et un accès au formulaire de contact pour s'inscrire (`FR35`).

### Story 7.4: Actualités (agenda, galeries, témoignages)

As a visiteuse,
I want suivre l'agenda et les témoignages du ministère,
So that je reste informée des conférences, retraites et sorties.

**Acceptance Criteria:**

**Given** la rubrique `/actualites` (agenda, galeries photos optimisées, témoignages modérés)
**When** la visiteuse ouvre une actualité
**Then** les événements à venir sont affichés en premier, les galeries se chargent en différé et les images respectent la politique R2 (`FR36`).

### Story 7.5: Gestion des contenus du ministère dans `/admin`

As a créatrice,
I want ajouter, modifier et dépublier ces contenus moi-même,
So that le site vive sans développeur.

**Acceptance Criteria:**

**Given** `/admin/contenus` protégé par `requireAdmin()` et le téléversement présigné R2
**When** la créatrice crée ou planifie un contenu
**Then** il apparaît dans la bonne rubrique, avec invalidation de cache explicite et aperçu avant publication (`FR34`, `FR35`, `FR36`, `AD-6`, `AD-8`).

---

## Epic 8: Nous soutenir — Partenaires et dons (plus tard)

### Story 8.1: Page « Nous soutenir » et don par lien Stripe

As a visiteuse,
I want soutenir le ministère par un don ou devenir partenaire,
So that j'aide ses œuvres sociales.

**Acceptance Criteria:**

**Given** la page `/nous-soutenir` et un lien de paiement Stripe pour le don
**When** la visiteuse clique sur « Faire un don »
**Then** elle est dirigée vers la page de paiement Stripe hébergée (SAQ A) sans donnée bancaire sur le site, avec explication sur l'usage des dons (`FR37`).

### Story 8.2: Don natif, reçu fiscal et espace partenaire

As a partenaire,
I want un don récurrent ou ponctuel suivi d'un reçu,
So that je gère mon soutien dans la durée.

**Acceptance Criteria:**

**Given** le statut fiscal de l'association validé par le client et un module `donations` séparé des commandes
**When** une donatrice paie un don
**Then** le don est enregistré, un reçu est envoyé (reçu fiscal si l'association y est habilitée) et la donatrice retrouve ses dons dans un espace partenaire (`FR37`, `NFR6`).
