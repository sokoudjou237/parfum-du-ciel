# Règles de Prix, Promotions, Livraison, Précommandes et Stocks

Ce compagnon complète [SPEC.md](SPEC.md) en précisant les règles métier détaillées pour les promotions (`CAP-1`, `CAP-4`), la livraison multi-zones et le retrait local (`CAP-2`, `CAP-4`), les précommandes (`CAP-9`) et la gestion transactionnelle des stocks (`CAP-2`, `CAP-5`).

## 1. Catalogue simple & promotions (`CAP-1`, `CAP-3`, `CAP-4`)

- **Produits simples uniquement** : chaque agenda 2027, calendrier 2027 ou futur accessoire déjà pré-personnalisé par la créatrice est une fiche produit autonome (SKU, prix, poids unitaire, **format/gabarit d'expédition**, photos, description, catégorie(s), mode vente classique ou précommande). Aucune déclinaison multi-variantes ni personnalisation client à la commande.
- **Formats promotionnels configurables sans développeur** :

| Mécanisme | Portée | Règles d'application |
|---|---|---|
| **Prix barré** | Produit | Affiche le prix public d'origine barré à côté du prix remisé sur la fiche et dans le panier. |
| **Remise en pourcentage (`%`)** | Produit ou catégorie | Calcule une réduction proportionnelle plafonnée à 100 % du prix hors livraison. |
| **Remise en montant fixe (`€`)** | Produit, catégorie ou panier | Déduit un montant fixe sans jamais rendre le sous-total négatif (plancher à `0,00 €`). |
| **Code promo** | Panier | Saisi et validé au panier/checkout (usage global ou par client, non cumulable par défaut sauf règle explicite). |
| **Dates de validité** | Campagne / code | Horodatage optionnel `date_debut` / `date_fin` activant et désactivant automatiquement la promotion côté boutique. |

## 2. Frais de livraison, zones géographiques & retrait local (`CAP-2`, `CAP-4`)

L'administratrice paramètre librement ses options et grilles tarifaires depuis son espace personnel pour couvrir sa clientèle locale, métropolitaine, ultramarine et internationale :

| Zone / Mode | Usage couvert | Règles au checkout |
|---|---|---|
| **Retrait / Remise en main propre — Toulouse** | Remise directe sur place pour les clients toulousains | Option à **`0,00 €`** sélectionnable au checkout (avec consignes/point de retrait affichés) ; aucune adresse de livraison transporteur requise ou frais de port annulés. |
| **France métropolitaine** (ex. Paris, national) | Livraison Standard, Express ou Point Relais | Tarification selon **destination, poids, format des produits et mode d'expédition** (avec franco de port activable selon seuil). |
| **Outre-mer / La Réunion (DROM)** | Expéditions dédiées vers l'Île de la Réunion (et DROM) | Grille tarifaire distincte selon **destination, poids, format des produits, mode d'expédition et éventuels frais douaniers/octroi de mer** (supplément configurable ou mention explicite avant paiement). |
| **International** (Île Maurice, Madagascar, Afrique, Monde) | Expéditions hors France/DROM | Grille par **destination, poids, format des produits, mode d'expédition et éventuels frais douaniers** (supplément configurable par zone + mention claire des droits éventuels à l'arrivée si non précollectés ; zone désactivable si hors périmètre temporaire). |

- Le montant total débité vaut toujours : `Sous-total produits remisé + Frais de livraison (destination, poids, format, mode, éventuels frais douaniers de zone)` (calcul serveur autoritaire avant création de la session PSP).

## 3. Précommandes (Préventes) et transition vers la vente classique (`CAP-9`)

Conçu pour lancer les ventes avant l'arrivée physique des lots (ex. 300 agendas répartis entre 100 par avion et 200 par bateau ; ~100–200 calendriers 2027) :

| Propriété / Règle | Comportement |
|---|---|
| **Activation par produit** | Chaque fiche possède un mode `CLASSIQUE` ou `PRECOMMANDE` pilotable en administration. |
| **Quota attendu & date estimée** | En mode `PRECOMMANDE`, l'administratrice saisit un **quota maximal précommandable** (ex. `300`) et une **fenêtre/date d'expédition estimée** (ex. « Expédition prévue à partir de ... »), affichée clairement sur la fiche, le panier et l'email de confirmation. |
| **Encaissement immédiat** | La précommande déclenche un **paiement CB immédiat** en euro (€), bloque le quota via réservation temporaire atomique pendant le paiement, et crée la commande en statut distinct `PRECOMMANDE_PAYEE` (« En attente d'arrivage »). |
| **Arrivage partiel ou total** | Lors de la réception d'un lot (ex. vague 1 avion de 100 puis vague 2 bateau de 200), l'administratrice enregistre le stock réel et bascule le produit en `CLASSIQUE` lorsque le stock disponible devient immédiat, ou ajuste le quota restant sans perdre les précommandes en cours. |

## 4. Gestion et réservation temporaire des stocks (`CAP-2`, `CAP-5`, `CAP-9`)

La disponibilité d'achat repose sur un compteur atomique unifié (`stock_physique` en mode `CLASSIQUE`, `quota_precommande_restant` en mode `PRECOMMANDE`) :

```text
disponible_vente = capacite_mode_actif - somme(reservations_actives)
```

| État / Transition | Déclencheur | Effet sur le stock / quota |
|---|---|---|
| **Consultation & panier** | Ajout au panier | Vérification de disponibilité ; aucune réservation bloquante avant l'initiation du paiement CB. |
| **Réservation temporaire** | Clic « Payer par CB » | Verrouillage atomique de la quantité demandée avec un **TTL paramétrable en administration** (plage recommandée **5 à 10 minutes**, **`10 minutes` initialement par défaut**). Refus immédiat avant paiement si `disponible_vente < quantité`. |
| **Affichage « Temporairement indisponible »** | `disponible_vente == 0` et `reservations_actives > 0` | Les autres visiteurs voient le produit signalé **« Temporairement indisponible »** (et non épuisé définitivement) tant que des unités restent bloquées dans des sessions de paiement en cours ; si elles expirent ou échouent, les unités redeviennent immédiatement disponibles. |
| **Confirmation paiement** | Webhook PSP `payment_succeeded` (idempotent) | Décrémentation définitive de `stock_physique` (ou du quota restant en `PRECOMMANDE`), clôture de la réservation et émission de la commande et facture PDF. |
| **Échec, annulation ou expiration** | Webhook `payment_failed`, annulation ou dépassement du TTL | Libération automatique de la réservation sans modifier le stock ou quota physique. |
| **Ajustement manuel admin** | Modification directe en back-office | Met à jour la quantité/quota et journalise l'écart ; passage immédiat à « Épuisé » si `capacite_mode_actif <= 0`. |
| **Rupture & seuil bas** | `capacite_mode_actif == 0` (aucune réservation active) / `<= seuil_alerte` | Blocage strict de l'achat avec mention **« Épuisé »** dès `0` disponible réel (y compris lorsque le quota de précommande est atteint) et alerte email administrateur au franchissement du seuil bas. |
