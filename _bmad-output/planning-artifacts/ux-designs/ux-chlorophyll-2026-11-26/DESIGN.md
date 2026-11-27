---
name: PARFUM DU CIEL
description: "Système visuel de la boutique e-commerce PARFUM DU CIEL — Ministère des Femmes (agendas et calendriers 2027) et de son back-office mono-marchand. Socle shadcn/ui + Tailwind CSS ; ce document spécifie la couche marque Galerie Épure & Or Brossé + Rose poudré et l'architecture vitrine alignée sur sheebytu.com."
status: final
updated: 2026-11-27
colors:
  # Couche marque Galerie Épure & Or Brossé + Rose poudré (Mode clair uniquement) & surcharges explicites shadcn/ui.
  # Mappage complet shadcn/ui détaillé dans ## Colors (surface-base -> background, surface-card -> card,
  # ink-primary -> foreground/card-foreground, ink-secondary -> muted-foreground, accent-gold -> primary,
  # accent-gold-ink -> primary-foreground, blush-soft -> accent, blush-ink -> accent-foreground,
  # border-control -> input, border-hairline -> border, destructive -> destructive,
  # destructive-foreground -> destructive-foreground, ring -> ring).
  surface-base: '#FFFFFF'
  surface-card: '#FAF9F7'
  ink-primary: '#18181B'
  ink-secondary: '#52525B'
  accent-gold: '#7E5E16'
  accent-gold-ink: '#FFFFFF'
  accent-foil: '#C5A049'
  blush-soft: '#FBF0F2'
  blush-ink: '#6B3541'
  blush-border: '#EBD5DA'
  border-hairline: '#E4E2DD'
  border-control: '#71717A'
  destructive: '#B91C1C'
  destructive-foreground: '#FFFFFF'
  ring: '#18181B'
  status-preorder-bg: '#FAF3E1'
  status-preorder: '#6E4F0E'
  status-unavail-bg: '#F1F0EE'
  status-unavail: '#52525B'
typography:
  # Appariement éditorial confirmé : Cormorant Garamond (Serif 600) + DM Sans (400/600/700).
  # Repli système : Georgia / "Iowan Old Style" et pile sans-serif native.
  # Base 1rem = 16px ; les classes CSS/Tailwind générées émettent toutes les tailles en rem.
  display-hero:
    fontFamily: 'Cormorant Garamond, Georgia, serif'
    fontSize: 28px
    fontWeight: '600'
    lineHeight: '1.14'
    letterSpacing: -0.015em
  display-hero-mobile:
    fontFamily: 'Cormorant Garamond, Georgia, serif'
    fontSize: 20px
    fontWeight: '600'
    lineHeight: '1.18'
    letterSpacing: -0.015em
  heading-section:
    fontFamily: 'Cormorant Garamond, Georgia, serif'
    fontSize: 20px
    fontWeight: '600'
    lineHeight: '1.25'
    letterSpacing: -0.01em
  heading-section-mobile:
    fontFamily: 'Cormorant Garamond, Georgia, serif'
    fontSize: 18px
    fontWeight: '600'
    lineHeight: '1.25'
    letterSpacing: -0.01em
  heading-card:
    fontFamily: 'Cormorant Garamond, Georgia, serif'
    fontSize: 15px
    fontWeight: '600'
    lineHeight: '1.25'
  heading-card-mobile:
    fontFamily: 'Cormorant Garamond, Georgia, serif'
    fontSize: 14px
    fontWeight: '600'
    lineHeight: '1.25'
  body:
    fontFamily: 'DM Sans, -apple-system, BlinkMacSystemFont, sans-serif'
    fontSize: 15px
    fontWeight: '400'
    lineHeight: '1.55'
  body-sm:
    fontFamily: 'DM Sans, -apple-system, BlinkMacSystemFont, sans-serif'
    fontSize: 13px
    fontWeight: '400'
    lineHeight: '1.45'
  label-ui:
    fontFamily: 'DM Sans, -apple-system, BlinkMacSystemFont, sans-serif'
    fontSize: 12px
    fontWeight: '600'
    lineHeight: '1.35'
    letterSpacing: 0.01em
  badge:
    fontFamily: 'DM Sans, -apple-system, BlinkMacSystemFont, sans-serif'
    fontSize: 12px
    fontWeight: '700'
    lineHeight: '1.25'
    letterSpacing: 0.01em
  micro-strip:
    fontFamily: 'DM Sans, -apple-system, BlinkMacSystemFont, sans-serif'
    fontSize: 12px
    fontWeight: '600'
    lineHeight: '1.30'
    letterSpacing: 0.01em
rounded:
  xs: 4px
  sm: 6px
  md: 8px
  lg: 12px
  xl: 14px
  full: 9999px
spacing:
  '1': 4px
  '2': 8px
  '3': 12px
  '4': 16px
  '5': 20px
  '6': 24px
  '8': 32px
  '12': 48px
  gutter-mobile: 8px
  gutter-desktop: 20px
  margin-mobile: 12px
  margin-desktop: 32px
  max-width-shop: 1200px
  max-width-checkout: 960px
  bottom-bar-height: 56px
  bottom-bar-clearance: 72px
