# Epic 6 Context: Socle du site du ministère (V1, avant mise en production)

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Transformer le site PARFUM DU CIEL en site unique du ministère (association) dont la boutique devient une rubrique parmi neuf, sans modifier les parcours d'achat déjà livrés (Épics 1 à 3). L'épic pose le socle de la V1 : navigation à 9 rubriques à visibilité configurable, accueil du ministère, boutique sous `/boutique`, À propos et contact d'invitation, puis domaine de production. Les rubriques éditoriales (Épic 7) et les dons (Épic 8) viennent après la V1 et doivent pouvoir s'ajouter sans refonte.

## Stories

- Story 6.1: Navigation à 9 rubriques configurable et page `/boutique`
- Story 6.2: Accueil du ministère
- Story 6.3: À propos du ministère et contact d'invitation
- Story 6.4: Domaine et mise en production du site unique

## Requirements & Constraints

- Les 9 rubriques : Accueil, À propos, Enseignements, Devant le trône, Formations, Actualités, Boutique, Nous soutenir, Nous contacter. Chacune a une visibilité configurable ; une rubrique non prête est masquée, jamais un lien mort ni « bientôt ».
- L'accueil `/` présente le ministère : images, citations, aperçu des conférences et retraites, accès à la boutique, lien sortant simple vers la chaîne YouTube (sans embed ni traceur tiers). Visuels de remplacement tant que le client n'a pas fourni ses images. Plus de grille de produits sur l'accueil.
- `/a-propos` : vision, mission et fondement biblique fournis par le client, contenu par défaut éditable. `/contact` : motifs « Inviter la servante Déborah Giroux », « Poser une question », « Sujet de prière », avec validation Zod, limitation de débit et envoi à l'adresse d'alerte.
- Aucune régression des parcours d'achat : suites Playwright (`cart`, `catalog`, `checkout`, `editorial`, `shell`) et Vitest adaptées et vertes à 320 / 375 / 1280 px.
- Palette doré / blanc / rose, `prefers-reduced-motion` respecté, aucun débordement horizontal à 320 px, cibles tactiles >= 44 px.
- Aucun traceur tiers (NFR6) ; compatibilité mobile dès 320 px (NFR8).
- Prérequis client : textes, images, accès DNS du domaine.

## Technical Decisions

- Un seul déploiement Next.js sert le ministère et la boutique. `/` = accueil du ministère ; `/boutique` = ancien accueil boutique (hero produits, pilules de catégories, grille, bandeau de suivi). `/collections/*`, `/produits/*`, `/commande`, `/suivi`, `/compte`, `/connexion` conservent leurs adresses (emails de suivi et de reprise déjà conçus). La redirection du panier vide mène à `/boutique`.
- La navigation (en-tête, barre mobile, pied de page) est pilotée par une configuration de rubriques (libellé, adresse, visibilité) ; environ 32 liens en dur vers `/` ou `/collections/*` (en-tête, pied de page, barre mobile, panier) sont à migrer vers cette configuration.
- Les bannières et pages à champs fixes réutilisent le module éditorial existant (`editorial_banners`, `editorial_pages`) ; pas de composition libre de pages. Les demandes de contact passent par `contact_requests`. Capacité CAP-12 (modules `editorial`, plus `media` à l'Épic 7).
- Domaine canonique `ministèreparfumduciel.com` (forme punycode) ; `ministereparfumduciel.com` redirige vers lui, en HTTPS. `NEXT_PUBLIC_SITE_URL`, `BETTER_AUTH_URL`, `trustedOrigins`, origines Stripe et domaine d'envoi Resend (SPF / DKIM) alignés ; DNS et TLS via Coolify ; `robots` et sitemap corrects ; smoke test bout en bout par achat de test.
- CSP : aucun script ni cookie tiers ; YouTube n'est jamais embarqué dans cet épic (embed `youtube-nocookie.com` au clic réservé à l'Épic 7).

## UX & Interaction Patterns

- Desktop : liens horizontaux des rubriques visibles + loupe, favoris, compte, panier. Mobile : burger ouvrant un `Sheet` des rubriques visibles (modales à 1 niveau de profondeur).
- `barre-navigation-mobile-basse` inchangée à 5 cibles (Accueil, Boutique, Suivi, Panier, Menu) : Accueil mène à `/`, Boutique à `/boutique`.
- Voix : vouvoiement chaleureux, sobre, sans fausse urgence.

## Cross-Story Dependencies

- 6.1 est le préalable des autres : il crée la configuration de rubriques et déplace l'ancien accueil vers `/boutique` ; 6.2 libère ensuite `/`.
- 6.2 et 6.3 reposent sur le module éditorial existant (Épic 1) et le formulaire `/contact` (Épic 1) ; la Story 4.6 (`/admin/contenu`) doit couvrir les nouvelles pages du ministère.
- 6.4 impacte les emails et liens des Épics 2 et 3 (suivi, reprise, réinitialisation) ainsi que Stripe, Resend et Better Auth.
- Séquence : Épic 6, puis Épic 4 (au minimum 4.1, 4.2, 4.5), puis mise en production V1, puis Épics 7 et 8. L'Épic 7 exige le téléversement présigné R2 reporté de la Story 4.1.
