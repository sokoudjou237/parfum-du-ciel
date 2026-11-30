---
id: SPEC-ecommerce-agendas-calendriers
companions:
  - pricing-shipping-and-stock-rules.md
  - payment-compliance-and-notifications.md
  - editorial-banners-and-pages-rules.md
  - brand-and-design-direction.md
  - ../../planning-artifacts/ux-designs/ux-chlorophyll-2026-11-26/DESIGN.md
  - ../../planning-artifacts/ux-designs/ux-chlorophyll-2026-11-26/EXPERIENCE.md
  - ../../planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/ARCHITECTURE-SPINE.md
sources: []
---

> **Canonical contract.** This SPEC and the files in `companions:` are the complete, preservation-validated contract for what to build, test, and validate. Source documents listed in frontmatter are for traceability — consult them only if you need narrative rationale or prose color this contract intentionally omits.

# Boutique E-commerce PARFUM DU CIEL — Agendas & Calendriers (Précommandes & Ventes Directes)

> **Évolution (2026-11-30, voir `planning-artifacts/sprint-change-proposal-2026-11-30.md`).** Le site devient le site unique du ministère PARFUM DU CIEL (domaine `ministèreparfumduciel.com`) : la boutique décrite ci-dessous reste le périmètre de la V1 commerciale et devient la rubrique « Boutique » (`/boutique`) d'un site à 9 rubriques (`CAP-12`, Épics 6 à 8). Les règles de la boutique (stocks, paiement, fiscalité, RGPD) ne changent pas.

## Why

La créatrice auto-entrepreneure de **PARFUM DU CIEL** (*Ministère des Femmes*) conçoit des agendas 2027 et des calendriers 2027 illustrés à la main et souhaite reprendre en direct son impression et sa distribution (environ 500 premières pièces au lancement avant l'ajout progressif d'accessoires pré-personnalisés) en lançant sa propre boutique en ligne avec paiement par carte bancaire. Le site doit permettre une phase de précommandes (préventes) avant réception physique des stocks puis basculer vers la vente classique, servir une clientèle à Toulouse, en France métropolitaine, à La Réunion et à l'international, et offrir un espace administrateur personnel sans développeur dans une mise en page inspirée de `https://sheebytu.com/` habillée aux couleurs blanc, doré et rose poudré du logo (`data/logo.jpeg`).

## Capabilities

- **CAP-1**
  - **intent:** Les visiteurs peuvent parcourir le catalogue d'agendas, de calendriers et de futurs accessoires simples par catégories, consulter chaque fiche produit (photos, description, prix, promotion active, état « En stock » ou « Précommande » avec date estimée) et appliquer des promotions ou codes promo dans leur panier.
  - **success:** Un visiteur navigue ou recherche par catégorie sur mobile ou desktop, consulte une fiche affichant photos, description, prix (avec prix barré ou remise active) et disponibilité ou fenêtre d'expédition de précommande, ajoute des articles au panier et obtient le recalcul exact du sous-total après application d'un code promo valide.
- **CAP-2**
  - **intent:** L'acheteur peut finaliser sa commande (classique ou précommande) en mode invité ou avec compte client, saisir ses coordonnées, accepter les CGV, choisir son option de frais de livraison (calculés selon destination, poids, format, mode d'expédition et éventuels frais douaniers) ou retrait local à Toulouse et régler en euro par carte bancaire via un prestataire conforme PCI-DSS avec réservation temporaire.
  - **success:** Au passage en caisse, la sélection du retrait à Toulouse (0 €) ou d'une option de livraison (France, La Réunion, Île Maurice, Madagascar, International) calcule le total exact selon destination, poids, format, mode et éventuels frais/mentions douaniers, la validation réserve temporairement le stock/quota (TTL paramétrable, 10 min par défaut) et déclenche le paiement CB (3DS2), puis la confirmation PSP crée la commande et décrémente définitivement le stock ou quota.