components:
  bandeau-annonce:
    background: '{colors.blush-soft}'
    foreground: '{colors.blush-ink}'
    border: '{colors.blush-border}'
  barre-navigation-vitrine:
    background: '{colors.surface-base}'
    foreground: '{colors.ink-primary}'
    muted-foreground: '{colors.ink-secondary}'
    border: '{colors.border-hairline}'
    input-border: '{colors.border-control}'
    badge-background: '{colors.accent-gold}'
    badge-foreground: '{colors.accent-gold-ink}'
  barre-navigation-mobile-basse:
    background: '{colors.surface-base}'
    foreground: '{colors.ink-secondary}'
    active-foreground: '{colors.ink-primary}'
    active-accent: '{colors.accent-gold}'
    badge-background: '{colors.accent-gold}'
    badge-foreground: '{colors.accent-gold-ink}'
    border: '{colors.border-hairline}'
    height: '{spacing.bottom-bar-height}'
  pied-de-page:
    background: '{colors.ink-primary}'
    foreground: '{colors.surface-base}'
    muted-foreground: '{colors.border-hairline}'
    accent-border: '{colors.accent-foil}'
    border: '{colors.border-hairline}'
  barre-categories-pilules:
    background: '{colors.surface-base}'
    border: '{colors.border-control}'
    active-background: '{colors.ink-primary}'
    active-foreground: '{colors.surface-base}'
    radius: '{rounded.full}'
  banniere-hero:
    background: '{colors.ink-primary}'
    fallback-background: '{colors.surface-card}'
    foreground: '{colors.surface-base}'
    border: '{colors.border-hairline}'
    radius: '0px'
    cta-background: '{colors.accent-gold}'
    cta-foreground: '{colors.accent-gold-ink}'
    cta-alt-background: '{colors.surface-base}'
    cta-alt-foreground: '{colors.ink-primary}'
    cta-radius: '{rounded.full}'
  encarts-promotionnels:
    background: '{colors.surface-base}'
    card-background: '{colors.ink-primary}'
    foreground: '{colors.surface-base}'
    highlight-background: '{colors.blush-soft}'
    highlight-foreground: '{colors.blush-ink}'
    highlight-border: '{colors.blush-border}'
    border: '{colors.border-hairline}'
    radius: '{rounded.lg}'
  carte-produit:
    background: '{colors.surface-base}'
    thumb-background: '{colors.surface-card}'
    border: '{colors.border-hairline}'
    radius: '{rounded.lg}'
    cta-background: '{colors.accent-gold}'
    cta-foreground: '{colors.accent-gold-ink}'
    cta-radius: '{rounded.md}'
  bandeau-suivi-reassurance:
    tracking-background: '{colors.surface-base}'
    tracking-border: '{colors.border-hairline}'
    tracking-cta-border: '{colors.border-control}'
    tracking-cta-foreground: '{colors.ink-primary}'
    pillars-background: '{colors.surface-card}'
    pillars-accent: '{colors.blush-soft}'
    pillars-accent-ink: '{colors.blush-ink}'
    pillars-foil: '{colors.accent-foil}'
    foreground: '{colors.ink-primary}'
    muted-foreground: '{colors.ink-secondary}'
    border: '{colors.border-hairline}'
    radius: '{rounded.lg}'
  galerie-fiche-produit:
    background: '{colors.surface-base}'
    thumb-background: '{colors.surface-card}'
    delivery-card-background: '{colors.surface-card}'
    border: '{colors.border-hairline}'
    control-border: '{colors.border-control}'
    radius: '{rounded.lg}'
    cta-background: '{colors.accent-gold}'
    cta-foreground: '{colors.accent-gold-ink}'
    cta-radius: '{rounded.full}'
  bouton-favori-wishlist:
    background: '{colors.surface-base}'
    foreground: '{colors.ink-primary}'
    border: '{colors.border-control}'
    active-background: '{colors.blush-soft}'
    active-foreground: '{colors.blush-ink}'
    active-border: '{colors.blush-border}'
    radius: '{rounded.full}'
  section-avis-clients:
    background: '{colors.surface-base}'
    card-background: '{colors.surface-card}'
    border: '{colors.border-hairline}'
    control-border: '{colors.border-control}'
    star-active: '{colors.accent-gold}'
    star-muted: '{colors.border-control}'
    verified-background: '{colors.blush-soft}'
    verified-foreground: '{colors.blush-ink}'
    verified-border: '{colors.blush-border}'
    cta-background: '{colors.accent-gold}'
    cta-foreground: '{colors.accent-gold-ink}'
    radius: '{rounded.lg}'
  badge-etat-produit:
    instock-background: '{colors.surface-base}'
    instock-foreground: '{colors.ink-primary}'
    instock-border: '{colors.border-control}'
    preorder-background: '{colors.status-preorder-bg}'
    preorder-foreground: '{colors.status-preorder}'
    unavail-background: '{colors.status-unavail-bg}'
    unavail-foreground: '{colors.status-unavail}'
    soldout-background: '{colors.ink-primary}'
    soldout-foreground: '{colors.surface-base}'
    radius: '{rounded.sm}'
  tiroir-panier:
    background: '{colors.surface-base}'
    item-thumb-background: '{colors.surface-card}'
    border: '{colors.border-hairline}'
    input-border: '{colors.border-control}'
    count-background: '{colors.blush-soft}'
    count-foreground: '{colors.blush-ink}'
    preorder-background: '{colors.status-preorder-bg}'
    preorder-foreground: '{colors.status-preorder}'
    error: '{colors.destructive}'
    cta-background: '{colors.accent-gold}'
    cta-foreground: '{colors.accent-gold-ink}'
    cta-radius: '{rounded.full}'
  tunnel-checkout:
    background: '{colors.surface-base}'
    summary-background: '{colors.surface-card}'
    border: '{colors.border-hairline}'
    input-border: '{colors.border-control}'
    active-step-background: '{colors.accent-gold}'
    active-step-foreground: '{colors.accent-gold-ink}'
  selecteur-livraison:
    background: '{colors.surface-base}'
    selected-background: '{colors.surface-card}'
    selected-border: '{colors.accent-gold}'
    border: '{colors.border-control}'
    radius: '{rounded.lg}'
  module-paiement-cb:
    background: '{colors.surface-base}'
    border: '{colors.border-hairline}'
    input-border: '{colors.border-control}'
    notice-background: '{colors.status-preorder-bg}'
    notice-foreground: '{colors.status-preorder}'
    error: '{colors.destructive}'
    cta-background: '{colors.accent-gold}'
    cta-foreground: '{colors.accent-gold-ink}'
    cta-radius: '{rounded.full}'
  suivi-commande-facture:
    background: '{colors.surface-base}'
    card-background: '{colors.surface-card}'
    border: '{colors.border-hairline}'
    control-border: '{colors.border-control}'
    radius: '{rounded.lg}'
  formulaire-contact:
    background: '{colors.surface-card}'
    border: '{colors.border-hairline}'
    input-border: '{colors.border-control}'
    error: '{colors.destructive}'
    radius: '{rounded.lg}'
    cta-background: '{colors.accent-gold}'
    cta-foreground: '{colors.accent-gold-ink}'
    cta-radius: '{rounded.md}'
  barre-laterale-admin:
    background: '{colors.surface-card}'
    border: '{colors.border-hairline}'
    active-background: '{colors.blush-soft}'
    active-foreground: '{colors.blush-ink}'
  carte-kpi-admin:
    background: '{colors.surface-card}'
    border: '{colors.border-hairline}'
    radius: '{rounded.lg}'
  tableau-gestion-admin:
    background: '{colors.surface-base}'
    header-background: '{colors.surface-card}'
    border: '{colors.border-hairline}'
  editeur-contenu-admin:
    background: '{colors.surface-base}'
    input-border: '{colors.border-control}'
    preview-border: '{colors.accent-foil}'
    preview-banner-background: '{colors.status-preorder-bg}'
    preview-banner-foreground: '{colors.status-preorder}'
    cta-background: '{colors.accent-gold}'
    cta-foreground: '{colors.accent-gold-ink}'
    cta-radius: '{rounded.md}'
    radius: '{rounded.lg}'
  modale-admin:
    background: '{colors.surface-base}'
    border: '{colors.border-hairline}'
    destructive: '{colors.destructive}'
    destructive-foreground: '{colors.destructive-foreground}'
    radius: '{rounded.xl}'
  notification-toast:
    background: '{colors.surface-base}'
    border: '{colors.border-hairline}'
    error-background: '{colors.destructive}'
    error-foreground: '{colors.destructive-foreground}'
    radius: '{rounded.lg}'
---

# PARFUM DU CIEL — Design Spine

> `[ASSUMPTION]` Identité officielle confirmée : **PARFUM DU CIEL** (*Ministère des Femmes*, médaillon [imports/logo.jpeg](imports/logo.jpeg)). Les photographies finales et maquettes définitives des agendas et calendriers 2027 restent provisoires dans l'attente des visuels fournis par la créatrice.

## Brand & Style

La boutique **PARFUM DU CIEL** (*Ministère des Femmes*) met en scène des agendas et calendriers 2027 illustrés à la main, édités en séries limitées par une créatrice indépendante. Son emblème officiel [imports/logo.jpeg](imports/logo.jpeg) est un médaillon circulaire doré sur fond blanc (`#FFFFFF`, or `{colors.accent-gold}` `#7E5E16` / `{colors.accent-foil}` `#C5A049`) réunissant une fiole dorée, deux colombes blanches et un rosier fleuri aux pétales roses autour du titre « PARFUM du Ciel — MINISTÈRE DES FEMMES ».

La posture visuelle retenue est **Galerie Épure & Or Brossé + Rose poudré** (explorée dans [color-themes-1.html](.working/color-themes-1.html) et [directions-1.html](.working/directions-1.html)) alignée sur l'architecture vitrine de **`https://sheebytu.com/`** : un écrin blanc galerie lumineux (`#FFFFFF` dominant) qui laisse toute la respiration aux visuels papier, rythmé par un Hero carrousel plein écran (`1–3` slides), des cartes *Collections* `3:4` plein visuel, une grille produits `2`/`4` colonnes `3:4`, un bloc de suivi et de réassurance `3` piliers, une barre mobile basse à `5` onglets et un pied de page éditorial sombre sur `sm+`, tout en réservant l'or brossé à l'action et le rose poudré au bandeau d'annonce et aux accents doux.

Le système visuel associe **shadcn/ui + Tailwind CSS** (mode clair uniquement sur le canvas principal) à deux registres : la vitrine publique adopte une couche marque tactile et éditoriale (`Cormorant Garamond` `600`, titres suivis majuscules, grille `3:4`, transitions `180–220 ms`), tandis que les formulaires transactionnels et le back-office administrateur héritent directement de la rigueur et de l'accessibilité des composants standard `shadcn/ui`. En cas de conflit avec toute maquette ou exploration visuelle préalable, `DESIGN.md` et `EXPERIENCE.md` font foi (*spines-win-on-conflict*).

## Colors

La palette repose sur le **mode clair uniquement** afin de refléter le papier blanc et les finitions dorées du logo [imports/logo.jpeg](imports/logo.jpeg) (3 variations explorées dans [color-themes-1.html](.working/color-themes-1.html), avec sélection de *Galerie Épure & Or Brossé*). Aucun mode sombre global n'est spécifié en V1 ; seul le pied de page éditorial `pied-de-page` (`sm+`) et les voiles de lisibilité photo (`banniere-hero`, `encarts-promotionnels`) emploient l'encre profonde `{colors.ink-primary}` (`#18181B`) en arrière-plan pour ancrer le contraste blanc.

