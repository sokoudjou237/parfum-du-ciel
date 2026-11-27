export const EDITORIAL_PAGE_SLUGS = [
  'a-propos',
  'faq',
  'contact',
  'cgv',
  'mentions-legales',
] as const;

export type EditorialPageSlug = (typeof EDITORIAL_PAGE_SLUGS)[number];

export interface EditorialPageSeed {
  slug: EditorialPageSlug;
  title: string;
  subtitle: string;
  bodyMarkdown: string;
  seoDescription: string;
}

export const DEFAULT_EDITORIAL_PAGES: Record<EditorialPageSlug, EditorialPageSeed> = {
  'a-propos': {
    slug: 'a-propos',
    title: 'À propos de PARFUM DU CIEL',
    subtitle: 'Ministère des Femmes — Agendas et calendriers 2027 illustrés à la main',
    seoDescription:
      'Découvrez la maison PARFUM DU CIEL — Ministère des Femmes, nos créations papier 2027 illustrées à la main et notre atelier à Toulouse.',
    bodyMarkdown: `## Notre vocation

**PARFUM DU CIEL — Ministère des Femmes** édite en petites séries des agendas et calendriers 2027 pensés pour accompagner votre quotidien avec beauté, clarté et recueillement.

Chaque illustration est dessinée à la main avant d'être mise en page sur un papier sélectionné pour sa tenue et sa douceur d'écriture.

---

## Une fabrication soignée, en séries limitées

- **Illustrations originales** : des créations exclusives pour le millésime 2027.
- **Éditions numérotées et petites séries** : nous produisons à taille humaine afin d'éviter le gaspillage.
- **Atelier à Toulouse** : préparation de vos colis et remise en main propre offerte sur rendez-vous.

> « Prendre le temps d'écrire, d'organiser ses journées et de garder trace de ce qui compte. »

## Où nous retrouver

Vous pouvez [parcourir nos collections 2027](/collections/toutes) ou [nous écrire via la page contact](/contact) pour toute question sur une création ou un retrait à Toulouse.`,
  },
  faq: {
    slug: 'faq',
    title: 'Foire aux questions',
    subtitle: 'Tout savoir sur les créations 2027, les précommandes, la livraison et vos droits',
    seoDescription:
      'Réponses aux questions fréquentes sur les agendas et calendriers 2027 PARFUM DU CIEL, la livraison, le retrait à Toulouse et le RGPD.',
    bodyMarkdown: `## Commandes & créations 2027

### Quand seront expédiés les agendas et calendriers 2027 ?

Les articles marqués **En stock** sont préparés et expédiés depuis notre atelier toulousain sous 48 à 72 heures ouvrées. Pour les créations en **Précommande**, la date estimée d'expédition est indiquée directement sur chaque fiche produit.

### Comment fonctionne une précommande ?

Lorsque vous passez une précommande, votre exemplaire est réservé sur le tirage 2027 en cours de fabrication. Le règlement intervient lors de la commande, et vous êtes informée par e-mail dès l'expédition ou la mise à disposition à l'atelier.

### Le panier réserve-t-il mes articles ?

Non, l'ajout au panier ne bloque pas le stock. La disponibilité est vérifiée en temps réel au moment de la validation et pendant la courte fenêtre de paiement sécurisé.

---

## Livraison & retrait à l'atelier (Toulouse)

### Comment se déroule le retrait à l'atelier à Toulouse ?

Le retrait à Toulouse est **offert**. Dès que votre commande est prête, vous recevez par e-mail l'adresse exacte de l'atelier et les créneaux disponibles pour venir récupérer vos créations.

### Quelles sont les zones de livraison desservies ?

Nous expédions vers la **France métropolitaine** (Standard, Express et Point Relais), **La Réunion & DROM (971–976)**, ainsi qu'à l'**international** (Île Maurice, Madagascar et Monde).

---

## Données personnelles & assistance

### Comment suivre ma commande ou obtenir ma facture ?

Vous pouvez consulter l'avancement de votre commande et télécharger votre facture PDF à tout moment depuis la page [Suivre ma commande](/suivi).

### Comment exercer mes droits RGPD ou contacter la maison ?

Vous pouvez adresser une demande d'accès, de rectification ou d'effacement de vos données en utilisant directement notre [formulaire de contact RGPD](/contact?objet=rgpd).`,
  },
  contact: {
    slug: 'contact',
    title: 'Nous contacter',
    subtitle: 'Une question sur votre commande, nos créations 2027 ou vos données personnelles ?',
    seoDescription:
      'Contactez PARFUM DU CIEL — Ministère des Femmes pour toute question sur une commande, le retrait à Toulouse ou une demande RGPD.',
    bodyMarkdown: `## Échanger avec l'atelier

Nous répondons avec attention à chaque message sous **48 heures ouvrées** (hors week-ends et jours fériés).

- **Messagerie directe** : utilisez le formulaire ci-dessous ou l'adresse e-mail de la boutique indiquée ci-contre.
- **Retrait à Toulouse** : pensez à préciser votre numéro de commande si vous souhaitez convenir d'un créneau.
- **Protection des données (RGPD)** : pour toute demande d'export ou d'effacement, sélectionnez l'objet **Demande RGPD (export / effacement)** ci-dessous.`,
  },
  cgv: {
    slug: 'cgv',
    title: 'Conditions Générales de Vente (CGV)',
    subtitle: 'Applicables aux ventes conclues sur la boutique en ligne PARFUM DU CIEL',
    seoDescription:
      'Conditions générales de vente de la boutique PARFUM DU CIEL : prix, TVA, paiement Stripe, livraison, retrait Toulouse et rétractation.',
    bodyMarkdown: `## 1. Objet et vendeur

Les présentes Conditions Générales de Vente régissent l'ensemble des ventes de créations papier (agendas et calendriers 2027) proposées sur la boutique en ligne, joignable via [la page contact](/contact).

## 2. Produits, disponibilité et précommandes

Les créations sont proposées dans la limite des stocks disponibles ou, le cas échéant, en **précommande** selon le quota et la fenêtre de disponibilité affichés sur la fiche produit. L'ajout au panier ne vaut pas réservation ferme du stock.

## 3. Prix et régime de TVA

Les prix sont indiqués en euros toutes taxes comprises (EUR) conformément au régime fiscal affiché ci-dessus. Les frais de livraison éventuels sont précisés avant la validation finale du paiement.

## 4. Paiement sécurisé

Le règlement s'effectue en ligne par carte bancaire via la plateforme sécurisée **Stripe**. La commande n'est définitive qu'après confirmation du paiement.

## 5. Livraison et retrait à l'atelier (Toulouse)

- **Retrait à l'atelier (Toulouse)** : selon les modalités affichées ci-dessus, sur rendez-vous communiqué par e-mail dès préparation de la commande.
- **Expéditions** : France métropolitaine, La Réunion & DROM (971–976), Île Maurice, Madagascar et Monde selon les tarifs affichés lors de la commande.

## 6. Droit de rétractation

Conformément à l'article L.221-18 du Code de la consommation, vous disposez d'un délai de **14 jours** à compter de la réception de votre commande pour exercer votre droit de rétractation sans avoir à justifier de motifs, sous réserve du retour des articles neufs et non endommagés. Pour initier un retour, écrivez-nous via [la page contact](/contact).

## 7. Garanties légales et médiation

Les créations bénéficient de la garantie légale de conformité (articles L.217-3 et suivants du Code de la consommation) et de la garantie contre les vices cachés (articles 1641 et suivants du Code civil). En cas de litige non résolu à l'amiable, vous pouvez recourir gratuitement à un médiateur de la consommation (détails sur les [Mentions légales](/mentions-legales)).`,
  },
  'mentions-legales': {
    slug: 'mentions-legales',
    title: 'Mentions légales & Confidentialité',
    subtitle: 'Éditeur, hébergement dans l’Union européenne, cookies techniques, RGPD et médiation',
    seoDescription:
      'Mentions légales : éditeur, hébergeur dans l’Union européenne, cookies strictement techniques, droits RGPD et médiateur de la consommation.',
    bodyMarkdown: `## 1. Éditeur du site

Le site est édité depuis Toulouse (France) selon les coordonnées officielles de la boutique présentées ci-dessus.

- **Contact éditeur & support client** : via [le formulaire de contact](/contact) ou à l'adresse e-mail de la boutique indiquée ci-dessus.
- **Activité** : édition et vente en ligne d'agendas et calendriers illustrés.

## 2. Hébergement dans l'Union européenne

L'application et la base de données sont hébergées sur une infrastructure située dans l'**Union européenne** (**Hetzner Online GmbH**, Industriestr. 25, 91710 Gunzenhausen, Allemagne), garantissant le maintien des données clients au sein de l'Espace économique européen. Les paiements sont traités de manière sécurisée par **Stripe** sans conservation de vos numéros de carte sur nos serveurs.

## 3. Cookies et traceurs (cookies techniques seuls)

Ce site utilise **exclusivement des cookies techniques strictement nécessaires** au fonctionnement du panier, à la gestion de session et à la sécurité du paiement. **Aucun cookie publicitaire, traceur marketing ou outil d'analyse tiers** n'est déposé, ce qui dispense d'un bandeau de consentement publicitaire.

## 4. Données personnelles & RGPD

Les données collectées lors d'une commande ou via le formulaire de contact sont utilisées uniquement pour le traitement de votre demande, l'expédition ou le retrait de vos créations et l'établissement de vos factures légales.

Conformément au Règlement Général sur la Protection des Données (RGPD), vous disposez d'un droit d'accès, de rectification, de portabilité et d'effacement de vos données. Pour exercer vos droits, utilisez notre [formulaire de contact RGPD](/contact?objet=rgpd).

## 5. Médiateur de la consommation

Conformément à l'article L.612-1 du Code de la consommation, en cas de litige non résolu après une réclamation écrite préalable auprès de notre service client, vous avez le droit de recourir gratuitement à un **médiateur de la consommation**. Les coordonnées complètes du médiateur désigné vous sont communiquées sans délai sur simple demande via [la page contact](/contact) ou à l'adresse e-mail de la boutique.`,
  },
};
