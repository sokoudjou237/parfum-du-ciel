---
title: "Revue de vérification web — Versions, compatibilité et tarification (PARFUM DU CIEL)"
date: "2026-11-27"
reviewer: "finalize_reviewers #1 (web verification)"
targets:
  - ARCHITECTURE-SPINE.md
  - cost-and-infra-summary.md
status: completed
---

# Revue de vérification web — Versions, compatibilité et tarification

Audit factuel des versions épinglées, de la compatibilité inter-paquets/runtimes et des grilles tarifaires/limites figurant dans [ARCHITECTURE-SPINE.md](file:///Users/loicsokoudjou/Documents/projets/comm/_bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/ARCHITECTURE-SPINE.md) et [cost-and-infra-summary.md](file:///Users/loicsokoudjou/Documents/projets/comm/_bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/cost-and-infra-summary.md), conformément au premier contrôle `finalize_reviewers` de [customize.toml](file:///Users/loicsokoudjou/Documents/projets/comm/.agents/skills/bmad-architecture/customize.toml).

## Synthèse exécutive

| Sévérité | Nombre | Constat principal |
|---|---:|---|
| **Critical** | **0** | Toutes les versions épinglées dans `## Stack` existent réellement fin novembre 2026 et les barèmes Stripe/R2/Resend/Vercel sont globalement exacts. |
| **High** | **5** | `@react-email/components` (`1.0.12`) est déprécié au profit de `react-email` (`6.x`) ; `S3Client` (`3.1178.0`) casse les uploads présignés R2 sans `requestChecksumCalculation: 'WHEN_REQUIRED'` ; PostgreSQL `19.0` (sorti le 19/11/2026) impose `/var/lib/postgresql` + un `pg_dump` v19 dans `AD-10` ; Coolify + `prod` + `staging` + builds Next.js sur 4 Go (`CX23`) exposent à des OOM ; Node.js `26.13.0` doit être relevé à `26.13.1` LTS (patch CVE HTTP/2 & TLS). |
| **Medium** | **5** | Breaking changes `TypeScript 6.0.2` (`types: []`, `baseUrl` déprécié) ; remplacement `middleware.ts` → `proxy.ts` sous Next.js 16 ; règles de compatibilité `drizzle-orm 0.45.4` + `Zod 4.6.7` + `postgres 4.1.1` + `@better-auth/drizzle-adapter 1.7.28` ; alias `canvas` Turbopack éventuel pour `@react-pdf/renderer 4.9.0` ; formulation prix/IPv4/Backups vs Snapshots et absence de TVA (`20 %`) auto-entrepreneur sur Hetzner `CX23`. |
| **Low** | **5** | Coolify stable déjà en `v4.7.x` (vs `4.6.x`) ; léger écart de version patch `@aws-sdk/client-s3` (`3.1178.0`) vs `s3-request-presigner` (`3.1177.0`) ; conversion USD/EUR Resend Pro (`~18 €` vs `~19 €`) ; précision R2 free tier (classe Standard uniquement) ; précision fiscale Stripe sur CA brut micro-entreprise et disponibilité `CX23`. |

---

## Findings priorisés

### Critical

*(Aucun constat `Critical` — aucune version fictive ou incompatibilité irréconciliable détectée.)*

---

### High

#### [H-1] `@react-email/components` (`1.0.12`) est officiellement déprécié depuis React Email 6.0
- **Cible :** [ARCHITECTURE-SPINE.md — `## Stack` (l. 152), `src/infra/resend/` (l. 307)](file:///Users/loicsokoudjou/Documents/projets/comm/_bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/ARCHITECTURE-SPINE.md#L152)
- **Valeurs vérifiées :**
  - **`react-email` `6.0.0`** (publié en avril 2026, branche active **`6.11.x`**) a unifié tous les paquets `@react-email/components`, `@react-email/render` et `@react-email/tailwind` dans le paquet unique **`react-email`**.
  - **`@react-email/components` `1.0.12`** est la dernière version héritée et est officiellement marquée **`deprecated` (« Package no longer supported »)** sur npm.
  - Avec `React 19.3.1` et `resend 6.40.0`, conserver `@react-email/components@1.0.12` expose à des erreurs de `peerDependencies` (`ERESOLVE`) et à l'absence de `@react-email/render` si `resend.emails.send({ react })` est appelé sans installation explicite de `react-email` / `@react-email/render`.
- **Action recommandée :** Remplacer `@react-email/components 1.0.12` par **`react-email` (`^6.11.x`)** dans `## Stack` et importer composants + `render` depuis `'react-email'` (ou installer explicitement `@react-email/render` si requis par le bundler standalone).

#### [H-2] `@aws-sdk/client-s3` (`3.1178.0`) casse les URLs présignées Cloudflare R2 sans désactivation des checksums par défaut
- **Cible :** [ARCHITECTURE-SPINE.md — `AD-8` (l. 100–103), `## Stack` (l. 153–154), `src/infra/r2/` (l. 306)](file:///Users/loicsokoudjou/Documents/projets/comm/_bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/ARCHITECTURE-SPINE.md#L100-L103)
- **Valeurs vérifiées :**
  - Depuis `@aws-sdk/client-s3 >= 3.729.0` (ce qui inclut `3.1178.0` et `@aws-sdk/s3-request-presigner 3.1177.0`), le SDK active par défaut le calcul d'intégrité (`CRC32` / en-tête `x-amz-checksum-crc32`) sur les requêtes et URLs présignées `PutObjectCommand`.
  - La couche de compatibilité S3 de **Cloudflare R2** rejette ces URLs présignées ou échoue en `SignatureDoesNotMatch` / `501 NotImplemented` lors d'un upload direct depuis le navigateur (`AD-8`) si l'option client n'est pas surchargée.
- **Action recommandée :** Imposer explicitement dans la règle d'adaptateur `src/infra/r2/` :
  - `requestChecksumCalculation: 'WHEN_REQUIRED'`
  - `responseChecksumValidation: 'WHEN_REQUIRED'`

#### [H-3] PostgreSQL `19.0` (sorti le 19/11/2026) : volume Docker cassant (`/var/lib/postgresql`) et risque d'échec `pg_dump` (`AD-10`)
- **Cible :** [ARCHITECTURE-SPINE.md — `AD-10` (l. 113), `## Stack` (l. 141), Topologie (l. 168–180)](file:///Users/loicsokoudjou/Documents/projets/comm/_bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/ARCHITECTURE-SPINE.md#L113)
- **Valeurs vérifiées :**
  - **Date de sortie :** PostgreSQL `19.0` est sorti le **19 novembre 2026** (8 jours avant l'audit — version `.0` très récente).
  - **Rupture Docker / Coolify (héritée de PG 18+) :** Les images Docker officielles `postgres:18` et `postgres:19` exigent désormais un point de montage persistant sur **`/var/lib/postgresql`** (avec `PGDATA` versionné sous `/var/lib/postgresql/19/docker`). Monter le volume sur l'ancien chemin `/var/lib/postgresql/data` provoque un arrêt immédiat du conteneur au démarrage (`Error: in 18+, these Docker images are configured...`).
  - **Rupture `pg_dump` (`AD-10`) :** `pg_dump` exige une version majeure client `>=` version majeure serveur (`19`). Si la tâche planifiée Coolify invoque `pg_dump` depuis le conteneur applicatif Node/Debian ou l'hôte (qui embarquent généralement un client PG 16/17), la sauvegarde quotidienne échoue avec **`pg_dump: error: aborting because of server version mismatch`**.
- **Action recommandée :**
  1. Documenter explicitement le montage `/var/lib/postgresql` dans Coolify.
  2. Exécuter le job `pg_dump` (`AD-10`) directement dans le conteneur `postgres:19` (ou via un conteneur éphémère `postgres:19`) plutôt que depuis le conteneur Next.js.
  3. Évaluer s'il est plus prudent en production de démarrer sur **PostgreSQL `18.x`** (mature depuis plus d'un an et déjà compatible avec les mêmes règles) plutôt qu'une `.0` sortie il y a 8 jours, sauf besoin explicite d'une fonctionnalité de PG 19.

#### [H-4] Saturation mémoire (OOM) sur un unique VPS Hetzner `CX23` (`4 Go RAM`) avec Coolify + `staging` + `production` + builds Next.js 16
- **Cible :** [ARCHITECTURE-SPINE.md — `AD-10` (l. 113), Topologie (l. 166–169)](file:///Users/loicsokoudjou/Documents/projets/comm/_bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/ARCHITECTURE-SPINE.md#L113) et [cost-and-infra-summary.md — §1 (l. 18)](file:///Users/loicsokoudjou/Documents/projets/comm/_bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/cost-and-infra-summary.md#L18)
- **Valeurs vérifiées :**
  - **Coolify v4** demande `2 Go RAM` minimum uniquement pour son plan de contrôle (Coolify + son propre PostgreSQL + Redis + Traefik), et **`>= 4 Go RAM` recommandés** dès qu'on y ajoute des applications et bases de données.
  - Empiler sur **4 Go de RAM physiques** : Coolify + Traefik + Next.js `production` + PostgreSQL 19 `production` + Next.js `staging` + PostgreSQL 19 `staging` laisse une marge faible ; lors d'un `next build` (Next.js 16 Turbopack + TypeScript 6.0), les pics mémoire montent à **2–4 Go** et déclenchent l'**OOM Killer** Linux (pouvant tuer PostgreSQL en production).
- **Action recommandée :** Ajouter explicitement aux prérequis d'exploitation (`AD-10` / lot 1) :
  1. Un fichier **swap de 4 Go** (`vm.swappiness=10`) sur le VPS `CX23`.
  2. **`NODE_OPTIONS=--max-old-space-size=2048`** en build (ou mieux : **construire les images Docker en CI GitHub Actions** et déployer par registre GHCR pour zéro pic CPU/RAM sur le VPS).
  3. Le bornage mémoire des conteneurs (`shared_buffers` PostgreSQL à `128–256 Mo` + limites mémoire Docker).

#### [H-5] Node.js `26.13` : relever le minimum à `26.13.1` LTS (correctifs CVE HTTP/2 & TLS)
- **Cible :** [ARCHITECTURE-SPINE.md — `## Stack` (l. 133)](file:///Users/loicsokoudjou/Documents/projets/comm/_bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/ARCHITECTURE-SPINE.md#L133)
- **Valeurs vérifiées :**
  - Node.js `26` (**Lithium**) est bien entré en **Active LTS** le **28 octobre 2026** avec la version `26.13.0` (maintenance jusqu'au **30 avril 2029**).
  - Toutefois, **`26.13.1` LTS** (publiée le **11 novembre 2026**) est une **release de sécurité** corrigeant plusieurs CVE High/Medium sur `http2`, `http` et `tls` (dont `CVE-2026-123863`, `CVE-2026-123865`, `CVE-2026-123866`, `CVE-2026-123874`, `CVE-2026-123871`, `CVE-2026-123864`, `CVE-2026-123872`, `CVE-2026-126051`, `CVE-2026-123877`) et mettant à jour `undici` (`8.12.4`), `llhttp` (`9.4.4`), `brotli` (`1.2.1`) et `sqlite` (`3.54.1`).
  - Note Linux Docker : les binaires officiels Node.js 26 sont liés dynamiquement à `libatomic` (à vérifier/installer si image Alpine/Bookworm minimaliste).
- **Action recommandée :** Épingler **`Node.js >= 26.13.1 LTS (Lithium)`** (image `node:26.13.1-bookworm-slim` ou `alpine` avec vérification `libatomic`).

---

### Medium

#### [M-1] TypeScript `6.0.2` : changements cassants `tsconfig.json` (`types: []`, `baseUrl`, `rootDir`)
- **Cible :** [ARCHITECTURE-SPINE.md — `## Stack` (l. 136)](file:///Users/loicsokoudjou/Documents/projets/comm/_bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/ARCHITECTURE-SPINE.md#L136)
- **Valeurs vérifiées :**
  - `TypeScript 6.0.2` existe bien (version passerelle avant TypeScript 7.0 en Go), mais TS 6.0 introduit trois changements de défauts cassants :
    1. **`types` vaut désormais `[]` par défaut** (au lieu de charger automatiquement tout `node_modules/@types/*`) : il faut déclarer explicitement `"types": ["node"]` (et les types globaux requis en test si besoin) sous peine d'erreurs `process is not defined`.
    2. **`baseUrl` est déprécié** : les alias `"paths": { "@/*": ["./src/*"] }` doivent fonctionner **sans** `"baseUrl": "."`.
    3. **`rootDir` vaut `.` par défaut** et `strict: true` est activé par défaut.
- **Action recommandée :** Consigner ces 3 contraintes dans `Consistency Conventions` pour l'initialisation `tsconfig.json`.

#### [M-2] Next.js `16.4.6` : convention `proxy.ts` remplace `middleware.ts` (alignement Better Auth 1.7)
- **Cible :** [ARCHITECTURE-SPINE.md — `AD-6` (l. 93), `## Stack` (l. 134), Arborescence (l. 264–317)](file:///Users/loicsokoudjou/Documents/projets/comm/_bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/ARCHITECTURE-SPINE.md#L134)
- **Valeurs vérifiées :**
  - `Next.js 16.4.6` est confirmé comme version patch stable de la branche 16.4 (`16.5.0-canary` actif).
  - Dans Next.js 16, **`middleware.ts` est déprécié et remplacé par `proxy.ts`** (fonction exportée `proxy`, exécutée par défaut sur le runtime **Node.js**).
  - La documentation officielle Better Auth v1.7 recommande d'utiliser `proxy.ts` avec `getCookieCache` uniquement pour la redirection optimiste, tout en conservant la vérification autoritaire `auth.api.getSession` dans les Server Components, Server Actions et Route Handlers (`AD-6` respecte déjà ce principe côté `/admin/(protected)` et API).
- **Action recommandée :** Préciser l'usage de `src/proxy.ts` (et non `middleware.ts`) dans l'arborescence et les conventions Next.js 16.

#### [M-3] Matrice de compatibilité `Drizzle ORM 0.45.4` + `Zod 4.6.7` + `postgres 4.1.1` + `Better Auth 1.7.28`
- **Cible :** [ARCHITECTURE-SPINE.md — `## Stack` (l. 140, 142–146)](file:///Users/loicsokoudjou/Documents/projets/comm/_bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/ARCHITECTURE-SPINE.md#L140-L146)
- **Valeurs vérifiées :**
  - **`drizzle-orm 0.45.4`** (octobre 2026), **`drizzle-kit 0.31.11`**, **`postgres 4.1.1`** (branche v4 de `postgres.js`), **`zod 4.6.7`**, **`better-auth 1.7.28`** et **`@better-auth/drizzle-adapter 1.7.28`** existent tous aux versions exactes citées.
  - **Piège 1 (`drizzle-zod` vs `drizzle-orm/zod`) :** La validation Zod v4 passe nativement par **`import { ... } from 'drizzle-orm/zod'`** (intégré à `drizzle-orm 0.45.4`). Le paquet autonome `drizzle-zod` est déprécié et verrouille une `peerDependency` `zod: ^3.25.1` provoquant un échec `ERESOLVE` avec `zod@4.6.7`.
  - **Piège 2 (`postgres 4.1.1` + Drizzle `0.45.4`) :** Drizzle `0.45` supporte `postgres` v4 (`4.1.1`) mais a supprimé les surchargeurs globaux de parseurs sur `postgres-js` : aucun contournement manuel `JSON.stringify()` ne doit être ajouté dans `sql` (risque de double sérialisation) ; utiliser `sql.param()` pour les tableaux JSON.
  - **Piège 3 (`@better-auth/drizzle-adapter 1.7.28`) :** L'usage du paquet scopé `@better-auth/drizzle-adapter` (aligné `1.7.28` avec `better-auth`) et de `nextCookies()` (`better-auth/next-js`) est correct. En revanche, les plages `peerDependencies` strictes de `better-auth` / `@better-auth/drizzle-adapter` sur `drizzle-orm` et `zod` peuvent déclencher des avertissements ou refus `ERESOLVE` sous `npm` strict (moins bloquants avec `pnpm` / `overrides`).
- **Action recommandée :** Interdire l'installation du paquet séparé `drizzle-zod` (utiliser `drizzle-orm/zod`), documenter les règles `postgres` v4 et valider l'arbre `peerDependencies` dès l'initialisation du projet (ou recommander `pnpm`).

#### [M-4] `@react-pdf/renderer 4.9.0` sous Next.js 16 Turbopack : alias `canvas` éventuel & instance React unique
- **Cible :** [ARCHITECTURE-SPINE.md — Consistency Conventions (l. 126), `## Stack` (l. 150)](file:///Users/loicsokoudjou/Documents/projets/comm/_bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/ARCHITECTURE-SPINE.md#L126)
- **Valeurs vérifiées :**
  - `@react-pdf/renderer 4.9.0` existe et supporte React 19 (depuis `4.1.0+`).
  - Next.js 15/16 inclut déjà `@react-pdf/renderer` dans sa liste `serverExternalPackages` par défaut ; le déclarer explicitement avec `@react-pdf/pdfkit` + `runtime = 'nodejs'` reste une bonne défense en `output: 'standalone'`.
  - Toutefois, sous **Turbopack** (défaut Next.js 16), la dépendance Yoga/canvas peut nécessiter un `resolveAlias: { canvas: './empty-module.ts' }` dans `next.config.ts` si le graphe de résolution l'atteint, et toute duplication de `react` dans `node_modules` provoque `TypeError: Cannot read properties of undefined (reading 'S')`.
- **Action recommandée :** Prévoir un test de smoke build `next build` (`output: 'standalone'`) sur la route `/api/invoices/[orderNumber]` dès le lot 1.

#### [M-5] Hetzner Cloud `CX23` : précision tarifaire IPv4 incluse, confusion « snapshots » vs « backups » et omission de la TVA (`20 %`)
- **Cible :** [cost-and-infra-summary.md — §1 (l. 18, 26)](file:///Users/loicsokoudjou/Documents/projets/comm/_bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/cost-and-infra-summary.md#L18)
- **Valeurs vérifiées :**
  - **`CX22` vs `CX23` :** Le `CX22` (`3,79 € HT/mois` historique) est **retiré/déprécié**. Son successeur actif est bien le **`CX23`** (`2 vCPU` partagés, `4 Go RAM`, `40 Go NVMe`, `20 To` trafic UE).
  - **Tarif exact EU post-hausses 2026 (juin 2026) :** **`5,49 € HT / mois`** sans IPv4 (IPv6-only), ou **`5,99 € HT / mois`** (**IPv4 principale incluse**, soit `+0,50 € HT/mois`).
  - **Écarts dans `cost-and-infra-summary.md` :**
    1. Écrire `~6 à 8 € HT / mois` **et** `(+ IPv4 ~0,50 € HT/mois)` laisse croire que l'IPv4 s'ajoute à la fourchette `6–8 €`, alors que **`5,99 € HT/mois` inclut déjà l'IPv4**.
    2. L'option à **`+20 %`** (`~1,10 à 1,20 € HT/mois` pour 7 sauvegardes journalières rotatives) s'appelle **Backups automatiques** chez Hetzner — les **Snapshots** manuels sont facturés à l'espace compressé consommé (**`0,0143 € / Go / mois`**).
    3. **Impact TVA auto-entrepreneur :** Une créatrice en **micro-entreprise sous franchise en base de TVA** (art. 293 B du CGI) ne récupère pas la TVA. Hetzner (société allemande) facture **`+20 %` de TVA française** par défaut (soit **`7,19 € TTC / mois`** pour le `CX23` avec IPv4, ou **`8,63 € TTC / mois`** avec Backups automatiques) ; même en fournissant un n° de TVA intracommunautaire pour autoliquidation B2B, la TVA française reste due sans déductibilité. Le coût réel décaissé en régime de croisière est donc de **`~8,50 à 10 € TTC / mois`** (avec nom de domaine) plutôt que `~7 à 9 € HT / mois`.
- **Action recommandée :** Corriger le libellé en `5,99 € HT / mois (IPv4 incluse ; 7,19 € TTC avec TVA 20 %)` et distinguer « Backups automatiques (+20 %) » de « Snapshots (0,0143 €/Go/mois) ».

---

### Low

#### [L-1] Coolify v4 : branche stable passée à `v4.7.x` (vs `4.6.x`)
- **Cible :** [ARCHITECTURE-SPINE.md — `## Stack` (l. 157)](file:///Users/loicsokoudjou/Documents/projets/comm/_bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/ARCHITECTURE-SPINE.md#L157)
- **Valeurs vérifiées :** La branche stable actuelle de Coolify v4 a progressé vers **`v4.7.x`** (ex. `4.7.5` sur [github.com/coollabsio/coolify/releases](https://github.com/coollabsio/coolify/releases)), incluant la prise en charge du chemin de montage `/var/lib/postgresql` pour PostgreSQL 18+.
- **Action recommandée :** Mettre à jour l'indication vers `v4 (4.7.x)`.

#### [L-2] Décalage mineur de version patch AWS SDK v3 (`3.1178.0` vs `3.1177.0`)
- **Cible :** [ARCHITECTURE-SPINE.md — `## Stack` (l. 153–154)](file:///Users/loicsokoudjou/Documents/projets/comm/_bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/ARCHITECTURE-SPINE.md#L153-L154)
- **Valeurs vérifiées :** `@aws-sdk/client-s3 3.1178.0` et `@aws-sdk/s3-request-presigner 3.1177.0` sont bien les versions actuelles sur npm. Les paquets restent compatibles mais doivent partager un graphe `@smithy/*` cohérent via le lockfile.

#### [L-3] Resend Pro : conversion USD → EUR (`~18 €` vs `~19 €`)
- **Cible :** [cost-and-infra-summary.md — §1 (l. 20, 27)](file:///Users/loicsokoudjou/Documents/projets/comm/_bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/cost-and-infra-summary.md#L20)
- **Valeurs vérifiées :**
  - **Free (`0 $/mois`) :** **`3 000 emails / mois`**, plafond strict **`100 emails / jour`**, jusqu'à **`3` domaines** — **exact**.
  - **Pro (`$20 / mois`) :** **`50 000 emails / mois`**, **sans plafond quotidien**, jusqu'à **`10` domaines**, dépassements à **`$0,90 / 1 000 emails`** — **exact**.
  - Au taux de change fin novembre 2026 (`1 USD ≈ 0,90–0,917 EUR`), `$20 USD` équivalent à **`~18,00 à 18,35 € HT`** (légèrement inférieur à `~19 €`, hors éventuelle TVA / frais de change bancaire).

#### [L-4] Cloudflare R2 : précision classe Standard et tarifs de dépassement des opérations
- **Cible :** [cost-and-infra-summary.md — §1 (l. 19)](file:///Users/loicsokoudjou/Documents/projets/comm/_bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/cost-and-infra-summary.md#L19)
- **Valeurs vérifiées :**
  - **Palier gratuit mensuel (classe Standard uniquement) :** **`10 Go-mois`**, **`1 million` opérations Class A** (écritures/listes), **`10 millions` opérations Class B** (lectures), **`0 €` d'egress** — **exact**.
  - **Au-delà du palier gratuit :** **`$0,015 / Go-mois`**, **`$4,50 / million`** Class A, **`$0,36 / million`** Class B. *(À noter pour la complétude : la classe Infrequent Access n'a pas de palier gratuit).*

#### [L-5] Disponibilité `CX23` EU & rappels Stripe / Vercel confirmés
- **Cible :** [cost-and-infra-summary.md — §1–§2 (l. 29, 33–52)](file:///Users/loicsokoudjou/Documents/projets/comm/_bmad-output/planning-artifacts/architecture/architecture-parfum-du-ciel-2026-11-26/cost-and-infra-summary.md#L29-L52)
- **Valeurs vérifiées :**
  - **Disponibilité `CX23` :** Des ruptures ponctuelles de stock sur la gamme `CX23` EU ont été signalées depuis mi-2026 ; prévoir un repli possible sur `CAX11` (`5,49 € HT`, ARM64 — compatible Node 26 / Next 16 / PG) ou `CX33` si indisponible au moment de la commande.
  - **Stripe France ([stripe.com/fr/pricing](https://stripe.com/fr/pricing)) — 100 % exact :**
    - `0 € / mois`, compatible auto-entrepreneur (SIRET requis).
    - Cartes EEE particulières : **`1,5 % + 0,25 €`**.
    - Cartes EEE commerciales / pros : **`2,8 % + 0,25 €`**.
    - Cartes Royaume-Uni : **`2,5 % + 0,25 €`**.
    - Cartes internationales hors EEE/UK : **`3,15 % + 0,25 €`** *(note : `3,25 %` s'applique aux comptes UK, pas France)*.
    - Conversion de devises : **`+2 %`** (évitée en V1 tout-EUR).
    - Frais de litige (*chargeback*) : **`20,00 €`** (remboursés si contestation gagnée).
    - Exemples de marge nette vérifiés exacts (`29,30 €`, `28,80 €`, `49,00 €`, `48,17 €`). *(Note comptable micro-entreprise : les cotisations sociales URSSAF s'appliquent sur le TTC brut encaissé incluant le port, avant déduction des frais Stripe).*
  - **Vercel Hobby vs Pro — exact :** Hobby (`0 $`) interdit tout usage commercial (boutique e-commerce / projet client) ; **Pro** démarre à **`$20 / utilisateur / mois`** (avec `$20` de crédit d'usage inclus), hors base PostgreSQL managée externe.
  - **Autres paquets validés sans anomalie :** `stripe 23.2.0`, `@stripe/stripe-js 10.3.0` (train *Endive* `2026-10-28.endive`), `@stripe/react-stripe-js 7.1.0` (compatible React 19), `Tailwind CSS 4.3.5`, `shadcn 4.23.0`, `lucide-react 1.81.0`, `vitest 5.1.2`, `@playwright/test 1.65.1`.

---

## Sources vérifiées (recherche web du 2026-11-27)

- **Stripe France (tarifs cartes & litiges) :** [stripe.com/fr/pricing](https://stripe.com/fr/pricing) · [source litiges Stripe](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHJni04hxf3ACimU7dPgI_6aaKZLZeDgedPYEsBfbU5fZD4Yy_m5Y4_le-RNHjeyDWmevJG5C1M1ENzK9Zctnxb3rSKVfOxiiqIggJ880lmhd10uA==) · [source cartes EEE commerciales/intl](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQF8V-v9YWP5h7bbx2gR_-cQIr-oHiNZzEkC975osIKC-Y9zpVhBItL3ZX-6HaKeeK8oQjMQa36cgLTJOx63kcWLoHgs1FC-B6lpagB8wdjG9mEBSg==)
- **Node.js 26.13.0 / 26.13.1 LTS (Lithium) :** [nodejs.org — 26.13.0 LTS](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHD3_QUhVciISE-u9oQtnhRZuV7gEelL7IW-WqJxPHi0J39xOwipnIB5MJSuAgbq6Rs3tpAGlQWxBtQuYA7QKTnPgRDHZPiaDaq2blbGv1OfxgdZrDmwXgOF9OZ59shKEr6) · [nodejs.org — 26.13.1 Security Release](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQE-qedvcpR3AjFhfOon7GVTetgIJTjOHxdGRWeJrXCDNjQxE4hco4TkjlhRHspFLeTTNvoHJPZvV1GBlWEjmKK8WPgzO-jOOZMixInLCwhEoVMbMse9HfIgC4RXb5FbO8Aq)
- **Next.js 16.4.6, `proxy.ts`, `serverExternalPackages` & React 19.3.1 :** [nextjs.org — `proxy.ts`](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQE9qJkgfUQ9vSnqv0er02xDapbTptEpfZGZOiOhKs9Z7NfPLpYqNK6TF5sxV-DjpVzDw4-Ny46-U4RjFhZLZyeNde914sVnHl39kPu8lu93eHSY6gYeGqOkEAemV6UCH4Ke4wcRgR-AoyOEikeWl3KiOgn3Kyzs) · [nextjs.org — `serverExternalPackages`](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGwqwcy1r-yyx_epeoPM9NsF59KcEwQNnhpPfZVZwbEZMzTqre0yh27Q78H-htF56N6lNePIk7lNV3TNmt3qncgK_eaPcAl7cO4N6m_74pwScMA3ihBSM6sdl2kQArPZeozyPi2GLHH1dBtspasfhy3OXQ_slh2eg59H4WwtXQdap4XmEZthGBZ1x8Vnw==) · [better-auth.com — Next.js 16 `proxy.ts`](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHbdwt0TFG9v0oStaV9LeuWOoJMQt9sPqN9ATT6Z6ZOPWC25a4farL45FKtV6YeRUAHXvNyRENofLhQ39DN3W2NAVgShgFHrK96DLldGRrb8vPxw3zYpD2oQ1U4Q9DKw6mLSCvW)
- **TypeScript 6.0.2 (`types`, `baseUrl`, `rootDir`) :** [microsoft.com — TS 6.0](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHP-BP75susyPjYO9rg22A9GebO_vaMSkYVJ7efREZKnBzd64ICwRR-tldhnq2ce2vfj7syGgBTnOa4Cnene_2c2DHDNLdjIHmSTOLboBBVivJn1eUCzu_KVium1meP31N9FKRNXlhJgUBAHGX72RXaRGvmLat_aZH1)
- **Tailwind CSS 4.3.5, shadcn 4.23.0, lucide-react 1.81.0, Zod 4.6.7 :** [shadcn.com](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFKCYXrfYHd-3dfLQpxCilGHN40fRqxYV2a1FEo3bzNGlM1__vImIc3A8qS3Frl-Pcn5emNivNnSD9z9q-4a5ZirhDScNnlcSf-f9gUlOOuFVsf59cXBrtLGIcWUA==) · [npmjs.com — `shadcn`](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFmQedIe88Uxl-uqKpP2-M6NKf5JG5aOYOlTemfrFFXh2tmAIHtkBOCTx9djI2mm6HuWGW1YqbiTlGO7vifq9aJp4IJ2qruhMR400McxZRKk_HD8xK85DwMRI89x0skf19iZj8M_gZMHYJxOws=) · [npmjs.com — `zod`](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQET-W_s483VXcIY6u6hQjU7f1iKAB-UjlF3N1PZaAQlsZr8IlovUs7L3ZXXfUH1J33QUd0K27DCmIa-4EDTgywraUthifDTINniRMgX8xEOa-GW-HF94Q==)
- **PostgreSQL 19.0, Drizzle ORM 0.45.4, drizzle-kit 0.31.11, postgres 4.1.1 :** [postgresql.org — PG 19 (19/11/2026)](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGEuoxmm2qTkoRV11ZsQWUSJ4U0-q6dAmaKpwdCzPlu9kkdsmwbN9zSQEl5uoTd0dIzqp8BrLLalKSDeuU_uz8tFYMG56_gpStMXl7EcVRbUrZImUKiYMaf7ANcfiHDNypk01_N21DOpd5PppneY0Lk41oD79_jaA==) · [drizzle.team — `drizzle-orm/zod`](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFd79-Z4Hjax4PvqwAmsBl99sEgMFooazCtmN6-f10pRJ9zD5l2jPUs-ahX9peoDqxu3_Wj7vnVocABal_lT0mhGLqOgAuKwsnabdrXhBiukEzcaG9POB1aVqRcRgA9T8ZdVg==) · [drizzle.team — `postgres` v4](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGeRlIVsCayUoe-ZrlQPncOD19iPRU0vLPvPPS462Bc_OVsLSzNxCVZ0YJoiMGNDoe6BicWSd-QulOXu8P52sbdsi-pZq5FnA3mkPAK_HVnAAlqrGTeSe8tI4PhU-UsiXjGJHlA_vmkKhdEysCNROGvu1Mq-D8=) · [npmjs.com — `postgres` v4.1.1](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHnPt6CAvsX7z1-f2cDFNjygm7gdLWRal5kX7KeGh9y1RqFhCH_0U-v2LAeOkFsmG0ND-oqZ5hymErZdn9aa5qZMgRMiPIR4AXc16zngvOZ_UE=) · [npmjs.com — `drizzle-kit` 0.31.x](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQE7_X5lpdVdf9q1wA9yhLTKBgIMldnGzfFePb8nBoXiaC-sWe76DsLm3zG-4ObdZ5qiuifn1aIUyd6kgynLujnfMP5eJiFDDLW0JtR0nila64o56JhdZZObeQ4GAlaDlRzr8f-tHEI_qoQyzz23EQ==)
- **Better Auth 1.7.28 & Stripe SDKs :** [npmjs.com — `better-auth`](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQF0LzZoYRObpsHQHkg0R6yl_O_LxBtikN2-GDKp9lvE8PGGZdgb0qdgLnygwi1moPYzq13uVOH5u7GonL5_6HemKETq1-MJsRwp-UyFym1kqSMCRPKNC6yYuTJyKVvM1Q==) · [npmjs.com — `@better-auth/drizzle-adapter`](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHx6P6ZIQsQa5ZRtvkRBeTk3Yjapdbf4n2UuUDsW4efn2sJ30VoeBsLWiSe6f--YtmKvW5YggTjzs1tbMI9QbQKQiCGV9cEPyEvoewS-3V2zyqFYSBZLXiuzaHKDtlB1w==) · [github.com — `@stripe/stripe-js` 10.3.0](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEDs-L6xv3jxq98--0cls8IrP-P1-DCKbl_eYfEkPMGx_VkmWu7cT8q9CEYPPlcWj17GmHrO7PVoO_X9ASNpjlKXTycYQl_nqtHqjgXRG06KxDXUCFSI8MkXUvO0m7l8cvNxKzjkdLpG3L6Y_VqQvMTTs0=) · [npmjs.com — `@stripe/react-stripe-js` 7.1.0](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGEyr4UDbVYqy7gpXBk4B1CisqnTizFKaUAGt-ojlk1Wc5bftxtAM6FEtnIxdpppUlrIxB1a1M5cdOjE9OWjvf0d35XL4gUCAavSBf0jFurTjyvqW7BM2rAARFQ4c8gcPytnj7Ct1Z3rvIPYg==)
- **React Email 6.x vs `@react-email/components` 1.0.12, `@react-pdf/renderer` 4.9.0, Resend 6.40.0 :** [react.email — v6 unification](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGrfLAnuDAUWEpKUX0f_i4ySarQf9z5cKWbBjt9x8LxA1-QvbT6yvhxNgeGPKL1f7KeglS9f1yee1W7o5FjuTns9tCmDkfH3fTj2Ar9Tn0Ezz6tjwntruk=) · [npmjs.com — `@react-email/components` deprecated](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHO8FC1nFfADoduEVoLrsRs7Ix16vGaJki9SqXx_8MYnp09x_0kpsyh2omJJikSYZG4h4bz47ESjj9A2Wm8srC_81NTuJPHqFn_1y9rDR56Hxwi8J6VjrOTqVV-7Zk5SPUE34bJ51Y8hooc) · [npmjs.com — `react-email`](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQE-r0m2MAFTdVCGMmlyIJDl3DVRkLuwGkmCKoD58YX1719Wqyfba-0PtB6PESaf4MLJvHWJcnFPTYEdV74GIG5EcuiBzS9eA3SnZ58nIomPqspTcXB3M77sPF1Em0ep2A==) · [npmjs.com — `@react-pdf/renderer`](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFsWXK0U_5MCsbLmJfeQc6OLzCwSO3GjBgQDO8wG78GQe4E4USc4QtDmsvuDMir6wcutKeH95Qe5EHJEEr1AIJ_Y38TUNVY5N_yvu0zUlgFMEuKYTTKA6N-I3wnP2EjXJXG28-Egahq6XYFyWoJ4K35pDw0ooFlsimM5Pu5PiCMMCKOIcBIqkYpvH2t16IH47-owRBgXmR0JaL0OyxG5XFEnHWIT1YK3Zmq-ig=)
- **Cloudflare R2 & AWS SDK v3 :** [cloudflare.com — R2 pricing](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEqLCB_D4bK-mpHwEmlWbQAY1VoSlMgeP8delucQbKYBtZNi0YclxTGZNTl7nPuTJt5SlqUAyu53F68Qr1tU29yvHKma9okreUajDYavao-zTsILOzbFo8i7XIYyU92BGGoehA=) · [cloudflare.com — AWS SDK v3 checksums](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHGcd0xM8JL_xUT7D2JucDf3guFuJzS6L9pX7ULZGaHiVcCrTkZz_Sme6boibE9lsUyDjaK6AEASwjUv_vSrP7sJgWuBi2-CdKIa_AmV00pH0TYeDEQuwq53PsclAvR1qOmFaNpW79ap301cbLIou-rgZS3slNjqxZ6nyBC4ZOs-RCm_lf_h0dhHifVPNEUHCpSjUQTMB9gel99LiunPhaTU9EYV-G68Vc3v3sH1PBmHOH74lG-) · [npmjs.com — `@aws-sdk/s3-request-presigner` 3.1177.0](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHYMtVqX1ADj0GW0qYdKO5Dk13DO40jakYY4ig2ymdZ4p2FYSk9pVIdGB1_rUhG3oNxsnA31IncMfLqhz97kScIpKf_MD1KU_4WEre3lHW7Prnjcw2_s70xcCIuwwUm5vOnzjLHOQu48bZ2QK3TWAvV)
- **Hetzner Cloud `CX23` / `CX22`, Coolify v4, Resend, Vercel & Change EUR/USD :** [hetzner.com — CX23](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHW20CzbLZzwqQEy8l7ltYf-cxGU1qDz1ZhR8n6ws4iBwy7FYQA9MEXqriROIU-58i4e9iLwqNYnI-KjvXZs0bRbHVe77sVh_7xBa_7e4TiwNK7Qb5oj2BPUDZgMJS--fKfFy8=) · [hetzner.com — TVA France](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFWtzQLLlaZrIfPYWHfQHE3W93mpxm8rvgxkpfZaSlsW8T6tbjcXhACYWBRdrCUhawKo-rt2dW2VC1giy-qRLL9QIK0CjmB_ayXn2O3vvgjr_bP_hHfH_vA-CwEWyfOjTrQ0-TtneVErFnI7HDzPeJFKDkk6QA1ZCtIMCsAZspaEf58uoOlSjap60xnsVk1kRgfzPOKtdAYW8g=) · [github.com/coollabsio/coolify/releases](https://github.com/coollabsio/coolify/releases) · [coolify.io — PG 18+ `/var/lib/postgresql`](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQECJf_4fTrluAf6Tc9lSxDwWUMgQ1zcaan9p_N92nPYnZtiT2tRYpgdldkMUo2Kl2ziQ6ql2bET5Cov08KErLivuTF-mRslVfr5uwQ7_8OrjE1i5xJv8R8=) · [resend.com — Pricing](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHRwMnLYjxfPgWH_clUQT2SS1OdyETYFY497kshBj3J0WZ8UDtvYIo5Lf4gB6CbPQ9I1-W89l3hBzeLfYyq9lmXqOMZYXqTlT1iBL7CwF_BoA==) · [vercel.com — Pricing](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFjUECSIp6IAor_BNquUs9tDR57rTm3JcbfWRTK0NAVIqgxzRWjgIijMrll1o_ZgpLFmAuwK-TIcWri5JFilAMPzODQpwNQOUkoKmudfxGP) · [europa.eu — Taux BCE nov 2026](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG7pONB2JGvTlr_B4ypiAJ1dsXSeDYNFKDA1_ddAKgCFJ3FVE0ra0QJvw3K6AA118EkUJjOqKNvMtF7LLdO-VZ4b1UWGp9cEagdwbWQjBMuC8SYsW5fbvp8FWdaEHpDxaQCMW4WbQ3BNGpjiJN4TQwMn-HdT1YWcVBu_ml4g2FjNxRpGGyuBoMQ2O9Bc-UBs6T0r700gUekt7NzviJbBi1DgLXX41XxVtJnGaVwQ7s=)
- **Vitest 5.1.2 & Playwright 1.65.1 :** [npmjs.com — `vitest`](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGeD1Td3m4Joa80QtxCpwP0vf45-FG9klKsnfb8jEFZ-yVdFTrGOVa82c5V92ekfu5kDdgHlLY2Rm7N90jHPq5FoBLwStFsPW_b2jDTFKDkVgbobujOrSc5R64=) · [github.com — Playwright 1.65.1](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFttMcuyZnMN8tXiHd_mml3DB4mGgKZYl-kJ-3wRQuxIF2H0bu1Pt6cG_LIaD2k90H9Y8Abjh8PZ3MP2z0vf8WeJLeuJ_8gm4hF1JB-CPPTAG4PoKhuhZCUOca1I27zP15rcWTOFiChw7IBT4KHHlPomilxPN69cX7l6Q==)