| Jeton | Valeur | Rôle strict | Ce qu'il ne fait jamais |
|---|---|---|---|
| `surface-base` | `#FFFFFF` | Toile de fond principale (vitrine, en-tête, barre basse mobile, modales, cartes produits, badge `En stock`), texte blanc sur `pied-de-page` (`#18181B`) et sur voiles Hero/Collections | Fond d'état indisponible |
| `surface-card` | `#FAF9F7` | Plinthe albâtre doux (vignettes produits, bandeau réassurance `3` piliers, 2 encarts livraison fiche produit, récapitulatif commande, formulaire contact, repli Hero sans image, back-office) | Texte sur fond blanc |
| `ink-primary` | `#18181B` | Texte principal, titres serif, prix, pilule catégorie active, badge `Épuisé`, fond du `pied-de-page` (`sm+`) et base des voiles sombres Hero/Collections | Décoration pure |
| `ink-secondary` | `#52525B` | Descriptions, métadonnées, prix barrés, étiquettes inactives de barre basse, étapes à venir du checkout | CTA principal |
| `accent-gold` | `#7E5E16` | Boutons d'action principaux (`Précommander`, `Ajouter au panier`, `Payer par CB`, CTA Hero), pastille compteur panier et indicateur actif de `barre-navigation-mobile-basse` | Fond de grande surface |
| `accent-gold-ink` | `#FFFFFF` | Texte sur boutons et pastilles `{colors.accent-gold}` | Hors contraste foncé |
| `accent-foil` | `#C5A049` | Filet décoratif `1 px` / `1.5 px` (cadre d'aperçu admin doublé d'un bandeau texte, filets subtils du `bandeau-suivi-reassurance` ou du `pied-de-page`) | Texte, icône informative seule ou CTA |
| `blush-soft` | `#FBF0F2` | Bandeau d'annonce haut de page, badge accent d'offre sur `encarts-promotionnels`, pastilles douces du `bandeau-suivi-reassurance`, compteur tiroir panier, navigation admin active | Fond de formulaire complet ou erreur |
| `blush-ink` | `#6B3541` | Texte sur `{colors.blush-soft}` | Texte sur fond sombre |
| `blush-border` | `#EBD5DA` | Bordure fine purement décorative des encarts teintés rose (`bandeau-annonce`, badge offre) | Séparateur de tableau admin ou bordure de contrôle interactif |
| `border-hairline` | `#E4E2DD` | Filet minéral `1 px` strictement décoratif (séparateurs, tableaux, en-tête, conteneurs de cartes à fond ou titre distinct) et liens/textes secondaires sur fond `{colors.ink-primary}` (`pied-de-page`) | Bordure d'un contrôle interactif sur fond clair (`Input`, `Select`, `Checkbox`, pilule/carte radio inactive) |
| `border-control` | `#71717A` | Bordure `1 px` des contrôles interactifs (`Input`, `Textarea`, `Select`, `Checkbox`, bouton outline `/suivi`, cartes `selecteur-livraison` non sélectionnées, pilules inactives, badge `En stock`) | Fond plein de texte long |
| `destructive` | `#B91C1C` | Erreurs de validation inline, bordures invalides, fond de toast d'erreur critique et boutons destructifs | Accent décoratif |
| `destructive-foreground` | `#FFFFFF` | Texte sur fond `{colors.destructive}` (boutons et toasts destructifs) | Texte sur fond clair |
| `ring` | `#18181B` | Anneau `focus-visible` clavier de tous les composants interactifs | Couleur de bordure passive au repos |
| `status-preorder-bg` | `#FAF3E1` | Fond du badge `Précommande`, note précommande panier/checkout et bandeau mode prévisualisation admin | État d'erreur |
| `status-preorder` | `#6E4F0E` | Encre du badge `Précommande`, fenêtre d'expédition estimée et texte bandeau prévisualisation admin | Corps de paragraphe long |
| `status-unavail-bg` | `#F1F0EE` | Fond du badge `Temporairement indisponible` et du CTA désactivé | Bouton actif |
| `status-unavail` | `#52525B` | Encre de l'état `Temporairement indisponible` et du bouton désactivé (sans atténuation d'opacité) | Liens cliquables |

**Mappage explicite vers `shadcn/ui` :**

| Jeton marque `PARFUM DU CIEL` | Variable / jeton `shadcn/ui` | Usage généré |
|---|---|---|
| `{colors.surface-base}` | `background` / `popover` | Fond principal des pages et menus flottants |
| `{colors.surface-card}` | `card` / `muted` | Fond des cartes récapitulatives, vignettes, piliers réassurance, encarts livraison et back-office |
| `{colors.ink-primary}` | `foreground` / `card-foreground` / `popover-foreground` | Encre principale sur fonds clairs (et fond sombre `pied-de-page` `sm+`) |
| `{colors.ink-secondary}` | `muted-foreground` | Libellés secondaires et métadonnées |
| `{colors.accent-gold}` | `primary` | Boutons d'action principaux et indicateurs actifs |
| `{colors.accent-gold-ink}` | `primary-foreground` | Texte sur boutons `primary` |
| `{colors.blush-soft}` | `accent` | Surbrillance douce (`barre-laterale-admin`, `bandeau-annonce`, compteurs) |
| `{colors.blush-ink}` | `accent-foreground` | Texte sur surface `accent` |
| `{colors.border-control}` | `input` | Bordures de champs `Input`, `Textarea`, `Select`, `Checkbox`, bouton outline `/suivi`, contrôles radio/pilules |
| `{colors.border-hairline}` | `border` | Filets séparateurs décoratifs et conteneurs de cartes |
| `{colors.destructive}` | `destructive` | Messages d'erreur, bordures invalides et actions destructives |
| `{colors.destructive-foreground}` | `destructive-foreground` | Texte sur surface `destructive` |
| `{colors.ring}` | `ring` | Anneau de focus clavier universel |

**Règles transverses focus et liens (WCAG 2.2 AA) :**
- **Focus clavier (`focus-visible`) :** règle obligatoire sur tous les contrôles interactifs clairs (y compris pilules `{colors.ink-primary}` et CTA `{colors.accent-gold}`) : `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#18181B] focus-visible:ring-offset-2 focus-visible:ring-offset-white`. Sur fond sombre (`pied-de-page` `#18181B`, `banniere-hero`, `encarts-promotionnels`), l'anneau `{colors.ring}` reste associé à un décalage blanc `2 px` (`ring-offset-white`) ou s'inverse en `focus-visible:ring-[#FFFFFF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#18181B]` (`17,72:1`).
- **Liens textuels en ligne (WCAG 1.4.1) :** `{colors.accent-gold}` (`#7E5E16`) face à `{colors.ink-primary}` (`#18181B`) n'offre qu'un contraste de `2,95:1` ; tout lien textuel en ligne (`/cgv`, `/mentions-legales`, `/faq`, `/a-propos`, mentions douane et liens dans `bandeau-annonce` ou `pied-de-page`) porte obligatoirement `underline underline-offset-4`.
- **État indisponible (`status-unavail`) :** neutraliser systématiquement `disabled:opacity-50` hérité de `shadcn Button` sur les boutons `Temporairement indisponible` et `Épuisé` afin de préserver intégralement le contraste `6,79:1`.

**Vérification contraste WCAG 2.2 AA (obligatoire enjeu grand public) :**

