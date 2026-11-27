# Paiement CB, Conformité Auto-Entrepreneur/RGPD et Notifications

Ce compagnon complète [SPEC.md](SPEC.md) pour le paiement en ligne par carte bancaire (`CAP-2`), la conformité fiscale auto-entrepreneur/légale/RGPD (`CAP-2`, `CAP-6`, `CAP-7`, `CAP-9`) et les notifications email transactionnelles (`CAP-7`).

## 1. Paiement CB en Euro & conformité PCI-DSS (`CAP-2`)

- **Critères de sélection du PSP** : prestataire certifié **PCI-DSS Niveau 1** compatible avec le statut **auto-entrepreneur français (SIRET)** et acceptant les cartes bancaires internationales (Visa, Mastercard — achats depuis France métropolitaine, La Réunion, Île Maurice, Madagascar, Afrique, Monde), avec tarification sans coût fixe prohibitif au lancement et montée en charge fluide (ex. Stripe, Payplug ou Mollie).
- **Périmètre PCI-DSS applicatif** : utilisation exclusive du checkout hébergé ou des champs tokenisés (SDK/iframe) du PSP (éligible SAQ A) et authentification forte **3D Secure 2 (3DS2 / DSP2-SCA)** ; aucune donnée brute de carte n'est collectée ni stockée sur l'application.
- **Validation asynchrone idempotente** : la confirmation définitive de commande ou de précommande repose sur la vérification cryptographique des webhooks du PSP, dédupliquée par identifiant d'événement.
- **Devise V1 & évolution V2** : toutes les transactions V1 sont encaissées en **euro (€)** par carte bancaire internationale (Apple Pay / Google Pay activables côté PSP). Les moyens de paiement locaux africains (ex. Mobile Money) et multi-devises sont différés en V2.

## 2. Fiscalité Auto-Entrepreneur, facturation PDF et mentions légales (`CAP-2`, `CAP-6`, `CAP-7`)

- **Régime TVA par défaut (Micro-entreprise)** : les prix sont affichés en euros nets à payer et le système opère par défaut en **franchise en base de TVA (`0 %`)**, avec mention légale obligatoire sur chaque facture PDF : **« TVA non applicable, art. 293 B du CGI »**.
- **Évolutivité TVA en admin** : un paramètre administrateur permet d'activer la TVA et de configurer le(s) taux applicable(s) (ex. `20 %` TTC/HT ventilés) sans redéploiement si l'auto-entreprise dépasse les seuils légaux ou change de régime.
- **Facture PDF conforme** : générée automatiquement à la confirmation du paiement CB (classique ou précommande), accessible depuis l'espace client (`CAP-7`), l'email de confirmation et le détail commande en admin (`CAP-6`). Contient : numéro séquentiel chronologique sans rupture, date d'émission, identité/adresse/SIRET de l'auto-entrepreneure, identité/adresse client, détail produits, frais de livraison, remise appliquée, mention `art. 293 B du CGI` (ou ventilation HT/TVA/TTC si TVA activée) et référence de paiement CB (ainsi que la mention de précommande et date d'expédition estimée le cas échéant).
- **Acceptation des CGV** : case à cocher explicite non pré-cochée acceptant les CGV avant le déclenchement du paiement CB, avec horodatage conservé sur la commande.

## 3. Conformité RGPD liée au paiement et aux comptes clients (`CAP-2`, `CAP-6`, `CAP-7`)

- **Parcours invité et minimisation** : l'achat en mode invité ne collecte que les données nécessaires à la commande et à la livraison/retrait ; la création de compte client reste facultative.
- **Séparation données bancaires / données boutique** : seule la référence transaction PSP et les métadonnées non sensibles (statut, 4 derniers chiffres éventuels) sont conservées côté boutique.
- **Droits des personnes** : tout client peut demander ou déclencher l'export de ses données ou la suppression/anonymisation de son profil ; l'anonymisation supprime sa liste de favoris en base, anonymise (ou supprime sur demande) l'auteur de ses avis produits publiés, et préserve uniquement les écritures comptables et factures légalement soumises à l'obligation de conservation (10 ans en France).
- **Information & traceurs** : accès permanent aux Mentions légales, CGV et Politique de confidentialité (`CAP-8`) ; seuls les cookies techniques strictement nécessaires au panier, à la session et à l'anti-fraude PSP sont actifs sans bannière de pistage publicitaire.

## 4. Notifications email transactionnelles — standards du marché (`CAP-7`)

| Événement déclencheur | Destinataire | Contenu minimal |
|---|---|---|
| **Commande / Précommande payée** | Client | Récapitulatif articles, statut (`Confirmée` ou **`Précommande — expédition estimée le ...`**), mode de livraison / retrait Toulouse, montant TTC/net, **facture PDF**, **lien sécurisé de suivi de commande/précommande** (accessible même en mode invité) ou accès compte. |
| **Paiement CB échoué / expiré** | Client | Information d'échec sans débit et lien pour retenter le paiement. |
| **Changement de statut : Expédiée / Prête au retrait** | Client | Avis d'expédition (avec numéro/lien de suivi si saisi) ou avis de disponibilité pour retrait à Toulouse. |
| **Commande annulée / remboursée** | Client | Confirmation d'annulation et avis de remboursement CB via PSP. |
| **Création de compte / mot de passe oublié** | Client | Bienvenue / lien de réinitialisation sécurisé à durée limitée. |
| **Nouvelle commande ou précommande payée** | Administrateur | Numéro, type (`Classique` / `Précommande`), client, articles, livraison/retrait et montant. |
| **Passage sous seuil de stock bas / quota précommande** | Administrateur | Produit concerné, SKU et stock ou quota restant. |
