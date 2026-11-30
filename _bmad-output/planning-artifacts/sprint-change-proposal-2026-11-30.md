# Proposition de changement de sprint — Site unique du ministère PARFUM DU CIEL

**Date :** 2026-11-30 · **Demandeur :** client (appel de cadrage + liste de menu) · **Mode :** Batch · **Statut :** en attente d'approbation

## 1. Résumé de la demande

**Déclencheur :** nouvelle exigence du client (pivot stratégique du périmètre). PARFUM DU CIEL n'est plus seulement une boutique d'agendas et de calendriers : c'est le site d'une **association / ministère** (domaine ciblé `ministèreparfumduciel.com`) dont la **boutique** devient une rubrique parmi neuf. Le client veut **un seul site** (pas de sites séparés par activité).

**Menu cible :** Accueil · À propos · Enseignements (vidéos, podcasts, prédications audio) · Devant le trône (louange, adoration, prières) · Formations (ministère, chantres, retraites) · Actualités (agenda, galeries, témoignages) · Boutique · Nous soutenir (partenaires, dons) · Nous contacter (invitation de la servante Déborah Giroux).

**Éléments de preuve :** liste de menu et textes fournis (vision, Psaumes 68:11, mission) ; l'appel confirme que les préventes sont déjà ouvertes sans site (par numéro de téléphone), que les couleurs restent doré / blanc / rose, que les images seront fournies par le client, que le domaine existe déjà et qu'il faut obtenir ses accès, et que le coût Cloudflare R2 annoncé est de 8 à 10 € par mois.

**Décision déjà prise (utilisateur) :** *boutique en ligne d'abord, avec le socle de site unique* ; les rubriques de contenu viennent après la boutique et l'administration.

## 2. Analyse d'impact

### Epics
| Epic | Impact |
|---|---|
| 1 à 3 (terminés / en revue) | Fonctionnement inchangé. Seuls les liens vers l'accueil (`/`) changent de cible. |
| 4 — Back-office | Inchangé en V1. La 4.1 reste à scinder (décision en attente). La 4.6 (bannières + 5 pages fixes) doit couvrir les nouvelles pages du ministère. Le téléversement R2 reporté de la 4.1 devient un **prérequis** de l'Épic 7. |
| 5 — Avis / favoris | Inchangé. |
| **Nouveaux** | **Épic 6** socle du site (V1), **Épic 7** rubriques éditoriales (après V1), **Épic 8** soutien et dons (plus tard). |

### Artefacts en conflit
- **`SPEC.md`** : la vision parle d'une boutique mono-marchand ; les *Non-goals* excluent le « Journal / Blog » et la composition libre de pages. Les rubriques Enseignements, Actualités et Formations entrent en contradiction et doivent être déplacées en périmètre.
- **`epics.md`** : FR1 à FR30 sans notion de site éditorial ; ajouter FR31 à FR37 et les Épics 6 à 8.
- **Architecture** : ajouter une décision sur l'organisation des adresses, le domaine (IDN) et les médias ; la CSP (`frame-src`) n'autorise ni YouTube ni lecteurs audio ; l'exigence « aucun traceur tiers » (NFR6) s'applique aux vidéos.
- **Maquette (`DESIGN.md`, `EXPERIENCE.md`)** : l'accueil est une vitrine de produits, l'en-tête n'a que des liens de boutique, la barre mobile a 5 onglets (Accueil, Boutique, Suivi, Panier, Menu).

### Impact technique (mesuré dans le code)
- Routes actuelles : `/` (accueil boutique), `/collections/[slug]`, `/produits/[slug]`, `/commande`, `/suivi`, `/compte`, `/connexion`, pages fixes (`/a-propos`, `/faq`, `/contact`, `/cgv`, `/mentions-legales`).
- Environ **32 liens en dur dans 15 fichiers** pointent vers `/` ou `/collections/*` (en-tête, pied de page, barre mobile, panier, redirection de panier vide), plus **6 suites E2E** qui supposent l'accueil actuel.
- `NEXT_PUBLIC_SITE_URL`, Stripe, Resend et Better Auth (`trustedOrigins`) devront pointer vers le nouveau domaine.

## 3. Approche recommandée

**Ajustement direct (Direct Adjustment)** : aucun retour en arrière, aucune réduction de périmètre. Le travail terminé est conservé tel quel ; on ajoute un petit épic de socle avant la mise en production et on planifie les rubriques éditoriales ensuite.

**Séquence proposée :** Épic 6 (socle) → Épic 4 (administration, au minimum 4.1, 4.2 et 4.5) → **mise en production V1 : site du ministère + boutique** → Épic 7 → Épic 8.

**Effort / risque :** Épic 6 : faible à moyen (≈ 4 stories courtes), risque faible (restructuration de navigation, tests E2E à ajuster). Épic 7 : moyen à élevé (modèle de contenu, médias, administration). Épic 8 : faible en V1 (lien Stripe), moyen en natif.

**Raffinement de ma recommandation précédente :** je vous avais annoncé que « la boutique passe sous `/boutique` (collections, produits, panier, commande) ». Je propose plus simple : `/boutique` est la **page d'accueil de la boutique** (l'ancien accueil), tandis que `/collections/*`, `/produits/*`, `/commande`, `/suivi`, `/compte` et `/connexion` **ne changent pas d'adresse**. Cela évite de modifier une trentaine de liens et les emails déjà conçus (suivi, reprise), sans perdre la lisibilité du site.