- **CAP-3**
  - **intent:** L'administratrice peut s'authentifier dans un espace personnel privé pour ajouter ou supprimer des agendas, calendriers et futurs accessoires simples, et modifier leurs prix, descriptions, poids/format, photos et catégories sans intervention d'un développeur.
  - **success:** Après authentification au back-office, l'administratrice crée, met à jour (prix, description, poids, format, photos, catégories) ou supprime un produit via l'interface graphique, et ces changements sont immédiatement visibles en boutique sans modification de code ni redéploiement.
- **CAP-4**
  - **intent:** L'administratrice peut configurer de manière autonome les campagnes promotionnelles (prix barrés, pourcentages, montants fixes, codes promo, dates de validité), les règles de livraison (destination, poids, format, mode, éventuels frais douaniers, retrait Toulouse) et les paramètres boutique (durée de réservation 5–10+ min, option TVA) depuis son espace personnel.
  - **success:** L'administratrice crée, planifie ou désactive une promotion/code promo, ajuste les grilles tarifaires par zone/poids/format/douane ou le retrait Toulouse et modifie le TTL de réservation temporaire ou l'activation TVA, avec application immédiate et déterministe en boutique sans développeur.
- **CAP-5**
  - **intent:** Le système gère les stocks physiques et quotas de précommande en temps réel (réservation temporaire au paiement CB, affichage « Temporairement indisponible » pendant les réservations actives sur les dernières unités, décrémentation atomique à la confirmation, alertes seuil bas et blocage « Épuisé ») et permet leur ajustement manuel par l'administratrice.
  - **success:** Si 2 unités restent et 2 paiements sont en cours, les autres visiteurs voient le produit « Temporairement indisponible » jusqu'à expiration/échec du TTL (remise en stock immédiate) ou confirmation atomique sans survente ; lorsque le stock/quota réel tombe à zéro, le produit passe à « Épuisé » et bloqué à l'achat, et l'administratrice ajuste les quantités reçues (ex. arrivages avion/bateau) en direct.
- **CAP-6**
  - **intent:** L'administratrice peut consulter, filtrer et gérer les commandes classiques, les précommandes en attente d'arrivage et les fiches clients (y compris les factures PDF et demandes RGPD) depuis son espace personnel.
  - **success:** Le back-office distingue les précommandes des commandes classiques, affiche le détail complet (articles, mode livraison/retrait Toulouse, référence transaction PSP, facture PDF associée), permet de mettre à jour le statut (ex. « Expédiée » ou « Prête au retrait ») et de traiter export ou anonymisation RGPD.
- **CAP-7**
  - **intent:** Les acheteurs (avec compte client facultatif ou en mode invité via lien sécurisé ou recherche par n° de commande + email/téléphone) peuvent suivre l'état de leur commande ou précommande et accéder à leur facture PDF, recevoir leurs emails transactionnels et exercer leurs droits RGPD, tandis que l'administratrice reçoit les alertes email d'activité et de stock.
  - **success:** Une commande ou précommande payée émet automatiquement une facture PDF numérotée (mention art. 293 B CGI par défaut), envoie l'email de confirmation avec lien sécurisé de suivi accessible même en mode invité (complété par une recherche sur `/suivi` protégée par vérification secondaire) ainsi que l'alerte à l'administratrice ; un client avec compte retrouve aussi son historique et ses factures, et un changement de statut ou passage sous seuil bas déclenche l'email correspondant.
- **CAP-8**
  - **intent:** L'administratrice peut éditer et planifier sans développeur les emplacements de bannières prédéfinis (bandeau d'annonce, slides 1–3 du Hero carrousel pleine largeur, cartes Collections `3:4` cliquables) ainsi que le contenu des pages informatives fixes (À propos, FAQ, Contact, CGV, Mentions légales/Confidentialité) affichés sur la boutique.
  - **success:** Une modification ou planification de bandeau, slide Hero, carte Collection ou page informative enregistrée dans l'espace administrateur est publiée immédiatement sur la boutique publique dans le gabarit fixe prévu sans intervention technique ni redéploiement.
