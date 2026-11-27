---
target:
  - DESIGN.md
  - EXPERIENCE.md
specs:
  - ../../../specs/spec-ecommerce-agendas-calendriers/SPEC.md
  - ../../../specs/spec-ecommerce-agendas-calendriers/payment-compliance-and-notifications.md
  - ../../../specs/spec-ecommerce-agendas-calendriers/pricing-shipping-and-stock-rules.md
lens:
  - WCAG 2.2 AA (Accessibilité)
  - Confiance consommateur & conformité légale e-commerce France/UE/RGPD
date: 2026-11-26
---

# Revue Accessibilité (WCAG 2.2 AA) & Confiance Consommateur — `chlorophyll`

## Évaluation globale

Les deux documents structurants (`DESIGN.md` et `EXPERIENCE.md`) posent une base solide et remarquablement saine sur plusieurs fondamentaux : la palette principale mesurée (`#18181B` `17,72:1`, `#52525B` `7,73:1`, `#7E5E16` `6,00:1`, `#6B3541` sur `#FBF0F2` `8,53:1`, `#6E4F0E` sur `#FAF3E1` `6,81:1`) atteint AA/AAA, la case CGV est strictement non pré-cochée, l'achat invité est privilégié sans fausse urgence marketing ni modale newsletter intrusive, et la séparation entre `Temporairement indisponible` et `Épuisé` protège contre la survente.

En revanche, **l'audit révèle des blocages critiques et majeurs** avant implémentation :
- **Contraste & jetons hérités :** l'héritage silencieux de `shadcn/ui` expose les erreurs (`destructive` par défaut `#EF4444` à `3,76:1`), les bordures de champs/contrôles (`border-hairline` `#E4E2DD` à `1,29:1` < `3:1`) et l'anneau de focus (`ring`) à des échecs WCAG 2.2 AA.
- **Cibles tactiles & typographie mobile :** `DESIGN.md` contredit le plancher `44×44 px` d'`EXPERIENCE.md` sur des contrôles clés (`bandeau-annonce` `26–30 px`, `barre-categories-pilules` `~28 px`, `Checkbox` CGV `16 px`, `barre-laterale-admin` `40 px`) et descend jusqu'à `10–11 px` pour des informations transactionnelles (bandeau, date de précommande).
- **Paiement CB & conformité pré-contractuelle :** contradiction sur le moment de montage de l'iframe PSP, absence de mention légale d'obligation de paiement + débit immédiat précommande à l'étape 3, absence de rappel `art. 293 B du CGI` dans le panier/checkout, persistance incomplète de la notice douane/octroi de mer et lacunes sur la sécurité PII de `/suivi/[token]` ainsi que sur le droit RGPD des acheteurs invités.

---

## Synthèse des constats par sévérité

| Sévérité | Nombre |
|---|---|
| `critical` | 3 |
| `high` | 6 |
| `medium` | 3 |
| `low` | 2 |
| **Total** | **14** |

---

## Constats détaillés

### [CRITICAL-1] Jetons `shadcn/ui` non vérifiés (`destructive`, `input`, `ring`) et bordures de contrôles sous `3:1` (WCAG 1.4.3, 1.4.11, 2.4.7, 2.4.13)

- **Sévérité :** `critical`
- **Localisation exacte :**
  - `DESIGN.md` → Frontmatter (`colors` lignes 8–12), `## Colors` (tableau ligne 241 `border-hairline` & paragraphe `Héritage shadcn/ui` ligne 247), `## Components` (`barre-categories-pilules`, `selecteur-livraison`, `module-paiement-cb`, `formulaire-contact`, `notification-toast`).
- **Problème :**
  1. `DESIGN.md` délègue `destructive` aux valeurs claires par défaut de `shadcn/ui`. Or le rouge par défaut de `shadcn/ui` (`#EF4444`) n'atteint que **`3,76:1`** sur `#FFFFFF` (`3,58:1` sur `#FAF9F7`, et `3,61:1` pour `#FAFAFA` sur `#EF4444`), ce qui **échoue WCAG 1.4.3 (`>= 4,5:1`)** sur les messages d'erreur de formulaire (`CGV`, code promo, contact, admin) et les toasts `destructive`.
  2. `border-hairline` (`#E4E2DD`) n'a qu'un contraste de **`1,29:1`** sur `#FFFFFF` (`1,23:1` sur `#FAF9F7`) et est pourtant explicitement affecté aux **`champs`**, aux **cartes radio non sélectionnées** (`selecteur-livraison`) et aux **pilules de catégories inactives**. Or WCAG 1.4.11 exige **`>= 3,00:1`** pour toute bordure servant à identifier les limites d'un composant d'interface actif (`Input`, `Textarea`, `Select`, `Checkbox`, `RadioGroup`).
  3. Le jeton `ring` n'a aucune valeur hexadécimale, épaisseur ni décalage spécifiés ; un anneau sombre `#18181B` appliqué directement sans décalage sur une pilule active `#18181B` (`1:1`) ou un bouton doré `#7E5E16` (`2,95:1`) devient quasi invisible.