| Paire avant-plan / arrière-plan | Ratio mesuré | Niveau | Usage couvert |
|---|---|---|---|
| `{colors.ink-primary}` (`#18181B`) sur `{colors.surface-base}` (`#FFFFFF`) | `17,72:1` | AAA | Corps de page, titres, prix, badge `En stock`, CTA alternatif Hero, bouton outline `/suivi` |
| `{colors.surface-base}` (`#FFFFFF`) sur `{colors.ink-primary}` (`#18181B`) | `17,72:1` | AAA | Titres et en-têtes `pied-de-page` (`sm+`), badge `Épuisé` |
| `{colors.border-hairline}` (`#E4E2DD`) sur `{colors.ink-primary}` (`#18181B`) | `13,69:1` | AAA | Liens et informations secondaires `pied-de-page` (`sm+`) |
| `{colors.ink-primary}` (`#18181B`) sur `{colors.surface-card}` (`#FAF9F7`) | `16,84:1` | AAA | Titres réassurance & encarts livraison, récapitulatif commande, KPI |
| `{colors.ink-secondary}` (`#52525B`) sur `{colors.surface-base}` (`#FFFFFF`) | `7,73:1` | AAA | Sous-titres, métadonnées, prix barré, onglets inactifs barre basse, étapes à venir |
| `{colors.ink-secondary}` (`#52525B`) sur `{colors.surface-card}` (`#FAF9F7`) | `7,35:1` | AAA | Sous-titres réassurance, délais encarts livraison, consignes checkout |
| `{colors.surface-base}` (`#FFFFFF`) sur voile `rgba(24, 24, 27, 0.72)` (`banniere-hero`) | `≥ 6,99:1` | AA+ | Titre `display-hero` et sous-titre sur photographie Hero (pire cas blanc pur) |
| `{colors.surface-base}` (`#FFFFFF`) sur voile `rgba(24, 24, 27, 0.65)` (`encarts-promotionnels`) | `≥ 5,48:1` | AA+ | Libellés majuscules suivis sur cartes *Collections* `3:4` (pire cas blanc pur) |
| `{colors.accent-gold-ink}` (`#FFFFFF`) sur `{colors.accent-gold}` (`#7E5E16`) | `6,00:1` | AA+ | Tous boutons d'achat, CTA Hero et pastilles compteurs |
| `{colors.accent-gold}` (`#7E5E16`) sur `{colors.surface-base}` (`#FFFFFF`) | `6,00:1` | AA+ | Indicateur et icône active de `barre-navigation-mobile-basse` (doublés par graisse/trait actif) |
| `{colors.blush-ink}` (`#6B3541`) sur `{colors.blush-soft}` (`#FBF0F2`) | `8,53:1` | AAA | Bandeau annonce, pastille panier, accents réassurance, nav admin |
| `{colors.status-preorder}` (`#6E4F0E`) sur `{colors.status-preorder-bg}` (`#FAF3E1`) | `6,81:1` | AA+ | Badge/encart `Précommande` et bandeau prévisualisation admin |
| `{colors.status-unavail}` (`#52525B`) sur `{colors.status-unavail-bg}` (`#F1F0EE`) | `6,79:1` | AA+ | Badge `Temporairement indisponible` et bouton bloqué |
| `{colors.destructive}` (`#B91C1C`) sur `{colors.surface-base}` (`#FFFFFF`) | `6,47:1` | AA+ | Erreurs de formulaire et alertes inline sur fond blanc |
| `{colors.destructive}` (`#B91C1C`) sur `{colors.surface-card}` (`#FAF9F7`) | `6,15:1` | AA+ | Erreurs de validation sur formulaires fond albâtre |
| `{colors.destructive-foreground}` (`#FFFFFF`) sur `{colors.destructive}` (`#B91C1C`) | `6,47:1` | AA+ | Toasts d'erreur et boutons de confirmation destructive |
| `{colors.border-control}` (`#71717A`) sur `{colors.surface-base}` (`#FFFFFF`) | `4,83:1` | AA+ (UI ≥ 3:1) | Bordures `Input`, `Select`, `Checkbox`, bouton outline `/suivi`, pilules/cartes inactives, badge `En stock` |
| `{colors.border-control}` (`#71717A`) sur `{colors.surface-card}` (`#FAF9F7`) | `4,59:1` | AA+ (UI ≥ 3:1) | Bordures contrôles dans formulaires et récapitulatifs |
| `{colors.ring}` (`#18181B`) sur `{colors.surface-base}` (`#FFFFFF`) | `17,72:1` | AAA (UI ≥ 3:1) | Anneau `focus-visible` avec décalage blanc `2 px` |

## Typography

La couche éditoriale **PARFUM DU CIEL** associe un **serif raffiné de graisse `600`** (**`Cormorant Garamond`**) pour les titres éditoriaux, le logotype `PARFUM DU CIEL` et les noms de produits à un **sans-serif géométrique lisible** (**`DM Sans`**, graisses `400`/`600`/`700`, ou pile sans-serif `shadcn` en secours) pour la navigation, les libellés suivis des collections, les prix, les formulaires et le back-office administrateur. **Équivalence `rem` :** base `1rem = 16px` ; toutes les classes CSS/Tailwind sont émises en `rem` pour respecter les réglages de zoom texte du navigateur et de l'OS.

| Rôle (`typography.*`) | Famille | Taille desktop / mobile (`rem`) | Graisse | Interlignage | Usage |
|---|---|---|---|---|---|
| `display-hero` / `display-hero-mobile` | `Cormorant Garamond` | `28px` (`1.75rem`) / `20px` (`1.25rem`) | `600` | `1.14` / `1.18` | Titre principal des slides de la `banniere-hero` et titre `<h1>` fiche produit |
| `heading-section` / `heading-section-mobile` | `Cormorant Garamond` | `20px` (`1.25rem`) / `18px` (`1.125rem`) | `600` | `1.25` | Titres de sections vitrine (*Collections*, *Créations*, *Suivi*), pages fixes et `<h1>` admin |
| `heading-card` / `heading-card-mobile` | `Cormorant Garamond` | `15px` (`0.9375rem`) / `14px` (`0.875rem`) | `600` | `1.25` | Noms de produits (`carte-produit`, panier, recommandations) |
| `body` | `DM Sans` | `15px` (`0.9375rem`) | `400` | `1.55` | Descriptions produits, pages informatives, formulaires |
| `body-sm` | `DM Sans` | `13px` (`0.8125rem`) | `400` | `1.45` | Sous-titres Hero, notes livraison/douane, encarts livraison fiche produit, tableau admin, `pied-de-page` |
| `label-ui` | `DM Sans` | `12px` (`0.75rem`) | `600` | `1.35` | Pilules catégories, libellés majuscules suivis des cartes *Collections*, CTA cartes, labels champs |
| `badge` | `DM Sans` | `12px` (`0.75rem`) | `700` | `1.25` | Badges d'état stock/précommande, compteur articles (jamais `< 12px`) |
| `micro-strip` | `DM Sans` | `12px` (`0.75rem`) | `600` | `1.30` | Bandeau d'annonce haut de page et libellés de `barre-navigation-mobile-basse` (jamais `10px` ni `11px`) |

**Règle numérique :** tous les prix, remises, totaux panier, frais de livraison, compteurs de stock/quota et fenêtres horodatées de réservation TTL (`jusqu'à [HH:MM]`) utilisent `font-variant-numeric: tabular-nums` pour éviter tout décalage lors des recalculs en direct (aucun compte à rebours anxiogène seconde par seconde).

## Layout & Spacing

L'échelle d'espacement suit la base `4 px` de Tailwind (`{spacing.1}` à `{spacing.12}`). L'architecture alignée sur `sheebytu.com` privilégie une ouverture éditoriale respirante (`banniere-hero` carrousel pleine largeur sous l'en-tête collant), suivie des cartes *Collections* `3:4`, des pilules de catégories, de la grille catalogue `3:4`, du bloc `Suivre ma commande` et du bandeau réassurance `3` piliers avant le `pied-de-page` sombre (`sm+`).

- **Vitrine mobile (`< 640 px`) :** marge latérale `{spacing.margin-mobile}`, gouttière `{spacing.gutter-mobile}`, `banniere-hero` pleine largeur (`min-height: 70vh`), grille *Collections* et grille produits en `2` colonnes (`grid-cols-2`, `aspect-[3/4]`), et barre basse fixe `barre-navigation-mobile-basse` (`{spacing.bottom-bar-height}`, `56 px`, `sm:hidden`).
- **Vitrine tablette (`640–1023 px`) :** conteneur centré `{spacing.max-width-shop}`, marge latérale `{spacing.margin-desktop}`, gouttière `{spacing.4}`, `banniere-hero` `80–90vh`, `encarts-promotionnels` `grid-cols-2 md:grid-cols-3` (`3` cartes par défaut sur une rangée `md+`), grille produits `2` colonnes (`sm`) puis `4` colonnes dès `768 px` (`grid-cols-2 md:grid-cols-4`), `pied-de-page` sombre `3` colonnes + colonne marque.
- **Vitrine desktop (`≥ 1024 px`) :** conteneur centré `{spacing.max-width-shop}`, marge latérale `{spacing.margin-desktop}`, gouttière `{spacing.gutter-desktop}`, `banniere-hero` `80–90vh`, grille produits `4` colonnes (`md:grid-cols-4`, `aspect-[3/4]`), `pied-de-page` sombre complet.
- **Tunnel checkout :** conteneur `{spacing.max-width-checkout}`, colonne unique guidée sur mobile et `2` colonnes (`60 %` formulaire / `40 %` récapitulatif sticky) sur `lg+`. `barre-navigation-mobile-basse` omise sur `/commande`.
- **Back-office admin :** mise en page `shadcn` avec barre latérale fixe (`240 px`) sur `lg+` et tiroir `Sheet` sur `< lg`, marges `{spacing.6}`. `barre-navigation-mobile-basse` omise sur `/admin/*`.
- **Dégagement du focus sous en-têtes et barre basse fixes (WCAG 2.4.11) :** `scroll-padding-top: 104px` sur la vitrine publique (couvrant `bandeau-annonce` `>= 44 px` + `barre-navigation-vitrine` collante `56 px`) et `scroll-padding-top: 64px` sur le tunnel checkout ; sur vitrine mobile `< 640 px` (hors `/commande` et `/admin/*`), le contenu principal porte `padding-bottom: {spacing.bottom-bar-clearance}` (`72 px` + `env(safe-area-inset-bottom)`) et `scroll-padding-bottom: {spacing.bottom-bar-clearance}` (`72 px`) afin que `barre-navigation-mobile-basse` ne masque jamais un élément focalisé.

