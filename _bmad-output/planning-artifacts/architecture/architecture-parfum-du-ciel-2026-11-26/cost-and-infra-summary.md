---
title: "PARFUM DU CIEL — Synthèse Infrastructure, Coûts & Périmètre Devis"
date: "2026-11-27"
status: final
companion: ARCHITECTURE-SPINE.md
---

# Synthèse Infrastructure, Coûts d'Exploitation & Découpage Devis — PARFUM DU CIEL

Cette note s'adresse au prestataire technique pour structurer le devis client et cadrer le chiffrage technique (les sections 1 et 2 peuvent être partagées directement avec la créatrice de **PARFUM DU CIEL** pour présenter ses charges d'exploitation réelles).

> **En bref — Enveloppe budgétaire V1 :** **~8,50 à 10 € TTC / mois** en régime de croisière (VPS Hetzner Europe TVA `20 %` incluse + nom de domaine, R2 et Resend en palier gratuit — sans surcoût d'infrastructure pour la Wishlist et les Avis clients), **~27 à 29 € TTC / mois** uniquement pendant un éventuel pic d'ouverture dépassant `100 emails/jour`, frais CB Stripe de **`1,5 %` à `3,15 % + 0,25 €`**, et **7 lots modulaires V1**.

---

## 1. Coûts fixes récurrents (hébergement et services externes)

| Poste technique | Solution retenue V1 | Coût estimé | Détails, seuils gratuits & impact TVA |
|---|---|---|---|
| **Serveur applicatif & BDD** | **VPS Hetzner Cloud `CX23` (Europe)** + **Coolify v4.7 (self-hosted)** | **`5,99 € HT / mois`** (`7,19 € TTC / mois` avec TVA FR `20 %`) | `2 vCPU`, `4 Go RAM`, `40 Go NVMe`, `20 To` de trafic UE (**IPv4 principale incluse** ; option *Backups automatiques* Hetzner à `+20 %` soit `7,19 € HT / 8,63 € TTC / mois` ; *Snapshots* manuels facturés `0,0143 € / Go / mois`). Héberge Next.js 16 (`staging` + `production`), PostgreSQL 18.7, le cron `1 min` de libération des réservations au paiement et la sauvegarde quotidienne. *(Note technique : 4 Go de swap + builds CI GitHub Actions recommandés ; repli possible sur `CAX11` ou `CX33` si rupture ponctuelle `CX23`.)* |
| **Stockage médias, factures & backups** | **Cloudflare R2** *(classe Standard)* | **`0 € / mois`** au lancement | Palier gratuit mensuel : **`10 Go-mois`**, **`1 million`** d'opérations Class A (écritures), **`10 millions`** d'opérations Class B (lectures), **`0 €` de bande passante sortante** (egress). Au-delà : `$0,015 / Go-mois`, `$4,50 / M` Class A, `$0,36 / M` Class B. *(La classe Infrequent Access n'a pas de palier gratuit.)* |
| **Emails transactionnels** | **Resend** | **`0 € / mois`** au lancement | Palier gratuit jusqu'à **`3 000 emails / mois`** avec un plafond strict de **`100 emails / jour`**. Si une journée d'ouverture de prévente dépasse ~30–35 commandes (~3 emails par commande), prévoir un passage temporaire à **Resend Pro (`$20 HT / mois`, soit `~18 € HT / mois`, `50 000 emails / mois` sans plafond quotidien)**. |
| **Certificat HTTPS / SSL** | **Let's Encrypt** (intégré à Coolify) | **`0 €`** | Renouvellement automatique pour la boutique et le staging. |
| **Nom de domaine (`.fr` / `.com`)** | Registrar au choix (ex. OVH, Cloudflare) | **`~10 à 15 € HT / an`** | À souscrire au nom de la créatrice (`~1 à 1,50 € TTC / mois` lissés). |

*Impact fiscal auto-entrepreneur :* en franchise en base de TVA (`art. 293 B du CGI`), la créatrice ne récupère pas la TVA sur ses achats d'hébergement (`+20 %`), d'où un décaissement réel estimé à **`~8,50 à 10 € TTC / mois`** en croisière (`~27 à 29 € TTC / mois` en cas de passage temporaire sur Resend Pro).

> **Pourquoi Hetzner + Coolify plutôt que Vercel au lancement :** Vercel Hobby (`0 €`) interdit contractuellement les sites commerciaux ; Vercel Pro (`$20 / mois`, hors base PostgreSQL managée en supplément) coûte nettement plus cher et déporte des traitements hors UE. Hetzner UE + Coolify réduit la facture fixe de plus de 60 %, maintient les données clients et factures en Europe (RGPD) et exécute localement les crons et sauvegardes.

---

## 2. Coûts variables d'encaissement CB — Stripe France

Stripe France n'applique aucun abonnement mensuel fixe (`0 € / mois`) et accepte le statut d'**auto-entrepreneur français (SIRET obligatoire à l'ouverture)**. Toutes les ventes V1 sont encaissées en **euro (`EUR`)**, ce qui évite les `+2 %` de frais de conversion de devises.

| Origine de la carte acheteur | Zones typiques concernées | Commission Stripe par paiement réussi (tarifs France) |
|---|---|---|
| **Cartes de particuliers (EEE — Espace économique européen)** | France métropolitaine, **La Réunion et DROM (`971`–`976`)**, Union européenne | **`1,5 % + 0,25 €`** |
| **Cartes commerciales / professionnelles (EEE)** | Entreprises ou associations en Europe / DROM | **`2,8 % + 0,25 €`** |
| **Cartes Royaume-Uni** | Royaume-Uni | **`2,5 % + 0,25 €`** |
| **Cartes internationales hors EEE/UK** | **Île Maurice, Madagascar, Afrique, Monde** | **`3,15 % + 0,25 €`** |

*Litiges et fiscalité :* en cas de contestation bancaire (*chargeback*), Stripe prélève `20,00 €` de frais de dossier (remboursés si la contestation est gagnée). Par ailleurs, les cotisations sociales micro-entrepreneur (URSSAF) portent sur le chiffre d'affaires brut encaissé (frais de port inclus), avant déduction des commissions Stripe.

### Exemples d'encaissement net après frais Stripe (hors frais postaux)

| Montant total encaissé | Carte particulier France / UE / La Réunion (`1,5 % + 0,25 €`) | Carte Internationale (`3,15 % + 0,25 €`) |
|---|---|---|
| **Commande `30,00 €`** | Frais **`0,70 €`** → Net versé **`29,30 €`** | Frais **`1,20 €`** → Net versé **`28,80 €`** |
| **Commande `50,00 €`** | Frais **`1,00 €`** → Net versé **`49,00 €`** | Frais **`1,83 €`** → Net versé **`48,17 €`** |

---

## 3. Découpage modulaire du périmètre pour préparer le devis

Le périmètre V1 est découpé en **7 lots modulaires** (1 socle technique fondationnel et 6 lots fonctionnels adossés aux capacités `CAP-1` à `CAP-11` et décisions `AD-1` à `AD-12` de [SPEC.md](../../../specs/spec-ecommerce-agendas-calendriers/SPEC.md) et [ARCHITECTURE-SPINE.md](ARCHITECTURE-SPINE.md)), tandis que les évolutions V2 sont isolées pour être chiffrées séparément ultérieurement sans refonte.

### Lots inclus en V1

| Lot | Livrables vitrine & socle technique | Réf. CAP / AD | Chiffrage devis *[à compléter]* |
|---|---|---|---|
| **Lot 1 — Socle technique, identité visuelle & mise en production UE** | Initialisation Next.js 16 / TypeScript 6 / PostgreSQL 18.7 / Drizzle ; design system **PARFUM DU CIEL** (`DESIGN.md` & maquette `sheebytu.com`, navigation basse mobile) ; infra VPS Hetzner + Coolify v4.7 (`staging` protégé + `production`), buckets Cloudflare R2, backups `pg_dump` quotidiens chiffrés et `/api/health`. | Socle `AD-1`, `AD-8`, `AD-10`, `AD-11` | |
| **Lot 2 — Catalogue produits, catégories, promotions & codes promo** | Accueil, `/collections/[slug]` (y compris `toutes` et recherche `?q=`), fiche produit `/produits/[slug]`, tiroir panier dynamique ; moteur promos serveur (prix barrés, `%`, `€`, codes promo avec bornes d'usage global/par client et validité horodatée). | `CAP-1`, volet calcul `CAP-4`, `AD-2` | |
| **Lot 3 — Tunnel checkout 3 étapes, livraison multi-zones & paiement CB** | Coordonnées invité ou connecté ; détection automatique DROM (`971`–`976`), option **Retrait Toulouse (`0,00 €`)**, grilles `France métropolitaine`, `La Réunion / DROM`, `Île Maurice & Madagascar` et `International Monde` (`destination × poids × format × mode + douane`) ; case CGV horodatée, **Stripe Deferred PaymentElement (`SAQ A` / `3DS2`)**, webhooks signés idempotents. | `CAP-2`, `AD-2`, `AD-4`, `AD-11` | |
| **Lot 4 — Moteur stocks temps réel, précommandes & réservations temporaires** | Précommandes (`quota`, fenêtre d'expédition estimée, encaissement immédiat, paniers mixtes consolidés, bascule vers la vente sur stock physique au fil des arrivages avion/bateau sans perte des précommandes existantes) ; verrouillage atomique `SELECT ... FOR UPDATE` au paiement (`10 min` par défaut), état « Temporairement indisponible », cron `1 min` de libération des réservations et d'annulation des `PaymentIntent` non capturés (avec garde de course `3DS2` tardif). | `CAP-5`, `CAP-9`, `AD-3`, `AD-4` | |
| **Lot 5 — Facturation PDF, suivi invité/client, emails & RGPD** | Factures PDF et avoirs séquentiels sans rupture générés hors transaction (`TVA non applicable, art. 293 B du CGI` par défaut, TVA activable) et archivés 10 ans en R2 privé ; 7 emails transactionnels Resend/`react-email` (dont alertes admin commandes et franchissement seuil stock bas) ; suivi `/suivi`, `/suivi/[token]` et reprise échec CB `/commande/reprise/[token]` ; espace `/compte` facultatif (`Better Auth`), export et anonymisation RGPD. | `CAP-7`, volet facturation `CAP-2`, alertes `CAP-5`, `AD-5`, `AD-6`, `AD-7`, `AD-9` | |
| **Lot 6 — Back-office administrateur sans développeur** | Authentification privée `/admin/connexion` (`Better Auth`), dashboard KPI, gestion produits/photos (téléversement direct présigné R2 avec texte alternatif `alt` obligatoire, hors SVG), pilotage précommandes et arrivages (`CAP-9`), promotions, commandes (statuts `Expédiée` / `Prête au retrait`, remboursements Stripe et avoirs), clients & demandes RGPD (y compris invités `/contact`), paramètres livraison/TTL/TVA, plus éditeur guidé avec prévisualisation : bannières planifiables (`bandeau-annonce`, `1–3` slides Hero, `2–4` cartes Collections `3:4`) et **5 pages fixes** (`/a-propos`, `/faq`, `/contact`, `/cgv`, `/mentions-legales`). | `CAP-3`, `CAP-4`, `CAP-6`, `CAP-8`, `CAP-9`, `AD-4`, `AD-6`, `AD-8` | |
| **Lot 7 — Engagement client : Wishlist / Favoris & Avis clients modérés** | Bouton Cœur `44×44 px` sur cartes & fiches produits, page `/favoris` + section `/compte` (stockage navigateur `localStorage` invité fusionné en base `wishlist_items` à la connexion, prix/stock temps réel, ajout panier en 1 clic) ; affichage moyenne d'étoiles et avis approuvés sur fiches produits, dépôt noté `1–5` pour clients authentifiés ou acheteurs finalisés (`Achat vérifié`), file de modération `/admin/avis` et nettoyage RGPD. *(0 € d'infra mensuelle supplémentaire.)* | `CAP-10`, `CAP-11`, `AD-7`, `AD-8`, `AD-11`, `AD-12` | |

### Extensions V2 chiffrables ultérieurement (hors périmètre devis V1)

- **Paiements locaux africains (ex. Mobile Money) & multi-devises :** branchement d'un second adaptateur derrière l'interface `PaymentProvider` déjà préparée (`AD-4`).
- **Modules éditoriaux & fidélisation restants :** Newsletter, Journal / Blog.
- **Catalogue avancé & personnalisation :** gestion des variantes multi-attributs et personnalisation client en direct.
- **Éditeur de pages libre (*drag-and-drop*) :** création illimitée de pages saisonnières au-delà des 5 pages fixes V1 (`editorial`).

---

## 4. Prérequis à collecter auprès de la cliente avant démarrage

- **Administratif & Stripe :** Numéro **SIRET**, pièce d'identité et IBAN du compte dédié auto-entrepreneur (pour validation KYC Stripe).
- **Domaine & Email :** Nom de domaine souhaité (ex. `parfumsduciel.fr` / `parfumduciel.fr`) et accès DNS pour la configuration Resend (SPF/DKIM).
- **Logistique :** Grille tarifaire réelle (La Poste / Colissimo / Mondial Relay / DHL) selon poids et formats (agenda vs calendrier) pour France métropolitaine, La Réunion (`DROM 971–976`), Île Maurice, Madagascar et reste du monde ; adresse exacte de retrait à Toulouse (collectée avant lancement pour n'être communiquée aux acheteurs qu'après commande).
- **Textes & Catalogue initial :** Textes éditoriaux et légaux (CGV incluant mention micro-entreprise et droits de douane/octroi de mer, Mentions légales avec identité et médiateur de la consommation, politique de confidentialité RGPD, À propos, FAQ) ; fiches produits initiales (photos, prix TTC, poids en grammes, format d'expédition et stocks/quotas de précommande 2027).