- **Fix:**
  - Définir explicitement dans le frontmatter et le tableau `## Colors` de `DESIGN.md` :
    - `destructive: '#B91C1C'` (`6,47:1` sur `#FFFFFF`, `6,15:1` sur `#FAF9F7`) et `destructive-foreground: '#FFFFFF'`.
    - Un jeton dédié aux bordures de contrôles interactifs (`border-control` / `input: '#71717A'`, soit **`4,83:1`** sur `#FFFFFF` et **`4,59:1`** sur `#FAF9F7`), en réservant `border-hairline` (`#E4E2DD`) strictement aux séparateurs décoratifs et bordures de cartes contenant déjà un fond/titre distinct.
    - `ring: '#18181B'` avec une règle explicite `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#18181B] focus-visible:ring-offset-2 focus-visible:ring-offset-white` sur tous les boutons, pilules `#18181B` et CTA `#7E5E16`.

---

### [CRITICAL-2] Séquence de montage PSP ambiguë, accessibilité `iframe`/3DS2 non cadrée et mentions légales pré-paiement incomplètes (WCAG 2.4.1, 4.1.2, 4.1.3 & Code de la consommation L. 221-14, L. 111-1)

- **Sévérité :** `critical`
- **Localisation exacte :**
  - `EXPERIENCE.md` → `## Component Patterns` (`module-paiement-cb` ligne 82), `## State Patterns` (`Case CGV non cochée` ligne 108, `Webhook PSP en attente` ligne 111), `## Key Flows` (`Flow 1` étape 5 ligne 178, `Flow 2` étape 5 ligne 193).
  - `DESIGN.md` → `## Components` (`module-paiement-cb` ligne 329).
- **Problème :**
  1. **Contradiction de flux PSP :** `EXPERIENCE.md` (ligne 82) indique que le système *« Bloque l'initialisation PSP tant que la Checkbox CGV (non pré-cochée) n'est pas cochée. Au clic « Payer par CB », appelle le serveur qui verrouille atomiquement `disponible_vente` ... et monte le SDK/iframe PSP »*, alors que le `Flow 1` (ligne 178) enchaîne directement le clic `Payer par CB` sur le challenge `3DS2`. Si le formulaire carte ne s'affiche qu'après avoir cliqué `Payer par CB`, le bouton doit gérer un sous-état à deux temps (ou être précédé par la case CGV avant d'afficher les champs carte SAQ A) ; de plus, aucun garde-fou n'empêche Apple Pay / Google Pay de court-circuiter la case CGV.
  2. **Accessibilité SDK/iframe PSP & 3DS2 :** Aucune spécification pour l'attribut `title` obligatoire sur chaque `<iframe>` PSP et `<iframe>` challenge 3DS2 (WCAG 4.1.2 / 2.4.1), le déplacement du focus vers le conteneur 3DS2 (et sa restitution en cas d'annulation/échec), le relais des erreurs internes du PSP vers un conteneur `aria-live="assertive"` côté boutique, ni de délai maximal (`timeout`) avec sortie/réessai propre sur l'état *« Confirmation de votre règlement en cours… »* (ligne 111).
  3. **Conformité pré-contractuelle Code de la consommation (L. 221-14 / L. 111-1) :**
     - Le bouton `« Payer par CB »` n'affiche ni le montant exact dû (`Payer 42,00 € par carte bancaire`), ni la mention explicite d'engagement de paiement (`Commande avec obligation de paiement`).
     - En **précommande** (`pricing-shipping-and-stock-rules.md` L.39 : *« paiement CB immédiat »*), l'étape 3 ne précise nulle part au-dessus du bouton de paiement que **la carte est débitée immédiatement ce jour** malgré une expédition différée (avec rappel de la date/fenêtre d'expédition estimée).
     - Le clic sur le lien `/cgv` à l'étape 3 risque de faire quitter la page checkout dans le même onglet et de perdre la progression.
- **Fix:**
  - Clarifier la séquence exacte à l'étape 3 : soit (A) la saisie carte reste en checkout hébergé/redirection PSP après validation CGV + verrouillage TTL au clic sur **`Payer [XX,XX €] (commande avec obligation de paiement)`**, soit (B) les champs SDK tokenisés montent dès l'arrivée à l'étape 3 (avec `title` explicite sur l'iframe, ex. *« Formulaire sécurisé de saisie de carte bancaire »*) mais la création de session/verrouillage TTL + Apple/Google Pay restent strictement bloqués tant que la `Checkbox` CGV n'est pas cochée.
  - Ajouter les exigences WCAG 2.2 sur `module-paiement-cb` : `title` sur toutes les iframes (saisie CB et 3DS2), transfert de focus contrôlé vers la modale/iframe 3DS2 et retour vers l'alerte d'erreur `aria-live="assertive"` en cas d'échec/annulation, ainsi qu'un seuil maximal d'attente webhook (ex. `20–30 s`) basculant vers un écran avec bouton d'actualisation et lien vers `/contact`.
  - Afficher directement au-dessus de la case CGV à l'étape 3 : le récapitulatif final (articles, livraison/douane, **net à payer / art. 293 B CGI**), et si le panier contient une précommande, un encart explicite : *« Précommande : votre carte sera débitée immédiatement dès validation · Expédition estimée [fenêtre] »*. Ouvrir `/cgv` dans une `Dialog` dédiée (1 niveau max) ou un nouvel onglet (`target="_blank" rel="noopener noreferrer"` avec mention `(nouvel onglet)`).

---

### [CRITICAL-3] Violations des cibles tactiles `>= 44×44 px` et micro-typographie `10–11 px` illisible/tronquée sur mobile (WCAG 1.4.4, 1.4.12, 2.5.5, 2.5.8)