- **CAP-9**
  - **intent:** L'administratrice peut basculer tout produit entre le mode précommande (prévente avec quota attendu et date/fenêtre d'expédition estimée) et le mode vente classique dès réception des stocks physiques.
  - **success:** Un produit activé en précommande affiche son statut « Précommande » et sa date d'expédition estimée en boutique, encaisse les paiements CB jusqu'à épuisement du quota attendu (ex. 300 unités), puis bascule en vente classique sur stock physique à l'enregistrement des arrivages en administration sans perdre les précommandes existantes.
- **CAP-10**
  - **intent:** Les visiteurs (en mode invité côté navigateur ou avec compte client synchronisé) peuvent enregistrer des produits dans leur liste d'envies (`Favoris`), consulter cette sélection avec les prix et disponibilités en direct sur une page dédiée et ajouter directement leurs favoris au panier.
  - **success:** Un visiteur clique sur le bouton cœur d'une carte ou fiche produit pour ajouter/retirer un article de ses favoris, retrouve sa liste sur `/favoris` (fusionnée en base lors de la connexion `/connexion` et supprimée lors d'une anonymisation RGPD) avec prix remisés et statut stock/précommande actualisés, et ajoute tout article disponible au panier en un clic.
- **CAP-11**
  - **intent:** Les fiches produits affichent la note moyenne et les avis clients approuvés ; les clientes authentifiées ou justifiant d'une commande finalisée peuvent déposer un avis noté de `1` à `5` étoiles soumis à modération administrateur avant publication.
  - **success:** Une acheteuse authentifiée ou munie d'une commande finalisée (`Prête au retrait` / `Expédiée`) dépose un avis unique par produit (portant la mention « Achat vérifié » lorsque rattaché à une commande) ; l'avis reste masqué en attente jusqu'à approbation sur `/admin/avis`, met alors à jour la note moyenne sur `/produits/[slug]`, et respecte les demandes d'anonymisation ou d'effacement RGPD.

## Constraints

- **Autonomie sans développeur V1 bornée au catalogue, précommandes et gabarits éditoriaux fixes** : la gestion des produits, photos, promotions, catégories, frais de livraison, mode/quota de précommande, emplacements de bannières prédéfinis et pages informatives fixes s'effectue via l'interface d'administration sans code ni redéploiement ; la composition libre de pages sur mesure reste exclue en V1.
- **Espace administrateur personnel cloisonné** : l'accès au back-office requiert une authentification administrateur stricte, excluant tout accès public ou portail multi-vendeurs.
- **Architecture modulaire, mobile-first et évolutive** : démarrage léger structuré selon la vitrine de référence `sheebytu.com` (palette blanc, doré et rose poudré de `PARFUM DU CIEL`, navigation basse mobile + en-tête desktop) et conçu de façon modulaire pour absorber les pics de préventes et activer en V2 de nouveaux accessoires, les paiements locaux africains/multi-devises ou les modules différés sans refonte.
- **Paiement CB conforme PCI-DSS (auto-entrepreneur) et réservation atomique paramétrable** : règlement en euro (€) par carte bancaire internationale via un PSP certifié PCI-DSS Niveau 1 compatible SIRET micro-entreprise (checkout hébergé/tokenisé, 3DS2/SCA, webhooks idempotents), couplé à une réservation temporaire de stock/quota dont le TTL (**10 minutes par défaut**) est paramétrable en administration.
- **Conformité fiscale micro-entreprise, facturation et RGPD** : franchise en base de TVA par défaut (**0 % / mention « TVA non applicable, art. 293 B du CGI »**) avec activation d'un taux TVA configurable en administration, acceptation explicite des CGV avant paiement, facture PDF numérotée et droits RGPD (minimisation, export, anonymisation hors conservation comptable légale).

