-- Données : remplace l'ancien contenu par défaut de /a-propos uniquement s'il n'a pas été modifié.
UPDATE "editorial_pages" SET
  "title" = 'À propos de PARFUM DU CIEL',
  "subtitle" = 'Un ministère de femmes ouvert aux hommes',
  "seo_description" = $ap$Découvrez la vision, la mission et le fondement biblique du ministère PARFUM DU CIEL, un ministère de femmes ouvert aux hommes.$ap$,
  "body_markdown" = $ap$## Notre vision

Soutenir les personnes brisées, en quête de reconstruction, et lever des acteurs de réveil pour enflammer le monde.

## Le fondement biblique

> « Le Seigneur dit une parole, et les messagères de bonnes nouvelles sont une grande armée »
>
> — Psaumes 68:11

## Notre mission

- **Restauration identitaire** : aider chacune et chacun à retrouver qui il est en Dieu.
- **Œuvres sociales** : venir en aide à l'orphelin, à la veuve, à l'indigent et à la personne bafouée.
- **Activités culturelles** : en France et à l'étranger.
- **Séminaires, cérémonies, enseignements, débats et conférences.**
- **Coordination en fédération** : œuvrer ensemble avec d'autres acteurs.

## Nous rejoindre

Vous pouvez [nous écrire ou inviter la servante Déborah Giroux](/contact?objet=invitation), ou [découvrir la boutique du ministère](/boutique).$ap$,
  "updated_at" = now()
WHERE "slug" = 'a-propos'
  AND "title" = $ap$À propos de PARFUM DU CIEL$ap$
  AND "subtitle" = $ap$Ministère des Femmes — Agendas et calendriers 2027 illustrés à la main$ap$
  AND "seo_description" = $ap$Découvrez la maison PARFUM DU CIEL — Ministère des Femmes, nos créations papier 2027 illustrées à la main et notre atelier à Toulouse.$ap$
  AND "body_markdown" = $ap$## Notre vocation

**PARFUM DU CIEL — Ministère des Femmes** édite en petites séries des agendas et calendriers 2027 pensés pour accompagner votre quotidien avec beauté, clarté et recueillement.

Chaque illustration est dessinée à la main avant d'être mise en page sur un papier sélectionné pour sa tenue et sa douceur d'écriture.

---

## Une fabrication soignée, en séries limitées

- **Illustrations originales** : des créations exclusives pour le millésime 2027.
- **Éditions numérotées et petites séries** : nous produisons à taille humaine afin d'éviter le gaspillage.
- **Atelier à Toulouse** : préparation de vos colis et remise en main propre offerte sur rendez-vous.

> « Prendre le temps d'écrire, d'organiser ses journées et de garder trace de ce qui compte. »

## Où nous retrouver

Vous pouvez [parcourir nos collections 2027](/collections/toutes) ou [nous écrire via la page contact](/contact) pour toute question sur une création ou un retrait à Toulouse.$ap$;
