# Règles des Bannières Structurées et Pages Informatives V1

Ce compagnon complète [SPEC.md](SPEC.md) (`CAP-8`) pour le périmètre éditorial V1 sans développeur (**Option B** : gabarits fixes éditables en administration, sans constructeur visuel libre).

## 1. Emplacements de bannières à champs fixes (`CAP-8`)

La mise en page est définie une fois dans l'application ; l'administrateur pilote le contenu, les visuels et la planification depuis son espace personnel :

| Emplacement | Champs éditables | Règles d'affichage |
|---|---|---|
| **Bandeau d'annonce haut de page** | Message texte court, lien optionnel, statut actif, `date_debut` / `date_fin` | Affiché en tête de boutique uniquement lorsqu'il est actif et dans sa fenêtre de dates. |
| **Bannière principale d'accueil (Hero carrousel)** | Lot de `1` à `3` slides éditables (image desktop/mobile, titre, sous-titre optionnel, libellé et URL du bouton d'action, ordre, statut actif, `date_debut` / `date_fin`) | Carrousel pleine largeur sous l'en-tête (`sheebytu.com`) remplaçant le visuel d'accueil sans déploiement (ex. « Collection Agendas 2027 »). |
| **Encarts « Collections » cliquables** | Lot prédéfini de `2` à `4` cartes `3:4` plein visuel (`3` par défaut sur accueil), image, titre, lien cible, ordre d'affichage, statut actif, `date_debut` / `date_fin` | Met en avant les collections phares (Agendas 2027, Calendriers 2027, Offres) sans modifier le code ni la grille graphique. |

## 2. Pages informatives essentielles pré-créées (`CAP-8`)

Les routes et emplacements de navigation existent nativement dans la boutique ; l'administrateur en édite le contenu (titre, texte structuré / enrichi simple et images) sans créer de nouvelles routes libres :

| Page fixe | Usage principal |
|---|---|
| **À propos** | Présentation de la créatrice, de sa démarche artisanale et de son service client. |
| **FAQ** | Réponses aux questions courantes (précommandes, délais de livraison, retrait Toulouse, paiement CB, retours, factures). |
| **Contact** | Coordonnées de contact, horaires et texte d'information autour du formulaire ou email de support. |
| **CGV** | Conditions Générales de Vente (incluant clauses précommande et livraison internationale/DROM) liées par lien obligatoire avant le paiement CB (`CAP-2`). |
| **Mentions légales & Confidentialité (RGPD)** | Informations légales obligatoires de l'entreprise (auto-entrepreneur, SIRET, mention TVA / art. 293 B CGI, hébergeur) et politique de confidentialité / gestion des données personnelles. |

## 3. Frontière V1 / évolution ultérieure

- **Inclus en V1** : modification illimitée du contenu et des visuels dans les emplacements et pages listés ci-dessus, avec prévisualisation ou publication immédiate.
- **Exclu en V1 (évolution V2)** : création dynamique de nouvelles pages d'atterrissage saisonnières à URL libre et constructeur visuel *drag-and-drop* de blocs de mise en page.