## Elevation & Depth

La hiérarchie visuelle repose sur l'**étagement tonal** (`{colors.surface-base}` `#FFFFFF`, `{colors.surface-card}` `#FAF9F7` et ancrage sombre `{colors.ink-primary}` `#18181B` en `pied-de-page` `sm+`) ainsi que sur des **filets minéraux `1 px`** (`{colors.border-hairline}` `#E4E2DD`) plutôt que sur des ombres lourdes.

- **Cartes et encarts :** ombre ambiante minimale `0 1px 2px rgba(24, 24, 27, 0.04)` héritée de la variation *Galerie Épure*, renforcée uniquement par bordure `1 px` `{colors.border-hairline}`.
- **Voiles de lisibilité photo :** dégradé linéaire bas sombre sur `banniere-hero` (`linear-gradient(to top, rgba(24, 24, 27, 0.72), transparent)`) et sur `encarts-promotionnels` (`linear-gradient(to top, rgba(24, 24, 27, 0.65), transparent)`) garantissant le contraste AA du texte blanc sans altérer la luminosité de la photographie au-dessus.
- **Barre mobile basse (`barre-navigation-mobile-basse`) :** bordure supérieure `1 px` `{colors.border-hairline}` et ombre discrète `0 -2px 10px rgba(24, 24, 27, 0.06)`.
- **Tiroir panier et modales (`Sheet` / `Dialog`) :** séparation par voile sombre léger (`rgba(24, 24, 27, 0.35)`) et ombre latérale `-8px 0 24px rgba(24, 24, 27, 0.14)`.
- **Mouvement :** transitions tactiles vives **`180–220 ms` (`ease-out`)** sur les pilules, le zoom `scale-105` des `encarts-promotionnels`, le fondu enchaîné vers la photo alternative au survol desktop de `carte-produit`, le défilement du carrousel `banniere-hero`, l'ouverture du champ recherche, le tiroir panier et le retour de pression des boutons. Sous `@media (prefers-reduced-motion: reduce)` : neutraliser **à la fois** transitions et animations `@keyframes` (`transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; animation-iteration-count: 1 !important`), annuler `scale-105` sur `encarts-promotionnels`, annuler le fondu d'image alternative sur `carte-produit` (commutation ou image principale fixe), stopper toute avance automatique du carrousel `banniere-hero`, figer le pulse `Skeleton` et les glissements `Sheet`/`Dialog`/`Toast`, et remplacer le spinner rotatif PSP (`animate-spin`) par un indicateur textuel statique (`Réservation en cours…`).

## Shapes

La boutique **PARFUM DU CIEL** adoucit l'architecture minérale de la galerie par une gradation cohérente d'arrondis :

- **`0 px` :** bordures pleine largeur du `bandeau-annonce`, de la `banniere-hero` bord à bord et du `pied-de-page`.
- **`{rounded.xs}` (`4 px`) :** champs de saisie admin standard et cases à cocher `shadcn`.
- **`{rounded.sm}` (`6 px`) :** badges d'état produit (`badge-etat-produit`) posés sur les vignettes et déclinaison compacte éventuelle des cartes *Collections*.
- **`{rounded.md}` (`8 px`) :** boutons de cartes produits (`carte-produit`), CTA des formulaires `shadcn` (`formulaire-contact`, `editeur-contenu-admin`), champs et bouton d'application de code promo.
- **`{rounded.lg}` (`12 px`) :** cartes produits (`carte-produit`), cartes *Collections* `3:4` (`encarts-promotionnels`), blocs `bandeau-suivi-reassurance`, galerie et encarts livraison fiche produit (`galerie-fiche-produit`), cartes de choix de livraison, cartes KPI et formulaires.
- **`{rounded.xl}` (`14 px`) :** angle supérieur gauche du tiroir panier mobile (`14px 0 0 0`) et modales `Dialog`.
- **`{rounded.full}` (`9999 px`) :** médaillon du logo [imports/logo.jpeg](imports/logo.jpeg), pilules de catégories, boutons d'action principaux de vitrine et de conversion (`banniere-hero`, `galerie-fiche-produit`, `tiroir-panier`, `module-paiement-cb`) et pastilles de compteurs.

## Components

### Composants `shadcn/ui` hérités sans surcharge structurelle

Les primitives suivantes héritent des styles `shadcn/ui` avec le mappage de jetons couleurs et la règle `focus-visible` définis dans `## Colors` :

- `Button` (variante `primary` en `{rounded.full}` pour la conversion vitrine/tunnel et `{rounded.md}` pour les cartes et formulaires — voir `## Shapes` — ; variantes `outline` bordée `{colors.border-control}`, `ghost`, `destructive` sans `disabled:opacity-50` sur les boutons `status-unavail`), `Card`, `Dialog`, `Sheet` (tiroir plein-hauteur), `Input`, `Textarea`, `Checkbox`, `RadioGroup`, `Select`, `Switch`, `Table`, `Tabs`, `Popover`, `Toast`, `Skeleton` (`{colors.surface-card}`).

### Spécifications visuelles des composants nommés (couche marque et composés)

Références visuelles historiques issues de la phase d'exploration préalable (maquettes autonomes conservées pour référence de flux ; **en cas de divergence visuelle ou de nom de marque, `DESIGN.md` et `EXPERIENCE.md` priment pour le rendu cible *PARFUM DU CIEL* aligné `sheebytu.com`**) :
- [mockups/key-accueil-mobile.html](mockups/key-accueil-mobile.html) — illustre l'assemblage des primitives vitrine d'origine (`bandeau-annonce`, `barre-navigation-vitrine`, `barre-categories-pilules`, `carte-produit` et `tiroir-panier`) désormais étendu au Hero plein écran, aux cartes *Collections* `3:4`, au `bandeau-suivi-reassurance` et à `barre-navigation-mobile-basse`.
- [mockups/key-fiche-produit.html](mockups/key-fiche-produit.html) — illustre `galerie-fiche-produit` et `badge-etat-produit` (états `Précommande` et `Temporairement indisponible`).
- [mockups/key-checkout.html](mockups/key-checkout.html) — illustre `tunnel-checkout`, `selecteur-livraison`, `module-paiement-cb` et leurs variantes d'erreur (`{colors.destructive}`).
- [mockups/key-admin-dashboard.html](mockups/key-admin-dashboard.html) — illustre le back-office `shadcn/ui` desktop (`barre-laterale-admin`, `carte-kpi-admin`, `tableau-gestion-admin`).

