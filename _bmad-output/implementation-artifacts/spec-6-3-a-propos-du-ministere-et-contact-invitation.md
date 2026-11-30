---
title: 'Story 6.3 : À propos du ministère et contact d''invitation'
type: 'feature'
created: '2026-12-01'
status: 'done'
baseline_commit: 'f609d9b96051a0774e4fade2d4847f606e92bce4'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-6-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** La page `/a-propos` décrit encore une maison d'agendas (« Notre vocation », atelier à Toulouse) et `/contact` n'offre aucun motif pour inviter la servante Déborah Giroux, poser une question au ministère ou confier un sujet de prière.

**Approach:** Remplacer le contenu par défaut de `/a-propos` par la vision, la mission et le fondement biblique fournis par le client, mettre à jour la ligne déjà enregistrée en base sans écraser une édition, et étendre le formulaire de contact à trois nouveaux motifs dont une fiche d'invitation.

## Boundaries & Constraints

**Always:**
- Contenu `a-propos` (titre `À propos de PARFUM DU CIEL`, sous-titre `Un ministère de femmes ouvert aux hommes`, description SEO) : sections « Notre vision » (soutenir les personnes brisées, en quête de reconstruction, et lever des acteurs de réveil pour enflammer le monde), « Le fondement biblique » (Psaumes 68:11, citation en `>`), « Notre mission » (restauration identitaire ; œuvres sociales pour l'orphelin, la veuve, l'indigent et la personne bafouée ; activités culturelles en France et à l'étranger ; séminaires, cérémonies, enseignements, débats et conférences ; coordination en fédération) et « Nous rejoindre » avec liens `/contact` et `/boutique`. Textes fournis par le client, corrigés seulement de l'orthographe ; le fragment peu lisible « ereven » est **omis** et signalé dans `Implementation Notes` pour validation. Source : `src/db/editorial-defaults.ts` (et `src/modules/editorial/defaults.ts` si ré-exporté).
- Base déjà seedée : migration SQL de données (générée avec `drizzle-kit generate --custom`) qui met à jour la ligne `a-propos` **uniquement si** son contenu est encore identique à l'ancien défaut (comparaison exacte du titre, du sous-titre, de la description et du corps), afin de ne jamais écraser une modification manuelle ; sans effet si la ligne est absente ou modifiée. `seed.ts` reste `onConflictDoNothing`.
- Contact : nouveaux motifs `invitation` (« Inviter la servante Déborah Giroux »), `question` (« Poser une question au ministère »), `priere` (« Confier un sujet de prière ») dans `CONTACT_SUBJECTS` / `CONTACT_SUBJECT_LABELS` (`src/lib/contact-subjects.ts`), sans retirer `commande`, `creation`, `rgpd`, `autre` ; `/contact?objet=invitation|question|priere` présélectionne le motif. Pour `invitation`, champs supplémentaires validés par Zod (nom de l'événement, date souhaitée, lieu, nombre approximatif de participants, tous bornés) ajoutés au message sous forme de lignes libellées côté serveur ; **aucun changement de schéma**. L'envoi existant à l'adresse d'alerte, la limitation de débit et l'anti-spam restent inchangés.
- Accessibilité : formulaire étiqueté, erreurs `aria-live`, cibles `>= 44×44 px`, aucun débordement à `320`/`375`/`1280 px`.

**Never:**
- Modification du schéma ou création de pages ; ajout de contenus non fournis (équipe, témoignages, vidéo) ; édition des pages en administration (Épic 4/7) ; suppression d'un ancien motif de contact.
- Écrasement d'une page `a-propos` modifiée à la main.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Base neuve | seed jamais lancé | Contenu par défaut ministère affiché | N/A |
| Ligne seedée intacte | `a-propos` = ancien défaut | Migration la remplace par le nouveau contenu | N/A |
| Ligne modifiée | `a-propos` éditée | Migration ne la touche pas | N/A |
| Invitation | motif `invitation` + champs | Message composé (événement, date, lieu, participants) envoyé comme aujourd'hui | Champs invalides -> erreurs par champ |
| Motifs ministère | `question`, `priere` | Envoyés avec leur libellé | N/A |
| Présélection | `/contact?objet=invitation` | Motif présélectionné et fiche affichée | Valeur inconnue -> motif par défaut |
| Anciens motifs | `commande`, `rgpd`, etc. | Inchangés | N/A |

</frozen-after-approval>

## Code Map

- `src/db/editorial-defaults.ts` (+ `src/modules/editorial/defaults.ts`) -- nouveau contenu `a-propos`.
- `drizzle/0011_*` (migration SQL personnalisée de données) -- remplacement conditionnel ; l'ancien défaut est l'actuel contenu de `a-propos` ci-dessus.
- `src/lib/contact-subjects.ts`, `src/modules/editorial/{schema.ts,index.ts}`, `src/components/storefront/formulaire-contact.tsx`, `src/app/(storefront)/(pages-fixes)/contact/page.tsx` -- motifs, champs d'invitation, composition du message, présélection (`resolveInitialContactSubject`).
- `tests/unit/{editorial-module.test.ts,editorial-ui.test.tsx}`, `tests/e2e/editorial.spec.ts`, `tests/e2e/shell.spec.ts` -- adapter les assertions sur l'ancien « À propos » et couvrir la matrice (migration conditionnelle testée en Postgres).

## Tasks & Acceptance

**Execution:**
- [x] `src/db/editorial-defaults.ts`, `drizzle/0011_*` -- nouveau contenu et mise à jour conditionnelle de la ligne seedée -- `FR33`.
- [x] `src/lib/contact-subjects.ts`, `src/modules/editorial/*`, `src/components/storefront/formulaire-contact.tsx`, `contact/page.tsx` -- motifs et fiche d'invitation -- `FR33`/`AD-11`.
- [x] `tests/unit/*`, `tests/e2e/*` -- matrice complète, migration idempotente et non destructive -- `NFR10`.

**Acceptance Criteria:**
- Given une base seedée avec l'ancien contenu, when la migration s'exécute, then `/a-propos` présente la vision, le fondement biblique et la mission ; et une page déjà modifiée reste intacte.
- Given la page `/contact`, when la visiteuse choisit « Inviter la servante Déborah Giroux » et remplit la fiche, then la demande est envoyée avec l'événement, la date, le lieu et les participants, et les motifs existants fonctionnent comme avant.

## Implementation Notes

- Le fragment peu lisible « ereven » du texte client a été omis ; à faire valider par le client.
- Le verset cité (Psaumes 68:11, version Louis Segond révisée) a été rédigé par l'implémentation : à confirmer avec le client.
- Fiche d'invitation : nom de l'événement, date et lieu obligatoires ; participants facultatif ; ajoutés au message en lignes libellées.

## Spec Change Log

## Review Triage Log

| ID | Couche | Emplacement | Verdict | Route | Preuve |
|---|---|---|---|---|---|
| IMPL-note | implémentation | texte de Psaumes 68:11 écrit par le sous-agent | high | patch | Le brief du client donne le texte exact (« Le Seigneur dit une parole, et les messagères de bonnes nouvelles sont une grande armée ») ; aligner `editorial-defaults.ts` et la migration 0011 (non déployée) sur ce texte, identique à `ministry-content.ts`. |
| BH-1 / EC-1 | blind-hunter, edge-case | `eventAttendees` accepte `0` | medium | patch | Le message d'erreur dit « entier positif » mais la validation serveur accepte `0` ; exiger une valeur `>= 1`. |
| BH-2 / EC-2 | blind-hunter, edge-case | `eventDate` texte libre | medium | patch | Un envoi direct stocke n'importe quel texte comme date souhaitée ; valider le format `AAAA-MM-JJ` et une date calendaire réelle. |
| EC-4 | edge-case | `composeContactMessage` appelé deux fois | low | patch | Correction directe : calculer une fois avant l'enregistrement et réutiliser pour la base et l'email. |
| EC-6 | edge-case | erreurs d'invitation conservées après changement de motif | low | patch | Correction directe : les effacer quand le motif change. |
| VG-1 | verification-gap | message composé jamais testé via `submitContactRequest` | high | patch | Revenir à `data.message` dans la base ou l'email laisse tous les tests verts : les détails d'invitation seraient validés puis perdus. |
| VG-2 | verification-gap | test de migration ignoré sans base, hors CI | high | patch | Une faute dans les littéraux de l'ancien défaut rend la migration muette sans qu'aucun test n'échoue ; garde CI comme `checkout-cron.test.ts` et fichier ajouté à l'étape Postgres du workflow. |
| BH-6 | blind-hunter | sujets de prière : données sensibles sans mention | medium | defer | Une demande de prière révèle une conviction religieuse (donnée sensible, RGPD art. 9) : mention de consentement et durée de conservation à rédiger avec le client (`deferred-work.md`). |
| BH-3 / BH-4 | blind-hunter | message composé > 3000, détails non structurés | low | reject | Colonne `text` sans limite ; choix du spec (pas de migration de schéma). |
| BH-5 | blind-hunter | « Référence commande : Aucune » et motif par défaut `commande` dans l'email | low | reject | Gabarit d'email existant, hors périmètre ; aucun effet fonctionnel. |
| BH-7 / BH-9 | blind-hunter | migration fragile (CRLF), lignes éditées conservées, `down` absent | low | reject | Comportement voulu : ne jamais écraser une édition ; pas de retour arrière pour une migration de données. |
| BH-8 / BH-10 | blind-hunter | focus sur champ invalide, constantes de nom, apostrophes, traduction biblique | low | reject | Sans effet défectueux. |
| EC-3 / EC-5 | edge-case | type non texte, champs d'événement ignorés hors invitation | low | reject | Comportement voulu et sans conséquence. |
| EC-7 / EC-8 | edge-case | cache de `/a-propos`, limite de débit comptant les refus | low | reject | Page rendue à la demande ; comportement existant du formulaire. |
| EC-claim (tests adaptés, 320 px, contenu retiré) | edge-case | cases du spec, débordement avec erreurs | low | reject | Aucun test ne supposait l'ancien contenu (grep) ; débordement contrôlé par les trois projets Playwright ; suppression voulue. |

## Design Notes

- La migration compare les valeurs exactes de l'ancien défaut plutôt qu'une date : tant qu'aucune édition n'existe (l'éditeur admin n'est pas livré), elle met à jour toutes les bases déjà seedées, et elle devient sans effet dès la première modification manuelle.
- Les champs de la fiche d'invitation sont ajoutés au message pour éviter une migration de schéma dans ce lot ; une colonne dédiée pourra suivre si l'administration doit les filtrer.

## Verification

**Commands:**
- `pnpm db:generate --custom` (migration de données) puis `pnpm db:migrate` -- expected: migration appliquée sans erreur, idempotente.
- `pnpm typecheck && pnpm lint && pnpm test` -- expected: 0 erreur, tests verts.
- `node --env-file=.env ./node_modules/vitest/vitest.mjs run tests/unit/editorial-module.test.ts tests/unit/editorial-ui.test.tsx tests/unit/ad1-boundaries.test.ts` -- expected: 100 % vert, 0 skippé.
- `pnpm build && pnpm exec playwright test tests/e2e/editorial.spec.ts tests/e2e/shell.spec.ts --workers=2` -- expected: build OK, E2E verts sur 3 viewports.