## 4. Propositions de modification détaillées

### 4.1 Epics (`epics.md`) — nouveaux épics

**Épic 6 — Socle du site du ministère (V1, avant mise en production)**
- **6.1 Navigation et architecture d'information :** en-tête à 9 rubriques avec visibilité configurable (une rubrique non prête est masquée, jamais un lien mort) ; barre mobile à 5 cibles : Accueil, Boutique, Suivi, Panier, Menu ; page `/boutique` (grille et catégories de l'ancien accueil) ; redirection du panier vide vers `/boutique` ; mise à jour des E2E.
- **6.2 Accueil du ministère :** images et citations, aperçu des conférences et retraites, appel vers la boutique et la chaîne YouTube (lien sortant simple, sans embed) ; contenu géré par le module de bannières existant.
- **6.3 À propos et contact du ministère :** textes fournis (vision, Psaumes 68:11, mission) en contenu éditorial par défaut ; formulaire de contact étendu aux motifs « inviter la servante Déborah Giroux », « question », « sujet de prière ».
- **6.4 Domaine et mise en production :** domaine `ministèreparfumduciel.com` (forme punycode) avec redirection de la version sans accent, `NEXT_PUBLIC_SITE_URL`, origines Stripe / Resend / Better Auth, DNS, TLS et courrier (SPF / DKIM).

**Épic 7 — Rubriques éditoriales du ministère (après V1)** : 7.1 modèle de contenu média (YouTube sans suivi avec chargement au clic ; lecteur audio sur R2) ; 7.2 Enseignements et Devant le trône ; 7.3 Formations (classes nouvelle naissance et maturité, chantres, retraites) ; 7.4 Actualités (agenda, galeries, témoignages) ; 7.5 gestion de ces contenus dans `/admin`.

**Épic 8 — Nous soutenir (plus tard)** : 8.1 page partenaires et don par lien de paiement Stripe ; 8.2 don natif (reçu fiscal si applicable) et espace partenaire.

**Nouvelles exigences :** FR31 navigation à 9 rubriques ; FR32 accueil du ministère ; FR33 À propos et contact d'invitation ; FR34 enseignements et prières (médias) ; FR35 formations ; FR36 actualités ; FR37 soutien et dons.

### 4.2 SPEC (`SPEC.md`)

- **Vision — ANCIEN :** « boutique mono-marchand exploitée par la créatrice unique ». **NOUVEAU :** « site unique d'une association / ministère dont la boutique est l'une des rubriques ».
- **Non-goals — ANCIEN :** « Journal / Blog … hors périmètre V1 ». **NOUVEAU :** les rubriques Enseignements, Devant le trône, Formations et Actualités sont **dans le périmètre**, livrées après la V1 boutique ; « composition libre de pages » reste exclue (contenus à champs fixes).

### 4.3 Architecture

- **Nouvelle décision (AD-13) :** organisation des adresses (accueil ministère `/`, boutique `/boutique`, adresses transactionnelles inchangées), domaine IDN, médias.
- **CSP :** ajout de `youtube-nocookie.com` en `frame-src` seulement pour les contenus chargés au clic ; `media-src` pour R2 ; maintien de l'interdiction de traceurs tiers (NFR6).
- **Capacité :** ajout de `CAP-12 Site du ministère` (modules `editorial`, `media`).

### 4.4 Maquette

- **En-tête :** liens horizontaux ANCIEN `Collections, À propos, FAQ, Suivi commande, Contact` → NOUVEAU les rubriques disponibles du menu à 9 entrées (boutique incluse).
- **Accueil :** ANCIEN grille de produits et bandeau de suivi → NOUVEAU images, citations et accès à la boutique ; l'ancienne grille migre vers `/boutique`.

### 4.5 Suivi de sprint (`sprint-status.yaml`)
Ajout de `epic-6`, `epic-7` et `epic-8` en `backlog`, avec leurs stories, à appliquer après approbation.

## 5. Plan de passation

**Classification :** *Modérée pour la V1* (réorganisation du backlog, mise à jour de la spec et des maquettes), *majeure à terme* (nouveau périmètre éditorial).

| Destinataire | Responsabilité |
|---|---|
| PM / Architecte | Mettre à jour `SPEC.md`, l'architecture (AD-13, CSP) et les maquettes ; trancher les points juridiques ci-dessous. |
| PO / Dev | Intégrer les Épics 6 à 8 au backlog et au `sprint-status.yaml` ; lancer la 6.1. |
| Client | Fournir images, textes, accès au domaine et décision sur les dons. |

**Risques et points ouverts**
- **Domaine :** il contient un accent (`ministèreparfumduciel.com`) ; il faut aussi réserver la version sans accent et obtenir les accès du domaine déjà créé.
- **Droits :** musiques de louange et d'adoration (droits d'auteur / SACEM si œuvres non originales), photos et images générées.
- **Dons :** statut d'association et éventuels reçus fiscaux à valider avec le client ou un comptable.
- **Vie privée :** vidéos YouTube sans suivi avec chargement au clic ; mention dans la politique de confidentialité.
- **Coûts :** stockage R2 annoncé à 8–10 € par mois ; les audios et vidéos hébergés peuvent le dépasser.

**Critères de réussite :** le site V1 présente le ministère et la boutique sous un seul domaine, sans lien mort, sans régression des parcours d'achat (E2E verts), et les rubriques suivantes peuvent être ajoutées sans refonte.