## Non-goals

- **Personnalisation client à la demande, variantes complexes et calendriers de l'Avent** : les créations et futurs accessoires (ex. gourdes) sont déjà personnalisés à l'avance par la créatrice ; aucune personnalisation par l'acheteur, déclinaison multi-attributs ni calendrier de l'Avent n'est géré en V1.
- **Constructeur visuel libre (*page builder* drag-and-drop) et création illimitée de pages saisonnières** : en V1, l'édition éditoriale est bornée aux bannières/slides à champs fixes et pages informatives prédéfinies (évolution différée en V2).
- **Newsletter différée en V2** : elle reste hors périmètre V1 (la **Liste d'envies / Wishlist** et les **Avis clients modérés** étant intégrés en V1 via `CAP-10` et `CAP-11`). Le « Journal / Blog » est remplacé par les rubriques éditoriales du ministère (`CAP-12` : Enseignements, Devant le trône, Formations, Actualités), livrées après la V1 boutique (Épics 6 à 8) ; la composition libre de pages reste exclue.
- **Moyens de paiement locaux africains et multi-devises en V1** : les paiements V1 sont uniquement en euro (€) par carte bancaire internationale ; les méthodes locales africaines (ex. Mobile Money) et multi-devises sont différées en V2.
- **Place de marché multi-vendeurs** (boutique mono-marchand exploitée par la créatrice unique).
- **Gestion de caisse physique (TPE)** (hors option de retrait web sur place à Toulouse).
- **Automatisation logistique entrepôt et impression d'étiquettes transporteurs** (seuls le paramétrage/choix des frais par zone ou retrait Toulouse et le suivi des statuts sont inclus).

## Success signal

- La créatrice publie en autonomie ses agendas 2027 en précommande (quota 300, date estimée), met à jour la bannière d'accueil blanc/doré/rose poudré et ses CGV sans développeur, puis des clients simultanés en France (dont retrait Toulouse), à La Réunion et à l'international précommandent par carte bancaire en euro sans dépassement de quota ni double vente, recevant facture PDF (art. 293 B CGI) et email de confirmation avant la bascule vers la vente classique à réception du stock.

## Assumptions

- **Interfaces web responsives mobile-first** : la boutique publique **PARFUM DU CIEL** (mise en page alignée sur `https://sheebytu.com/`, palette blanc/doré/rose poudré du logo `data/logo.jpeg`) et l'espace administrateur sont accessibles sur navigateur mobile et desktop sans application mobile native dédiée.
- **Statut auto-entrepreneur & TVA configurable** : exploitation en micro-entreprise française (SIRET fourni pour l'ouverture du PSP CB), en franchise en base de TVA par défaut jusqu'à activation éventuelle d'un taux TVA depuis l'administration.
- **Choix PSP compatible SIRET & paiements internationaux** : paiement CB en euro via un PSP PCI-DSS acceptant les cartes internationales et l'auto-entreprise en France (type Stripe, Payplug ou Mollie), avec Apple Pay / Google Pay activables côté PSP.
- **Périmètre des futurs accessoires** : la mention orale « des entreprises d'État, des gourdes » dans la transcription est traitée comme de futurs accessoires dérivés déjà pré-personnalisés (ex. tasses, gourdes) ajoutables plus tard via des fiches produits simples sans développement spécifique V1.
- **Règles marché livraison & réservation stock** : frais de livraison combinant retrait Toulouse, France métropolitaine, La Réunion (DROM) et International (Île Maurice, Madagascar, Monde) selon destination, poids, format produit, mode d'expédition et éventuels frais douaniers (supplément de zone configurable + mention claire des droits locaux à l'arrivée si non précollectés) ; TTL de réservation temporaire de **10 minutes par défaut** (plage recommandée 5–10 min), modifiable par l'administratrice.