- **Sévérité :** `critical`
- **Localisation exacte :**
  - `DESIGN.md` → Frontmatter (`typography` lignes 64–75), `## Typography` (lignes 266–275), `## Components` (`bandeau-annonce` ligne 319, `barre-categories-pilules` ligne 321, `badge-etat-produit` ligne 325, `tiroir-panier` ligne 326, `module-paiement-cb` ligne 329, `barre-laterale-admin` ligne 332).
  - `EXPERIENCE.md` → `## Accessibility Floor` (ligne 144), `## Component Patterns` (`bandeau-annonce` ligne 72, `barre-categories-pilules` ligne 74).
- **Problème :**
  1. **Contradiction interne de cible tactile `44×44 px` :** `EXPERIENCE.md` L.144 impose `>= 44×44 px` sur tous les boutons, icônes d'en-tête, pilules de catégories et cartes de livraison, mais `DESIGN.md` spécifie :
     - `bandeau-annonce` : hauteur **`26–30 px`** tout en étant cliquable comme lien (`EXPERIENCE.md` L.72) ;
     - `barre-categories-pilules` : `padding: 5px 12px` avec police `12px` (`line-height: 1.35`), soit une hauteur réelle d'environ **`28 px`** ;
     - `barre-laterale-admin` : hauteur de ligne **`40 px`** (y compris dans le `Sheet` mobile `< lg`) ;
     - `tiroir-panier` : aucune taille minimale `>= 44×44 px` définie pour les boutons `-` / `+` et `Supprimer` ;
     - `Checkbox` CGV : `shadcn/ui` génère par défaut une case `16×16 px` avec un `<label>` contenant un lien `/cgv` imbriqué.
  2. **Micro-tailles `10 px` / `11 px` et blocage du zoom/espacement :**
     - `micro-strip` descend à **`10 px`** sur mobile (`DESIGN.md` L.275) dans un bandeau contraint à **`26–30 px` sur une ligne** (`L.319`), ce qui provoque un rognage ou débordement au zoom `200 %` (WCAG 1.4.4) et à l'espacement texte (WCAG 1.4.12).
     - `badge` à **`11 px`** en mode `mono-ligne` (`L.274, L.325`) sur une grille mobile 2 colonnes (`~160–175 px` de large) rend les mentions légales/préventes critiques (*« Précommande · Expédition estimée mi-décembre »*) soit illisibles, soit tronquées par ellipse.
     - `heading-card` à **`12 px`** sur mobile en `Cormorant Garamond` (empattements très fins et faible hauteur d'x) devient plus petit que le texte courant `body` (`15 px`), inversant la hiérarchie visuelle et pénalisant les utilisateurs malvoyants/dyslexiques.
- **Fix:**
  - Aligner `DESIGN.md` sur `EXPERIENCE.md` L.144 :
    - Porter `micro-strip` à `12px` minimum (`0.75rem`) et supprimer la contrainte `26–30 px` / `sur une ligne` sur `bandeau-annonce` (`min-height: 44px` si cliquable, passage à la ligne autorisé, `flex-wrap`).
    - Donner aux pilules de `barre-categories-pilules` une zone cliquable `min-height: 44px` (ex. `min-h-[44px] py-2.5 px-4`, ou enveloppe tactile transparente `44px` avec bordure visuelle centrée) et `min-h-[44px]` aux liens de `barre-laterale-admin`, aux boutons `+/-`/`Supprimer` du `tiroir-panier` et à tous les boutons CTA mobiles.
    - Encapsuler la `Checkbox` CGV dans un conteneur tactile `>= 44×44 px` et placer le lien `/cgv` (avec `min-height: 44px` en bloc ou espacement clair) en dehors ou isolé du déclencheur de case pour éviter les conflits d'activation tactile.
    - Relever `badge` à `12px` minimum avec retour à la ligne autorisé (`white-space: normal`, jamais d'ellipse sur la date estimée de précommande), et relever `heading-card` mobile à `14–15px` (ou passer les noms de cartes `<= 15px` en `DM Sans 600` pour préserver la lisibilité).

---

### [HIGH-1] Absence de mention `art. 293 B du CGI` (ou TVA) en panier/checkout et persistance incomplète de la notice douane/octroi de mer

- **Sévérité :** `high`
- **Localisation exacte :**
  - `DESIGN.md` → `## Components` (`tiroir-panier` L.326, `tunnel-checkout` L.327, `selecteur-livraison` L.328, `module-paiement-cb` L.329, `suivi-commande-facture` L.330).
  - `EXPERIENCE.md` → `## Information Architecture` (L.30–31), `## Voice and Tone` (L.57–58), `## Component Patterns` (`selecteur-livraison` L.81), `## State Patterns` (`Zone hors périmètre / douane` L.112).
- **Problème :**
  1. **Régime TVA caché jusqu'à la facture :** Dans les deux documents, *« TVA non applicable, art. 293 B du CGI »* n'est exigé que sur la facture PDF et les emails post-achat, jamais dans `tiroir-panier` ni dans le récapitulatif `tunnel-checkout`. Un acheteur (notamment DROM/International ou professionnel) découvre donc le statut fiscal uniquement *après* avoir payé.
  2. **Notice douane / octroi de mer :** `selecteur-livraison` affiche la mention douane à l'étape 2, mais rien ne garantit son maintien visible dans le récapitulatif de l'étape 3 au moment du clic `Payer par CB` ; de plus, le texte ne distingue pas clairement les deux cas de `pricing-shipping-and-stock-rules.md` (supplément douanier pré-inclus dans les frais de zone vs droits/octroi de mer **non précollectés à régler à l'arrivée**).
  3. **Contradiction zone désactivée & cas `974` / Retrait Toulouse :** `DESIGN.md` L.328 prévoit un état `zone désactivée` dans `selecteur-livraison`, alors qu'`EXPERIENCE.md` L.112 dit `option absente avec mention « Livraison non disponible pour cette destination »`. Par ailleurs, un client réunionnais saisissant `France` + code postal `97400` à l'étape 1 risque de recevoir les tarifs France métropolitaine sans mention octroi de mer ; enfin, masquer l'adresse à l'étape 2 pour `Retrait Toulouse` (L.81, L.192) entre en conflit avec l'obligation de faire figurer *« identité/adresse client »* sur la facture PDF (`payment-compliance-and-notifications.md` L.16) et peut effacer les champs déjà saisis (WCAG 3.3.7 *Redundant Entry*).
- **Fix:**
  - Ajouter systématiquement dans le récapitulatif `tiroir-panier` et `tunnel-checkout` (étapes 2 et 3) la ligne explicite sous le total : `Total net à payer (TVA non applicable, art. 293 B du CGI)` ou, si TVA activée en admin, `Total TTC (dont TVA [X] % : [Y] €)`.
  - Persister la mention douane/octroi de mer dans le récapitulatif de l'étape 3 (en `aria-describedby` / encart visible) avec deux libellés distincts selon la config admin : droits **à la charge du destinataire à l'arrivée** vs **supplément de zone inclus**.
  - Trancher entre `zone désactivée` et `option absente` (privilégier l'absence d'option inéligible avec message clair `aria-live="polite"`), détecter automatiquement les codes postaux `974xx` (`971`–`976`) vers la grille DROM/La Réunion, et distinguer proprement **adresse de facturation** (requise pour la facture légale, pré-remplie sans ressaisie WCAG 3.3.7) et **adresse de livraison** (masquée uniquement pour le transporteur en cas de Retrait Toulouse).

---

### [HIGH-2] Exposition PII sur le suivi invité `/suivi/[token]`, récupération d'erreur incomplète et reprise de paiement échoué

- **Sévérité :** `high`
- **Localisation exacte :**
  - `EXPERIENCE.md` → `## Information Architecture` (L.32), `## Voice and Tone` (L.60), `## State Patterns` (`Échec / refus / expiration TTL CB` L.110, `Lien suivi invité introuvable / expiré` L.113), `## Key Flows` (`Flow 2` L.193–196, `Flow 3` L.210).
  - `DESIGN.md` → `## Components` (`suivi-commande-facture` L.330).
- **Problème :**
  1. **Exposition de données personnelles (PII) via URL :** `/suivi/[token]` sert en accès direct le statut détaillé, les coordonnées/consignes et le téléchargement de la facture PDF complète (contenant nom, adresse postale complète, détail d'achat). Sans contraintes strictes sur l'entropie du jeton, la durée de validité, les en-têtes `Referrer-Policy: no-referrer` / `X-Robots-Tag: noindex`, ou un contrôle secondaire (ex. saisie du code postal ou de l'email de commande pour déverrouiller le PDF/adresse complète), tout lien transféré ou fuité expose l'identité et l'adresse postale du client.
  2. **Récupération sur `/suivi/[token]` invalide :** L'écran ne prévoit pas explicitement (a) le message de confirmation **neutre anti-énumération** après soumission (*« Si une commande correspond à cet email... »*), (b) la limitation de débit (rate-limiting), et (c) un lien de repli vers `/contact` si l'acheteur a fait une faute de frappe dans son email lors du checkout invité.
  3. **Reprise après échec/expiration (`Flow 2` L.193) :** Le lien de reprise reçu par email ne spécifie ni comment l'état de stock est revérifié avant réouverture PSP, ni l'obligation de re-valider explicitement la case `CGV` (nouvelle intention de paiement + nouvel horodatage).
- **Fix:**
  - Spécifier pour `/suivi/[token]` : jeton aléatoire cryptographique (`>= 128 bits` / `256 bits`), `Referrer-Policy: no-referrer`, `noindex`, expiration configurable, masquage partiel des données nominatives sur la vue publique du suivi ou vérification légère (code postal / email) avant téléchargement de la facture PDF complète.
  - Compléter l'écran d'erreur `/suivi/[token]` avec une réponse neutre anti-énumération annoncée en `aria-live="polite"` et un lien vers `/contact` (avec référence de commande si connue).
  - Préciser que le lien email de reprise de paiement réévalue atomiquement `disponible_vente`, informe clairement si le produit est devenu `Temporairement indisponible` ou `Épuisé`, et exige un nouveau cochage de la case `CGV`.

---

### [HIGH-3] Droits RGPD inaccessibles en self-service aux acheteurs invités et contradiction sur l'anonymisation différée des précommandes

- **Sévérité :** `high`
- **Localisation exacte :**
  - `EXPERIENCE.md` → `## Information Architecture` (L.33, L.40), `## Component Patterns` (`suivi-commande-facture` L.83, `modale-admin` L.89), `## State Patterns` (`Connexion, historique vide & RGPD` L.114), `## Key Flows` (`Flow 3` L.207–210).
  - `payment-compliance-and-notifications.md` → `3. Conformité RGPD` (L.23).
- **Problème :**
  1. **Exclusion des acheteurs invités :** `payment-compliance` L.23 stipule que *« tout client peut demander ou déclencher l'export de ses données ou la suppression/anonymisation de son profil »*, mais `EXPERIENCE.md` place ces actions exclusivement dans `/compte` (`Espace client` authentifié). Les acheteurs invités (parcours nominal depuis Instagram) n'ont aucun point d'entrée explicite pour exercer leurs droits RGPD (pas d'option dédiée sur `/suivi/[token]`, `/mentions-legales` ou `/contact`).
  2. **Contradiction logique sur la précommande en cours (L.114 & L.210) :** `EXPERIENCE.md` indique que *« l'anonymisation diffère l'effacement de l'adresse d'envoi jusqu'à clôture logistique »*. Si le profil/email est effacé immédiatement tandis que seule l'adresse postale reste en attente, la cliente ne pourra plus recevoir ni la notification `Expédiée` / `Prête au retrait` (`CAP-7`), ni un nouveau lien `/suivi/[token]`.
  3. **Perte d'accès aux factures après anonymisation :** La `Dialog` d'anonymisation explique la conservation comptable de `10 ans`, mais n'avertit pas l'utilisatrice de **télécharger ses factures PDF et son archive d'export avant confirmation**, ni comment se comporte la session juste après suppression (déconnexion immédiate + confirmation finale), et n'impose aucune friction de confirmation contre l'erreur de manipulation (bouton destructif activé uniquement après case de compréhension ou saisie explicite, focus initial sur `Annuler`).
- **Fix:**
  - Ajouter un point d'accès RGPD explicite pour les **acheteurs invités** : lien/objet pré-sélectionné dans `/formulaire-contact` (type de demande : *« Demande RGPD (export / effacement) »*, traité via `/admin/clients`) et rappel dans `/mentions-legales` et `/suivi/[token]`.
  - Préciser la règle de report en cas de précommande non expédiée : bloquer (ou différer intégralement avec accusé daté) l'anonymisation des coordonnées de contact **et** d'expédition jusqu'à passation au statut `Expédiée` / `Prête au retrait` (ou proposer l'annulation/remboursement préalable), afin de ne pas casser les emails transactionnels `CAP-7`.
  - Dans la `Dialog` de confirmation d'anonymisation : placer le focus initial sur `Annuler`, intégrer un rappel à télécharger les factures PDF + archive avant validation (conservation légale 10 ans en comptabilité hors accès client), exiger une case de confirmation explicite, puis déconnecter proprement vers une page de confirmation neutre.

---

### [HIGH-4] Sémantique ARIA défectueuse (`aria-pressed` sur liens), noms accessibles incomplets et perte de focus dynamique

- **Sévérité :** `high`
- **Localisation exacte :**
  - `EXPERIENCE.md` → `## Component Patterns` (`barre-navigation-vitrine` L.73, `barre-categories-pilules` L.74, `carte-produit` L.77, `tiroir-panier` L.79, `tunnel-checkout` L.80), `## Accessibility Floor` (L.145–148).
  - `DESIGN.md` → `## Components` (`barre-navigation-vitrine` L.320, `barre-categories-pilules` L.321, `carte-produit` L.324, `tiroir-panier` L.326, `tunnel-checkout` L.327).
- **Problème :**
  1. **`aria-pressed="true"` sur navigation (`barre-categories-pilules`, `EXPERIENCE.md` L.74) :** Utiliser `aria-pressed` si la pilule redirige vers `/collections/[slug]` est invalide en ARIA (un lien de navigation doit porter `aria-current="page"`, seul un bouton de filtre sur place sans changement d'URL utilise `aria-pressed` avec annonce `aria-live` du nombre de résultats). Par ailleurs, masquer visuellement la barre de défilement horizontale des pilules sans contrôles clavier/boutons suivant-précédent rend les catégories hors écran peu découvrables au clavier/pointeur.
  2. **En-tête & recherche (`barre-navigation-vitrine`) :** Pas d'`aria-expanded`/`aria-controls` sur l'icône loupe, pas de `<label>` explicite (ni `sr-only`) exigé sur le champ de recherche dépliable, pas de restauration du focus sur le bouton loupe à la fermeture par `Esc`, et pas de règle d'`aria-label` complet sur le bouton panier (ex. *« Panier, 2 articles »* au lieu d'une icône + pastille séparée).
  3. **Cartes produits (`carte-produit`) :**
     - Miniature et titre cliquables séparément = double tab-stop redondant par produit (jusqu'à 3 tab-stops par carte sur grille) ;
     - Boutons CTA homonymes (`Ajouter au panier`, `Précommander`) sans contexte produit (`aria-label` incluant le nom du produit) ;
     - Prix barré (`28,00 €` → `24,00 €`) sans texte `sr-only` (*« Ancien prix : … / Prix actuel : … »*), entraînant une lecture confuse par les lecteurs d'écran ;
     - Bouton natif `disabled` sur `Temporairement indisponible` : le bouton disparaît de l'ordre `Tab`, privant l'utilisateur clavier de découvrir directement le motif s'il parcourt les actions.
  4. **Focus `tiroir-panier` & `tunnel-checkout` :**
     - Décrémenter une quantité à `0` supprime la ligne du DOM sans préciser où se déplace le focus (risque de perte sur `<body>`) ;
     - Incohérence entre `carte-produit` (ouvre le tiroir `Sheet`) et `Fiche produit` (`EXPERIENCE.md` L.90 mentionne un `Toast` en fiche produit vs L.30/L.77) ;
     - Passer de l'étape `1 → 2 → 3` dans `tunnel-checkout` ne déplace pas le focus vers le titre (`<h2>`) de la nouvelle étape ni ne définit `aria-current="step"`.
- **Fix:**
  - Distinguer dans `EXPERIENCE.md` : `<a>` avec `aria-current="page"` pour `/collections/[slug]`, ou `<button aria-pressed="true|false">` pour filtrage dynamique avec annonce `aria-live="polite"` (*« X créations affichées »*) ; permettre le retour à la ligne sur `md+`/`lg+` ou ajouter des boutons défilement `>= 44×44 px` si la rangée déborde.
  - Spécifier sur `barre-navigation-vitrine` : `aria-expanded` + `aria-controls` sur la loupe, `<label class="sr-only">` sur l'`Input` recherche, retour du focus sur la loupe sur `Esc`, et `aria-label="Panier, [N] article(s)"` dynamique sur l'icône sac.
  - Sur `carte-produit` : un seul lien principal sur le titre (étendu à la carte ou miniature `aria-hidden="true"`), `aria-label` contextualisé sur chaque bouton CTA (*« Ajouter [Nom] au panier »*), préfixes `sr-only` *« Ancien prix : »* / *« Nouveau prix : »*, et préférer `aria-disabled="true"` + `aria-describedby` vers la mention d'indisponibilité temporaire.
  - Garantir le report de focus vers l'article suivant (ou CTA vide/titre) lors d'une suppression à `0` dans le panier, unifier le comportement post-ajout panier, et déplacer le focus vers le `<h2>` de chaque étape validée/ouverte du checkout avec `aria-current="step"` sur l'indicateur.

---

### [HIGH-5] Focus masqué sous l'en-tête fixe (WCAG 2.4.11) et Toast mobile bloquant/auto-expirant (WCAG 2.2.1)

- **Sévérité :** `high`
- **Localisation exacte :**
  - `DESIGN.md` → `## Components` (`barre-navigation-vitrine` L.320, `bandeau-annonce` L.319, `tunnel-checkout` L.285/327, `notification-toast` L.337).
  - `EXPERIENCE.md` → `## Accessibility Floor` (L.146), `## State Patterns` (`Case CGV non cochée` L.108, `Erreur sauvegarde / réseau admin` L.119).
- **Problème :**
  1. **WCAG 2.4.11 Focus Not Obscured (Minimum) :** L'en-tête `barre-navigation-vitrine` est fixe en haut (`48–56 px`), potentiellement accompagné du `bandeau-annonce` (`26–30 px`, soit `~86 px` cumulés). Aucun `scroll-padding-top` (ni `scroll-margin-top`) n'est défini : lors d'une navigation clavier inversée (`Shift+Tab`) ou d'un `focus()` programmatique (erreur `CGV` ou erreur champ formulaire), l'élément focalisé risque d'être masqué sous la barre fixe.
  2. **`notification-toast` (`DESIGN.md` L.337) :** Ancré en **`haut-centre mobile`**, il recouvre directement la barre de navigation fixe mobile, et sa durée fixe de **`4 s`** (même sans préciser si un toast contenant un bouton d'action ou erreur récupérable reste persistant hors erreur critique) enfreint **WCAG 2.2.1 (Timing Adjustable)** si l'utilisateur n'a pas le temps d'atteindre ou lire le toast.
- **Fix:**
  - Imposer `scroll-padding-top` supérieur à la hauteur maximale cumulée du header fixe (`>= 96px` en vitrine, adapté sur mobile/checkout) sur `html` / conteneurs défilants.
  - Repositionner `notification-toast` sur mobile **en bas** (`bottom-4`) ou directement sous le header sans masquer les commandes de navigation, supprimer l'auto-fermeture pour tout toast comportant une action ou une erreur (`duration: Infinity` avec bouton Fermer `>= 44×44 px`), et assurer une durée minimale confortable (`>= 6 s`) avec pause au survol/focus pour les toasts purement informatifs (`role="status"`).

---

### [HIGH-6] Ambiguïté du minuteur TTL (`10 min`) : risque de pression anxiogène, spam `aria-live` et surprise de non-réservation panier

- **Sévérité :** `high`
- **Localisation exacte :**
  - `DESIGN.md` → `## Typography` (`Règle numérique` L.277 : *« comptes à rebours d'expiration »*), `## Components` (`module-paiement-cb` L.329 : *« bandeau info réservation TTL (10 min défaut) »*).
  - `EXPERIENCE.md` → `## Component Patterns` (`tiroir-panier` L.79, `module-paiement-cb` L.82), `## Accessibility Floor` (L.145), `## Interaction Primitives` (L.139).
- **Problème :**
  1. `DESIGN.md` L.277 mentionne des *« comptes à rebours d'expiration »* en `tabular-nums`, alors qu'`EXPERIENCE.md` et `module-paiement-cb` ne précisent jamais si le bandeau TTL (`10 min`) affiche un décompte seconde par seconde ou une heure d'échéance fixe. Un décompte animé en direct crée un stress proche d'un dark pattern d'urgence pendant la saisie bancaire et, s'il est relié à `aria-live`, sature les lecteurs d'écran à chaque seconde.
  2. L'absence de règle WCAG 2.2.1 sur l'expiration (ex. avertissement calme vers 2 min restantes + bouton de reprise propre si le TTL expire avant validation) laisse l'utilisateur sans repère en cas de saisie lente ou d'aide technique.
  3. Puisque `tiroir-panier` ne réserve pas le stock (`EXPERIENCE.md` L.79), aucun message rassurant mais transparent dans le panier ou à l'étape 1 n'avertit le client qu'un article en stock très limité ne sera bloqué qu'au moment du paiement CB.
- **Fix:**
  - Remplacer un décompte stressant seconde par seconde (ou l'exclure strictement de `aria-live`) par une information calme et horodatée : *« Vos articles sont réservés pendant 10 minutes (jusqu'à [HH:MM]) le temps de finaliser votre règlement »*, avec annonce `aria-live="polite"` uniquement à l'initialisation et à 2 minutes avant expiration.
  - Ajouter une note discrète dans `tiroir-panier` : *« L'ajout au panier ne réserve pas le stock ; vos articles seront réservés au moment du paiement. »*

---

### [MEDIUM-1] Liens inline non soulignés en `accent-gold` (`2,95:1`), badge `En stock` et bordures décoratives sous `3:1` (WCAG 1.4.1, 1.4.11)

- **Sévérité :** `medium`
- **Localisation exacte :**
  - `DESIGN.md` → `## Colors` (L.235–240, 251–260), `## Components` (`encarts-promotionnels` L.323, `carte-produit` L.324, `badge-etat-produit` L.325, `tunnel-checkout` L.327, `editeur-contenu-admin` L.335).
- **Problème :**
  1. **Liens dans le texte :** `accent-gold` (`#7E5E16`) comparé à `ink-primary` (`#18181B`) n'offre qu'un contraste relatif de **`2,95:1`** (`< 3,00:1`). Tout lien inline (ex. `/cgv`, `/mentions-legales`, liens dans `/faq` ou `/a-propos`) différencié uniquement par cette teinte dorée sans soulignement enfreint WCAG 1.4.1 (*Use of Color*).
  2. **Badge `En stock` sur photo blanche :** `{colors.surface-card}` (`#FAF9F7`) avec bordure `{colors.border-hairline}` (`#E4E2DD`) superposé en haut-gauche d'une photographie papier blanche (`#FFFFFF`) a un contraste fond/photo de **`1,05:1`** et bordure/photo de **`1,23:1`**, rendant la forme de la pastille invisible sur fond clair.
  3. **Bordures et états faibles :** `blush-border` (`#EBD5DA`) vs `#FFFFFF` (`1,39:1`) / `#FBF0F2` (`1,25:1`) sur le 3e encart promo, les étapes à venir du stepper checkout (`border-hairline`, couleur de numéro non spécifiée) et la bordure `accent-foil` (`#C5A049`, `2,47:1`) signalant le mode prévisualisation admin restent sous `3:1`. Enfin, en CSS `shadcn Button`, l'état `disabled` applique souvent `opacity-50`, qui ne doit **pas** s'empiler sur `status-unavail` (`#52525B` sur `#F1F0EE`) sous peine de dégrader la lisibilité du libellé « Indisponible » / « Épuisé ».
- **Fix:**
  - Imposer `text-decoration: underline` (`underline-offset-4`) sur tous les liens textuels inline (`bandeau-annonce`, `/cgv`, pages informatives, mentions douane).
  - Donner au badge `En stock` un fond légèrement plus franc ou une bordure `>= 3:1` (ex. `#FFFFFF` avec bordure `#71717A` ou ombre + texte `#18181B`, voire omettre le badge `En stock` sur photo claire si redondant avec le bouton actif) ; expliciter la couleur texte des étapes à venir du stepper (`ink-secondary` `7,73:1`), doubler la bordure de prévisualisation admin par un bandeau textuel contrasté (`ink-primary` / `status-preorder-bg`) sans s'appuyer sur `accent-foil`, et neutraliser `disabled:opacity-50` sur le bouton `status-unavail`.

---

### [MEDIUM-2] Couverture partielle de `prefers-reduced-motion` pour les animations `@keyframes` (`spinner` PSP, `Sheet`, `Toast`)

- **Sévérité :** `medium`
- **Localisation exacte :**
  - `DESIGN.md` → `## Elevation & Depth` (`Mouvement` L.294), `## Components` (`module-paiement-cb` L.329, `notification-toast` L.337).
  - `EXPERIENCE.md` → `## Accessibility Floor` (L.147).
- **Problème :**
  - `DESIGN.md` L.294 et `EXPERIENCE.md` L.147 ne ciblent explicitement que `transition-duration: 0ms` (et `Skeleton` L.313), ce qui ne désactive pas les animations CSS `@keyframes` : le **spinner** de `module-paiement-cb` (`animate-spin`), les glissements d'ouverture/fermeture Radix `Sheet`/`Dialog` (`animate-in`/`animate-out`) et les animations de `Toast`. De plus, mettre `0ms` strict peut parfois bloquer certains écouteurs JS `transitionend` s'ils sont utilisés.
- **Fix:**
  - Dans `@media (prefers-reduced-motion: reduce)`, neutraliser à la fois transitions et animations (`transition-duration: 0.01ms !important`, `animation-duration: 0.01ms !important`, `animation-iteration-count: 1 !important`), supprimer `translateY(-1px)` sur `encarts-promotionnels`, et remplacer le spinner rotatif PSP par un indicateur statique ou textuel clair (*« Réservation en cours… »*).

---

### [MEDIUM-3] Authentification accessible (WCAG 2.2 SC 3.3.8, 1.3.5), saisie des `alt` absente en admin et tableau mobile clavier

- **Sévérité :** `medium`
- **Localisation exacte :**
  - `EXPERIENCE.md` → `## Information Architecture` (L.33, L.35, L.37, L.41), `## Component Patterns` (`tableau-gestion-admin` L.87, `editeur-contenu-admin` L.88), `## State Patterns` (L.114, L.116), `## Responsive & Platform` (L.154).
- **Problème :**
  1. **WCAG 2.2 SC 3.3.8 (Accessible Authentication — Minimum) & SC 1.3.5 (Identify Input Purpose) :** Aucune mention n'interdit les blocages de collage (`onPaste`), ni les CAPTCHAs/tests cognitifs sur `/connexion`, `/admin/connexion` et `/contact`, ni n'exige les attributs `autocomplete` normalisés (`email`, `current-password`, `new-password`, `given-name`, `family-name`, `street-address`, `postal-code`, `country`) pour les gestionnaires de mots de passe et le pré-remplissage checkout.
  2. **Images publiées sans développeur (`CAP-3`, `CAP-8`, WCAG 1.1.1) :** `Admin Produits` et `Admin Bannières & Pages` listent photos, visuels desktop/mobile et encarts, mais aucun champ **« Texte alternatif (accessibilité) »** (ni consigne `alt=""` pour images purement décoratives) n'est spécifié dans `editeur-contenu-admin`.
  3. **`tableau-gestion-admin` sur `< 640 px` :** L'option de *« défilement horizontal encadré »* (`L.154`) requiert `tabindex="0"` + `role="region"` + `aria-label` pour être défilable au clavier ; de même, le tri des colonnes (`L.87`) requiert `aria-sort`.
- **Fix:**
  - Exiger dans `EXPERIENCE.md` → `## Accessibility Floor` : compatibilité totale copier-coller / gestionnaires de mots de passe sans test cognitif (WCAG 3.3.8), attributs HTML `autocomplete` sur tous les champs identité/adresse/auth (WCAG 1.3.5), champ `Texte alternatif (alt)` obligatoire lors de l'ajout de visuels produit/bannière en admin (avec aide de rédaction ou option décorative), `aria-sort` sur les en-têtes triables et rendu en cartes empilées sur `< 640 px` (ou conteneur scrollable focalisable `tabindex="0"`).

---

### [LOW-1] Unités typographiques figées en `px` et densité de l'en-tête mobile à `320 px` (WCAG 1.4.10)

- **Sévérité :** `low`
- **Localisation exacte :**
  - `DESIGN.md` → Frontmatter (`typography`), `## Typography` (L.266–275), `## Components` (`barre-navigation-vitrine` L.320).
- **Problème :**
  1. Tous les corps de police sont spécifiés en valeurs fixes `px` au lieu de `rem` (base `16 px`), ce qui ignore la taille de texte par défaut configurée par l'utilisateur dans son navigateur/OS.
  2. Sur un écran mobile étroit de **`320 px`** (référence WCAG 1.4.10 Reflow), `barre-navigation-vitrine` doit loger 4 icônes à `>= 44×44 px` (`176 px`), le wordmark `chlorophyll` et `2×12 px` de marges latérales (`200 px` consommés), laissant peu de marge si le champ de recherche dépliable partage la même ligne.
- **Fix:**
  - Exprimer les échelles `typography.*` en `rem` dans l'implémentation Tailwind (`15px` → `0.9375rem` ou `1rem`, `12px` → `0.75rem`, etc.) et faire basculer le champ de recherche dépliable sur une barre dédiée pleine largeur sous la barre d'icônes (ou en remplacement temporaire de la ligne du header avec bouton Fermer `>= 44×44 px`) sur `< 640 px`.

---

### [LOW-2] Confidentialité de l'adresse atelier en `Retrait Toulouse` et transparence CNIL sur les traceurs PSP

- **Sévérité :** `low`
- **Localisation exacte :**
  - `EXPERIENCE.md` → `## Information Architecture` (`/mentions-legales` L.34), `## Component Patterns` (`selecteur-livraison` L.81).
  - `payment-compliance-and-notifications.md` → `3. Conformité RGPD` (L.24).
- **Problème :**
  1. Afficher l'adresse de rue exacte d'une créatrice indépendante dès l'étape 2 du checkout (avant tout paiement) peut poser un enjeu de sécurité personnelle si l'atelier est au domicile.
  2. Bien que `payment-compliance` L.24 exempte légitimement la boutique de bandeau publicitaire (cookies strictement nécessaires uniquement), `/mentions-legales` dans `EXPERIENCE.md` ne précise pas l'obligation d'informer l'utilisateur sur ces cookies techniques (panier, session, anti-fraude PSP) ni sur le lien direct vers la rubrique Confidentialité depuis le pied de page / checkout.
- **Fix:**
  - Permettre d'afficher avant paiement une localisation de zone (*« Toulouse — quartier [X], adresse précise transmise à la confirmation / au passage en Prête au retrait »*) si la créatrice travaille à domicile, tout en gardant l'adresse complète optionnelle si c'est une boutique/point public.
  - Intégrer au gabarit `/mentions-legales` (et en lien discret dans le pied de page) la liste transparente des cookies strictement nécessaires (session, panier, anti-fraude PSP) et les coordonnées du médiateur de la consommation.