| Composant (nom canonique) | Anatomie & apparence | Couleurs & jetons | Forme & dimensions | États visuels |
|---|---|---|---|---|
| `bandeau-annonce` | Bandeau pleine largeur souple (`flex-wrap`, retour à la ligne autorisé au zoom `200 %`), texte centré et lien `underline underline-offset-4` | Fond `{colors.blush-soft}`, texte `{colors.blush-ink}`, bordure basse `{colors.blush-border}`, typo `{typography.micro-strip}` | Bords droits `0 px`, `min-height: 44px` dès qu'il est cliquable, padding `{spacing.2}` `{spacing.3}` | Actif dans sa fenêtre de dates ; masqué (`display: none`) sinon |
| `barre-navigation-vitrine` | En-tête collant (`sticky top-0`) : sur **desktop (`sm+`)**, gauche = médaillon circulaire [imports/logo.jpeg](imports/logo.jpeg) + mot-symbole serif majuscule espacé `PARFUM DU CIEL` + liens horizontaux (`Collections`, `À propos`, `FAQ`, `Suivi commande`, `Contact`) ; droite = icône Loupe (champ `Input` dépliable), icône Cœur `Favoris` (`/favoris` avec pastille compteur optionnelle), icône Compte, icône Sac Panier avec pastille compteur. Sur **mobile (`< 640 px`)**, gauche = bouton Menu burger (`Sheet` regroupant `/favoris`, `/compte`, collections et pages fixes), centre = logo [imports/logo.jpeg](imports/logo.jpeg) + `PARFUM DU CIEL`, droite = icône Loupe + icône Panier | Fond `{colors.surface-base}`, texte/icônes `{colors.ink-primary}`, liens secondaires `{colors.ink-secondary}`, bordure basse `{colors.border-hairline}`, champ recherche bordé `{colors.border-control}`, pastille `{colors.accent-gold}` / `{colors.accent-gold-ink}` | Hauteur `56 px`, cibles tactiles `>= 44×44 px`, médaillon logo `{rounded.full}` (`32–36 px`) ; sur `< 640 px`, champ recherche déplié en barre pleine largeur sous l'en-tête (`320 px` compatible) | Recherche fermée (icône) → ouverte (champ `Input` + bouton Fermer `>= 44×44 px`) ; pastilles favoris/panier masquées si `0` |
| `barre-navigation-mobile-basse` | Barre de navigation fixe en bas d'écran mobile (`< 640 px`, `sm:hidden`) à `5` onglets égaux (`grid-cols-5`) : `Accueil`, `Boutique`, `Suivi`, `Panier` (avec pastille compteur), `Menu`/`Compte` ; masquée dès `≥ 640 px` et absente sur `/commande` & `/admin/*` | Fond `{colors.surface-base}`, bordure haute `{colors.border-hairline}`, onglets inactifs `{colors.ink-secondary}`, actif en `{colors.accent-gold}` / `{colors.ink-primary}` + trait indicateur haut `2 px` `{colors.accent-gold}`, pastille `{colors.accent-gold}` / `{colors.accent-gold-ink}`, typo `{typography.micro-strip}` (`12px` strict, jamais `10px`) | Hauteur `{spacing.bottom-bar-height}` (`56 px` + `env(safe-area-inset-bottom)`), chaque onglet `>= 44×44 px` | Actif (`aria-current="page"`, gras + indicateur doré `{colors.accent-gold}`), inactif, pastille panier masquée si `0` |
| `pied-de-page` | Pied de page éditorial structuré affiché sur `sm+` (`>= 640 px`) : bloc identité gauche (`PARFUM DU CIEL` · *Ministère des Femmes*, rappel `art. 293 B du CGI`, lien Instagram) + **3 colonnes** (`Boutique` [Accueil, Agendas 2027, Calendriers 2027, Collections, Favoris `/favoris`], `Informations` [5 pages fixes `/a-propos`, `/faq`, `/contact`, `/cgv`, `/mentions-legales` + `/suivi` + cookies/médiateur], `Livraison` [Retrait Toulouse 0 €, France, La Réunion DROM, International + email support]). Sur `< 640 px`, l'ensemble de ces liens légaux et d'information est repris dans le tiroir `Menu` (`Sheet`) pour rester accessible sur tout écran | Fond `{colors.ink-primary}` (`#18181B`), titres/marque `{colors.surface-base}` (`#FFFFFF`), liens et textes `{colors.border-hairline}` (`#E4E2DD`, `13,69:1` AAA) avec `underline underline-offset-4` sur liens en ligne, filets `{colors.accent-foil}` / `{colors.border-hairline}`, typo `{typography.body-sm}` | Bords droits `0 px`, marges `{spacing.margin-desktop}`, cibles liens `min-height: 44px` | Présent sur `sm+` sur toutes les pages publiques vitrine (absent ou minimal sur `/commande` ; intégralité des liens légaux garantie sur mobile dans `Menu` `Sheet`) |
| `barre-categories-pilules` | Rangée de pilules espacées de `{spacing.2}` (`flex-wrap` sur `md+`, défilement horizontal avec boutons Précédent/Suivant `>= 44×44 px` en débordement mobile) | Pilule inactive `{colors.surface-base}` + bord `{colors.border-control}` + texte `{colors.ink-secondary}` ; active `{colors.ink-primary}` + texte `{colors.surface-base}` | `{rounded.full}`, `min-height: 44px`, padding `10 px 16 px`, typo `{typography.label-ui}` | Repos, survol avec bord `{colors.ink-primary}`, active inversée, `focus-visible` ring + offset blanc `2 px` |
| `banniere-hero` | Carrousel éditorial plein écran bord à bord (`1–3` slides planifiables en admin) : visuel plein cadre desktop/mobile, voile sombre dégradé en bas pour lisibilité, titre `display-hero` / `display-hero-mobile`, sous-titre optionnel, CTA unique, points indicateurs et flèches Précédent/Suivant (`>= 44×44 px`) | Voile bas `linear-gradient(to top, rgba(24, 24, 27, 0.72), transparent)`, texte `#FFFFFF` (`>= 6,99:1` AA+), CTA solide `{colors.accent-gold}` / `{colors.accent-gold-ink}` (`6,00:1`) ou alternatif `{colors.surface-base}` / `{colors.ink-primary}` (`17,72:1`) ; repli éditorial `{colors.surface-card}` / `{colors.ink-primary}` si aucune image active | Pleine largeur `0 px` de rayon, `min-height: 70vh` mobile / `80–90vh` desktop, CTA `{rounded.full}` (`min-height: 44px`), contrôles carrousel `>= 44×44 px` | Slide actif (`1–3`), transition coupée sous `prefers-reduced-motion`, repli éditorial si aucune campagne planifiée |
| `encarts-promotionnels` | Section *Collections* en grille de `2` à `4` cartes photo plein visuel (`3` par défaut en `grid-cols-2 md:grid-cols-3`) ratio `aspect-[3/4]`, voile sombre dégradé bas et libellé collection majuscule suivi en blanc `#FFFFFF` (pastille `{colors.blush-soft}` optionnelle sur offre) | Fond photo `{colors.ink-primary}`, voile `linear-gradient(to top, rgba(24, 24, 27, 0.65), transparent)`, libellé `{colors.surface-base}` (`#FFFFFF`, `>= 5,48:1`), badge offre `{colors.blush-soft}` / `{colors.blush-ink}` bordé `{colors.blush-border}`, typo `{typography.label-ui}` majuscule | `{rounded.lg}` (ou `{rounded.sm}`), ratio `3:4`, cible carte entière `>= 44×44 px` | Survol/focus : zoom discret `scale-105` (`200 ms`, annulé sous `prefers-reduced-motion`) |
| `carte-produit` | Carte en grille `grid-cols-2 md:grid-cols-4` : visuel `aspect-[3/4]` sur plinthe `{colors.surface-card}` (avec photo alternative en fondu au survol desktop), `badge-etat-produit` en haut à gauche, `bouton-favori-wishlist` autonome en haut à droite (`44×44 px`), titre-lien serif `{typography.heading-card}` (`15px` desktop) / `{typography.heading-card-mobile}` (`14px` mobile), note moyenne compacte éventuelle, prix `tabular-nums` (+ prix barré éventuel), CTA pleine largeur toujours visible | Fond `{colors.surface-base}`, bord `{colors.border-hairline}`, prix `{colors.ink-primary}`, prix barré `{colors.ink-secondary}`, CTA `{colors.accent-gold}` / `{colors.accent-gold-ink}` | `{rounded.lg}`, image `3:4`, padding `{spacing.2}`, CTA `{rounded.md}` (`min-height: 44px`, jamais limité au survol) | Disponible (`Précommander`/`Ajouter`), favori actif/inactif, survol desktop (image alternative `200 ms`, annulée si `prefers-reduced-motion`), `Temporairement indisponible` / `Épuisé` (`{colors.status-unavail-bg}` / `{colors.status-unavail}` sans `disabled:opacity-50` + image `opacity: 0.7`) |
| `bandeau-suivi-reassurance` | Bloc double sous la grille produits de `Accueil` : **(a)** encart sobre `Suivre ma commande` (titre, brève explication, bouton `outline` vers `/suivi`) ; **(b)** bandeau pleine largeur à **3 piliers** en colonnes égales (`sm:grid-cols-3`, empilé `< 640 px`) : *Créations 2027 Illustrées à la Main*, *France & Retrait Atelier Toulouse*, *La Réunion & International* | Encart suivi : fond `{colors.surface-base}`, bord `{colors.border-hairline}`, bouton `outline` bord `{colors.border-control}` + texte `{colors.ink-primary}` ; bandeau 3 piliers : fond `{colors.surface-card}`, icônes/pastilles `{colors.blush-soft}` / `{colors.blush-ink}` et filets `{colors.accent-foil}`, texte `{colors.ink-primary}` / `{colors.ink-secondary}` | Encart suivi `{rounded.lg}` padding `{spacing.5}`, bouton `min-height: 44px` ; bandeau réassurance pleine largeur padding `{spacing.6}` | Repos, `focus-visible` sur bouton `/suivi` |
| `galerie-fiche-produit` | Mise en page fiche `2` colonnes (`lg+`) : gauche = galerie photos `aspect-[3/4]` avec vignettes/flèches `>= 44×44 px` ; droite = `<h1>` Serif + `bouton-favori-wishlist`, `badge-etat-produit`, résumé étoiles vers `section-avis-clients`, prix `tabular-nums` + mention `art. 293 B du CGI`, description, poids/format indicatif, sélecteur `− / Qté / +`, CTA pleine largeur `{colors.accent-gold}`, et **2 encarts compacts côte à côte** (`France & Retrait Toulouse` \| `La Réunion & International`), suivis de `section-avis-clients` pleine largeur | Fond `{colors.surface-base}`, cadre photos et **2 encarts livraison** `{colors.surface-card}` + bord `{colors.border-hairline}`, contrôles galerie/quantité bordés `{colors.border-control}`, CTA `{colors.accent-gold}` / `{colors.accent-gold-ink}` | `{rounded.lg}`, ratio galerie `3:4`, contrôles `min-width/height: 44px`, CTA `{rounded.full}` (`min-height: 44px`) | Photo active bordée `{colors.ink-primary}`, favori actif/inactif, quantité bornée à `disponible_vente`, état `Temporairement indisponible` / `Épuisé` sans `opacity-50` |
| `bouton-favori-wishlist` | Bouton à bascule autonome (`<button aria-pressed>`) avec icône Cœur (`lucide-react`), posé sur fond circulaire clair en haut à droite de `carte-produit` et à côté du titre sur `galerie-fiche-produit`, sans jamais être imbriqué dans un lien `<a>` | Inactif : fond `{colors.surface-base}`, bord `{colors.border-control}`, icône `{colors.ink-primary}` ; Actif : fond `{colors.blush-soft}`, icône pleine `{colors.blush-ink}` (`8,53:1` AAA), bord `{colors.blush-border}` | `{rounded.full}`, zone tactile stricte `>= 44×44 px` | Inactif (`aria-pressed="false"`), favori enregistré (`aria-pressed="true"`), `focus-visible` ring + offset blanc `2 px` |
| `section-avis-clients` | Section éditoriale en bas de `Fiche produit` (`/produits/[slug]`) : bandeau synthèse (note moyenne `tabular-nums`, étoiles `1–5`, total avis), bouton/formulaire de dépôt (`RadioGroup` étoiles `1–5`, commentaire texte brut, soumission modérée) et cartes d'avis approuvés paginées avec badge *Achat vérifié* | Fond `{colors.surface-base}`, cartes & formulaire `{colors.surface-card}`, bord `{colors.border-hairline}`, champs `{colors.border-control}`, étoiles pleines `{colors.accent-gold}` (`6,00:1`, jamais or clair décoratif `{colors.accent-foil}`), badge `{colors.blush-soft}` / `{colors.blush-ink}`, bouton `{colors.accent-gold}` / `{colors.accent-gold-ink}` | `{rounded.lg}`, padding `{spacing.4}`, contrôles étoiles & boutons `>= 44×44 px` | Aucun avis (état sobre), avis publiés paginés, soumission enregistrée en attente de modération |
| `badge-etat-produit` | Pastille compacte autorisant le retour à la ligne (`white-space: normal`, jamais d'ellipse sur la date de précommande) | `En stock` : `{colors.surface-base}` / `{colors.ink-primary}` + bord `1 px` `{colors.border-control}` ; `Précommande` : `{colors.status-preorder-bg}` / `{colors.status-preorder}` ; `Temporairement indisponible` : `{colors.status-unavail-bg}` / `{colors.status-unavail}` ; `Épuisé` : `{colors.ink-primary}` / `{colors.surface-base}` | `{rounded.sm}`, typo `{typography.badge}`, padding `4 px 8 px` | 4 états mutuellement exclusifs ; ne jamais reposer sur la couleur seule (libellé textuel complet) |
| `tiroir-panier` | Panneau latéral droit (`shadcn Sheet`) : en-tête titre + pilule compteur `{colors.blush-soft}`, notice de non-réservation stock, liste articles (`56×75 px` `3:4`, boutons `+/-` et `Supprimer`), code promo (`Input` + `Appliquer`), récapitulatif `tabular-nums` (`art. 293 B du CGI`), note précommande, CTA plein | Fond `{colors.surface-base}`, miniature `{colors.surface-card}`, bordure champ `{colors.border-control}`, erreur `{colors.destructive}`, note précommande `{colors.status-preorder-bg}` / `{colors.status-preorder}`, CTA `{colors.accent-gold}` / `{colors.accent-gold-ink}` | `{rounded.xl}` angle supérieur gauche mobile (`14px 0 0 0`), boutons `+/-`/`Supprimer` `min-width/height: 44px`, CTA `{rounded.full}` (`min-height: 44px`) | Vide, actif, code promo valide/erreur `{colors.destructive}`, avertissement précommande visible si >= 1 article précommandé |
| `tunnel-checkout` | En-tête minimal sans distraction + indicateur `3` étapes (`1. Coordonnées`, `2. Livraison`, `3. Paiement`) + formulaire gauche (facturation distincte de la livraison) / récapitulatif droite (`lg+`) ou accordéon haut (mobile) | Fond `{colors.surface-base}`, récapitulatif `{colors.surface-card}` + bord `{colors.border-hairline}`, champs `{colors.border-control}`, pastille active `{colors.accent-gold}` / `{colors.accent-gold-ink}`, étapes à venir texte `{colors.ink-secondary}` + bord `{colors.border-control}` | Conteneur `{spacing.max-width-checkout}`, espacement `{spacing.6}`, `scroll-padding-top: 64px` | Étape complétée (coche), active (`{colors.accent-gold}` + `aria-current="step"`), à venir (`{colors.ink-secondary}`) |
| `selecteur-livraison` | Cartes radio `shadcn RadioGroup` : `Retrait Toulouse (0,00 €)` + options actives (`France` Standard/Express/`Point Relais`/`franco de port`, `La Réunion DROM`, `International`) avec prix `tabular-nums`, délai et notice douane/octroi de mer | Carte inactive `{colors.surface-base}` + bord `{colors.border-control}` ; sélectionnée `{colors.surface-card}` + bord `1.5 px` `{colors.accent-gold}` | `{rounded.lg}`, padding `{spacing.4}`, cible entière cliquable (`min-height: 44px`) | Option disponible, sélectionnée (affiche zone/consignes Toulouse ou mention douane), destination inéligible (option absente + message `aria-live="polite"`) |
| `module-paiement-cb` | Conteneur `iframe/SDK` PSP SAQ A (`title` obligatoire, Apple/Google Pay), bandeau TTL calme horodaté (`jusqu'à [HH:MM]`), récapitulatif final + encart débit immédiat précommande si applicable, `Checkbox` CGV non pré-cochée avec lien `/cgv` isolé (`underline`), CTA `Payer [XX,XX €] (commande avec obligation de paiement)` | Conteneur `{colors.surface-base}` + bord `{colors.border-hairline}`, contrôles `{colors.border-control}`, bandeau TTL/précommande `{colors.status-preorder-bg}` / `{colors.status-preorder}`, erreur CGV/PSP `{colors.destructive}`, CTA `{colors.accent-gold}` / `{colors.accent-gold-ink}` | `{rounded.lg}`, enveloppe tactile `Checkbox` `>= 44×44 px` et lien `/cgv` isolé `min-height: 44px`, CTA `{rounded.full}` (`min-height: 44px`) | Prêt (SDK monté, paiement bloqué sans CGV), erreur CGV, réservation TTL (statut calme sans `animate-spin` sous `prefers-reduced-motion`), 3DS2 challenge, échec/expiré/timeout `25 s` |
| `suivi-commande-facture` | Vue double accès : formulaire public sur `/suivi` (`n° de commande` + `email ou code postal` de vérification) ET consultation directe `/suivi/[token]`, en-tête statut (`Confirmée`, `En attente d'arrivage`, `Prête au retrait`, `Expédiée`, `Annulée`), frise d'état, consignes Toulouse, téléchargement facture PDF (`art. 293 B du CGI`), panneau compte client et actions RGPD | Fond `{colors.surface-base}`, bloc résumé `{colors.surface-card}` + bord `{colors.border-hairline}`, champs/contrôles `{colors.border-control}`, erreurs `{colors.destructive}`, CTA `{colors.accent-gold}` / `{colors.accent-gold-ink}`, liens `underline underline-offset-4` | `{rounded.lg}`, padding `{spacing.5}`, boutons/liens `min-height: 44px`, prix `tabular-nums` | Formulaire `/suivi` masqué puis déverrouillé, suivi `/suivi/[token]`, client authentifié, lien expiré/introuvable (réponse neutre anti-énumération) |
| `formulaire-contact` | Formulaire intégré `shadcn` sur `/contact` (objet dont *« Demande RGPD (export / effacement) »*, nom, email, n° commande optionnel, message, bouton envoi) + coordonnées créatrice en regard | Fond `{colors.surface-card}`, champs `{colors.surface-base}` + bord `{colors.border-control}`, erreurs `{colors.destructive}`, CTA `{colors.accent-gold}` / `{colors.accent-gold-ink}` | `{rounded.lg}`, padding `{spacing.5}`, CTA `{rounded.md}` (`min-height: 44px`) | Saisie, erreur champ, erreur réseau, envoi en cours, confirmation envoyée |
| `barre-laterale-admin` | Navigation verticale `shadcn` (`240 px` desktop `lg+`, `Sheet` sur `< lg`) : Tableau de bord, Produits & Stocks, Promotions, Commandes & Précommandes, Avis clients, Clients & RGPD, Bannières & Pages, Livraison & Paramètres | Fond `{colors.surface-card}`, bordure droite `{colors.border-hairline}`, lien actif `{colors.blush-soft}` / `{colors.blush-ink}` | Liens `{rounded.md}`, `min-height: 44px` sur desktop comme dans le `Sheet` mobile | Repos, survol, actif, replié mobile |
| `carte-kpi-admin` | Carte compacte `shadcn Card` : libellé `{typography.body-sm}`, chiffre clé `tabular-nums` `{typography.heading-section}` / `{typography.heading-section-mobile}`, sous-indicateur (ex. alertes seuil bas) | Fond `{colors.surface-card}`, bordure `{colors.border-hairline}`, alerte stock `{colors.status-preorder-bg}` / `{colors.status-preorder}` | `{rounded.lg}`, padding `{spacing.4}` | Normal, alerte seuil bas mise en évidence, squelette chargement |
| `tableau-gestion-admin` | Tableau `shadcn Table` avec filtres `Tabs` / `Select` (`Toutes`, `Précommandes`, `Classiques`, `Prêtes au retrait`), en-têtes triables (`aria-sort`), cartes empilées ou conteneur `tabindex="0"` `< 640 px` | En-tête `{colors.surface-card}`, lignes `{colors.surface-base}`, séparateurs `{colors.border-hairline}` | Conteneur `{rounded.lg}` bordé `1 px`, actions ligne `>= 44×44 px`, cellules `tabular-nums` | Chargement `Skeleton`, liste peuplée, filtre vide |
| `editeur-contenu-admin` | Formulaires `shadcn` structurés : fiches simples (prix, poids, format, photos + `Texte alternatif (alt)`, catégorie, bascule `CLASSIQUE`/`PRECOMMANDE`, quota, arrivage), promos, livraison/TVA/TTL, slides `1–3` Hero carrousel, cartes *Collections* `3:4` et 5 pages fixes avec aperçu | Fond `{colors.surface-base}`, champs `{colors.border-control}`, aperçu bordé `{colors.accent-foil}` doublé d'un bandeau `{colors.status-preorder-bg}` / `{colors.status-preorder}`, boutons `Prévisualiser` (`outline`) et `Publier` (`{colors.accent-gold}` / `{colors.accent-gold-ink}`) | `{rounded.lg}`, contrôles `{rounded.xs}` / `{rounded.md}`, CTA `{rounded.md}` (`min-height: 44px`) | Brouillon non publié, prévisualisation active, publié, erreur validation |
| `modale-admin` | `shadcn Dialog` pour confirmations destructives (suppression produit, mise à `0` du stock, bascule TVA, anonymisation RGPD) ou aperçu gabarit bannière/page | Fond `{colors.surface-base}`, bord `{colors.border-hairline}`, confirmation destructive `{colors.destructive}` / `{colors.destructive-foreground}` | `{rounded.xl}`, largeur max `560 px` (confirmation) ou `920 px` (aperçu), boutons `min-height: 44px` | Ouverte (focus initial sur `Annuler` si action irréversible), soumission en cours, fermée (`Esc`) |
| `notification-toast` | `shadcn Toast` ancré bas-droite desktop / bas-centre mobile (`bottom-20` au-dessus de `barre-navigation-mobile-basse` en vitrine, `bottom-4` sur `/commande` et `/admin/*`, sans masquer l'en-tête), message concis `1`–`2` lignes + bouton Fermer `>= 44×44 px` | Fond `{colors.surface-base}` + bord `{colors.border-hairline}` (info/succès, `role="status"`) ; variante `{colors.destructive}` / `{colors.destructive-foreground}` (erreur) | `{rounded.lg}`, durée `>= 6 s` avec pause survol/focus (info) ; persistant (`duration: Infinity`) si erreur ou bouton d'action | Entrée `200 ms` (neutralisée si `prefers-reduced-motion`), sortie douce |

## Do's and Don'ts

| À faire (Do) | À éviter (Don't) |
|---|---|
| Garder le blanc `#FFFFFF` dominant à >= 70 % des surfaces vitrine pour valoriser le logo [imports/logo.jpeg](imports/logo.jpeg) et les illustrations, en cantonnant `#18181B` au `pied-de-page` (`sm+`) et aux voiles bas des visuels | Remplir les pages ou grilles de fonds rose poudré, dorés saturés ou sombres hors `pied-de-page` |
| Utiliser `{colors.accent-gold}` (`#7E5E16`) avec texte `#FFFFFF` (`6,00:1`) pour les CTA principaux, `#FFFFFF` sur voile sombre (`0.72` / `0.65`) sur Hero/Collections, et `underline` sur tout lien inline | Utiliser `{colors.accent-foil}` (`#C5A049`) pour du texte ou un bouton, poser du texte blanc sans voile sombre sur photo, ou différencier un lien inline par la couleur seule |
| Utiliser `{colors.border-control}` (`#71717A`, `4,83:1`) pour les champs/contrôles actifs (y compris bouton outline `/suivi`) et réserver `{colors.border-hairline}` (`#E4E2DD`) aux séparateurs décoratifs et liens du footer sombre | Affecter `#E4E2DD` aux bordures d'`Input`, `Checkbox`, pilules ou cartes radio de livraison sur fond clair |
| Afficher `font-variant-numeric: tabular-nums` sur tous les prix, remises, stocks, totaux et horaires TTL (`[HH:MM]`), et conserver `12px` minimum sur `barre-navigation-mobile-basse`, badges et bandeaux | Mélanger plusieurs polices fantaisie, dépasser la graisse `600` sur les titres ou descendre à `10px` / `11px` dans la barre mobile basse |
| Garantir `>= 44×44 px` sur chaque cible tactile (onglets barre basse `56 px`, flèches/points Hero, CTA cartes toujours visibles sans survol), `padding-bottom` + `scroll-padding-bottom` mobile et pleine opacité sur `status-unavail` | Appliquer `disabled:opacity-50` sur un bouton `Temporairement indisponible`/`Épuisé`, cacher le CTA d'achat au survol seul ou masquer un contrôle focalisé sous la barre basse mobile |
| Conserver `Temporairement indisponible` (`#F1F0EE` / `#52525B`) distinct d'`Épuisé` (`#18181B` / `#FFFFFF`) | Afficher `Épuisé` tant qu'une réservation TTL de `5–10 min` est encore active en paiement |
