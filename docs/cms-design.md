# TARIKU CMS — Design technique

> Ce document concerne le module CMS. Il a été déplacé depuis `design.md`
> pour préserver la conception du moteur de visites/réservations dans
> `design.md`.

> **Statut : conception validée, Phases 2, 3 et 4 implémentées.**
> Ce document est le résultat de l’audit du repository TARIKU et la référence
> d’architecture du CMS visuel basé sur GrapesJS.
>
> Phase 2 livrée : module `apps.cms`, modèles, migrations, permissions,
> API REST, site CMS par défaut, dashboard et gestion des pages.
>
> Phase 3 livrée : rendu public par sous-domaine (`<site_slug>.<base_domain>`),
> routes publiées, redirections, sitemap/robots, prévisualisation signée,
> sanitisation HTML/CSS et cache invalidable (Redis en Docker).
>
> Phase 4 livrée : Page Builder GrapesJS, bibliothèque de blocs, assets,
> sauvegarde native du projet, autosave, verrou optimiste, responsive,
> prévisualisation et publication depuis l’éditeur.
>
> Prochaine étape : Phase 5 (blocs réutilisables/globaux, templates, médiathèque
> complète, navigation et gestion avancée des routes).

---

## 1. Résumé exécutif

TARIKU est aujourd’hui une application de backoffice muséal :
Django/DRF pour l’API, React/Vite pour l’interface, PostgreSQL en Docker,
SQLite en local, et un service vision ONNX séparé.

Il n’existe **aucun CMS ni intégration GrapesJS** dans le repository.
Le CMS sera donc construit comme un module autonome, sans remplacer les
systèmes existants :

- un nouveau domaine Django `apps.cms` ;
- un espace backoffice « Site web » dans l’interface existante ;
- un éditeur GrapesJS chargé uniquement dans l’administration ;
- un rendu public HTML rendu côté serveur par Django, sans GrapesJS ;
- une isolation stricte par musée/site ;
- une bibliothèque de blocs, templates, médias, menus et routes ;
- un workflow de versions et de publication atomique.

Décision structurante : **GrapesJS ne sera jamais chargé sur le site public**.
Le public reçoit du HTML/CSS stocké et rendu par Django, avec les blocs
dynamiques résolus côté serveur.

---

## 2. Audit du repository

### 2.1 Stack existante

| Couche | Technologie |
|---|---|
| Backend | Django 6, Django REST Framework, SimpleJWT |
| Base locale | SQLite (`db.sqlite3`) |
| Base Docker | PostgreSQL 16 |
| Frontend | React 18, TypeScript, Vite 5, Tailwind CSS |
| État frontend | TanStack Query, Zustand (thème), Context React (auth) |
| Routing frontend | React Router 6 |
| Éditeur riche existant | CKEditor 5 |
| Sanitisation existante | DOMPurify côté frontend |
| API | REST `/api/v1/...` |
| Médias | `FileField`, `MEDIA_ROOT=/app/media`, volume Docker |
| Static | WhiteNoise + nginx, volume Docker |
| Vision | FastAPI + ONNX Runtime + CLIP, séparé |
| Conteneurs | `tariku-web`, `tariku-api`, `tariku-vision`, `tariku-db` |

### 2.2 Routing existant

Frontend :

```text
/                        → redirection login/backoffice
/login
/register
/onboarding
/backoffice
/backoffice/museums/:museumId
/backoffice/museums/:museumId/settings
/backoffice/museums/:museumId/artworks
/backoffice/museums/:museumId/artworks/new
/backoffice/museums/:museumId/artworks/:artworkId
/backoffice/museums/:museumId/artworks/:artworkId/analytics
/backoffice/museums/:museumId/visual-search
/museum                  → fiche publique du musée (sous-domaine)
/ar                      → galerie immersive (sous-domaine)
/scan                    → reconnaissance caméra (sous-domaine)
/visit                   → demande de visite
/tickets                 → billetterie
/activities/:slug        → activité
/bookings/:reference     → réservation
/backoffice              → backoffice (aussi accessible sur le sous-domaine)
```

Les anciennes routes `/m/:museumSlug/...` restent supportées, mais le
sous-domaine identifie le musée : le préfixe `/m/<slug>` n’est plus nécessaire.

Backend : routes API sous `/api/v1/auth/` et `/api/v1/`.

Il n’existe pas de route HTML publique hors SPA. Le CMS public devra donc
être servi autrement que par le routeur React, pour garantir SEO et absence de
GrapesJS au runtime.

### 2.3 Authentification

- JWT access/refresh SimpleJWT.
- Tokens stockés dans `localStorage`.
- `AuthProvider` React et `RequireAuth`.
- Pas de session Django utilisée pour l’API.
- Les endpoints publics sont `AllowAny` et filtrent les objets publiés.

### 2.4 Permissions et rôles

Modèle existant : `MuseumMember` avec rôles :

```text
OWNER / ADMIN / EDITOR / CURATOR / TICKETING / VIEWER
```

Des permissions métier explicites existent aussi via
`MuseumMemberPermission` et `apps.tariku.permissions` :

```text
museum.view, museum.manage, content.manage, analytics.view,
visits.*, bookings.*, ticketing.*, payments.*, checkin.*
```

Méthodes existantes sur `User` :

```text
museum_role(museum)
has_museum_permission(museum, code)
can_edit_museum(museum)   → OWNER, ADMIN, EDITOR, CURATOR
can_admin_museum(museum)  → OWNER, ADMIN
can_own_museum(museum)    → OWNER
```

Le CMS réutilise les permissions granulaires `pages.view`, `pages.create`,
`pages.update`, `pages.delete`, `pages.publish`, `content.manage` et
`settings.manage`.

### 2.5 Stockage des médias

- `MEDIA_ROOT = BASE_DIR / "media"`.
- Docker : volume `tariku_media` monté dans l’API et nginx.
- Les fichiers sont servis par nginx sur `/media/`.
- Aucun S3/MinIO n’est utilisé actuellement.
- `ArtworkMedia` est lié aux œuvres et ne doit pas être détourné pour les
  assets CMS. Un modèle `CMSAsset` distinct est nécessaire.

### 2.6 UI existante

Composants réutilisables :

```text
Spinner, Notice, Field, EmptyState, Modal
BackofficeLayout, MuseumSelector, UserMenu, ThemeToggle
```

Design system : tokens CSS neutres clair/sombre dans `src/index.css`
(`surface`, `ink`, `line`, `brand`, etc.), classes `card`, `input`,
`btn-primary`, `btn-secondary`, `eyebrow`, `display-title`.

Le CMS doit réutiliser ces composants et ces tokens, pas créer un thème
parallèle.

### 2.7 CMS existant

Audit : **aucun modèle, aucune route, aucun composant CMS ou GrapesJS**.
Aucune dépendance GrapesJS dans `frontend/package.json`.

### 2.8 Tests existants

- 6 tests backend `apps.tariku`.
- Tests frontend : Vitest configuré, pas de suite CMS.
- Pas de Playwright.
- Les tests CMS devront être ajoutés avec le module.

---

## 3. Décisions d’architecture

### D1 — Nouveau module Django `apps.cms`

Le CMS est un domaine séparé de `apps.tariku`. Il dépend de `Museum`,
`Collection`, `Artwork` et `ArtworkMedia` pour les blocs dynamiques, mais ne
modifie pas leur logique métier.

### D2 — Un `CMSSite` rattaché à un musée

Un musée peut avoir plusieurs sites CMS (site principal, microsite
d’exposition), mais un seul site `is_default` par musée.

### D3 — Rendu public côté serveur

Les pages publiées sont rendues par Django avec :

- HTML stocké et sanitizé ;
- CSS stocké et sanitizé ;
- blocs dynamiques résolus côté serveur ;
- métadonnées SEO dans le `<head>`.

GrapesJS n’est chargé que dans `/backoffice/.../builder`.

### D4 — URLs publiques isolées

Le CMS public est servi sur un sous-domaine par musée :

```text
<site_slug>.<TARIKU_PUBLIC_BASE_DOMAIN>
```

Exemple en local (Vite ou Django direct) :

```text
http://miit.localhost:5173/
http://miit.localhost:5173/about
http://miit.localhost:5173/collections/ancient-art
```

En production, `TARIKU_PUBLIC_BASE_DOMAIN=tariku.djengoo.com` donne
`https://miit.tariku.djengoo.com/`. Le middleware `CMSSubdomainMiddleware` résout le
site depuis le `Host`. Les domaines personnalisés restent supportés via
`CMSSite.domain`; les anciennes URL `/site/<site_slug>/...` sont redirigées en
301. Comme le domaine principal sert le backoffice, le CMS ne peut pas écraser
les routes système `/api`, `/admin` ou `/backoffice`.

### D5 — Routes système réservées

Le CMS ne peut jamais créer une route dont le premier segment est :

```text
api, admin, backoffice, login, register, onboarding, m, museum, ar, scan,
visit, tickets, activities, bookings, invite, media, static, assets, health,
site, favicon.ico, robots.txt, sitemap.xml
```

Ces préfixes sont validés dans le service de routes et dans les tests.

### D6 — HTML/CSS sanitizés, scripts contrôlés

- HTML : `nh3` (allowlist stricte).
- CSS : `tinycss2` (propriétés et URLs autorisées).
- Aucun `<script>` dans le HTML CMS.
- Scripts personnalisés réservés à OWNER/ADMIN, désactivés par défaut, et
  rendus avec nonce CSP en phase ultérieure.
- Les blocs dynamiques ne sont jamais du code arbitraire : ce sont des
  composants serveur enregistrés dans un registre.

### D7 — Versioning sans surcharge

- L’autosave met à jour le brouillon courant.
- Une version est créée lors d’une sauvegarde explicite, d’une publication ou
  d’une restauration.
- Chaque version contient le projet GrapesJS complet, pas seulement le HTML.

### D8 — Cache invalidable

Le HTML public est mis en cache par site/page/version. L’invalidation est
déclenchée par publication, dépublication, modification de bloc global,
restauration ou modification de données muséales utilisées par un bloc
dynamique. Redis est recommandé en production ; un cache Django local/serveur
reste utilisable en développement.

---

## 4. Modèles de données

Tous les modèles héritent de `common.models.BaseModel` (UUID, `created_at`,
`updated_at`).

### 4.1 `CMSSite`

| Champ | Type | Notes |
|---|---|---|
| `museum` | FK `Museum` | isolation multi-musées |
| `name` | CharField | nom du site |
| `slug` | SlugField unique | utilisé dans `<slug>.<domaine-racine>` |
| `domain` | CharField null/unique | domaine personnalisé phase 6 |
| `status` | ACTIVE / PAUSED / ARCHIVED | publication globale |
| `is_default` | Boolean | un seul par musée |
| `logo_asset` | FK `CMSAsset` null | identité |
| `favicon_asset` | FK `CMSAsset` null | favicon |
| `default_locale` | CharField | `fr` par défaut |
| `seo_defaults` | JSONField | title/description/OG par défaut |
| `settings` | JSONField | paramètres de publication |
| `custom_head` / `custom_body` | TextField | réservé ADMIN, phase 6 |
| `created_by` | FK User | audit |

Contraintes :

- `slug` unique global ;
- `(museum, is_default=True)` unique partiel ;
- `domain` unique si non vide.

### 4.2 `CMSPage`

| Champ | Type | Notes |
|---|---|---|
| `site` | FK `CMSSite` | isolation |
| `parent` | FK `CMSPage` null | hiérarchie |
| `name` | CharField | nom interne |
| `title` | CharField | titre public |
| `slug` | SlugField | segment d’URL |
| `status` | DRAFT / REVIEW / PUBLISHED / SCHEDULED / ARCHIVED | workflow |
| `project_data` | JSONField | projet GrapesJS natif |
| `html` | TextField | rendu GrapesJS sanitizé |
| `css` | TextField | CSS GrapesJS sanitizé |
| `seo` | champs typés | voir §9 |
| `cover_asset` | FK `CMSAsset` null | image de couverture |
| `author` | FK User | créateur |
| `updated_by` | FK User | dernier éditeur |
| `published_at` | DateTime null | publication |
| `scheduled_for` | DateTime null | publication programmée |
| `version` | PositiveInteger | verrou optimiste |
| `is_home` | Boolean | page d’accueil du site |
| `sort_order` | PositiveInteger | ordre d’affichage administration |

Contraintes :

- `(site, parent, slug)` unique ;
- une seule page `is_home` par site ;
- route canonique unique par site ;
- interdiction de publier une page dont la route entre en conflit.

La route n’est pas dupliquée dans le modèle : `CMSRoute` fait foi.

### 4.3 `CMSRoute`

| Champ | Type | Notes |
|---|---|---|
| `site` | FK `CMSSite` | |
| `path` | CharField | `/`, `/about`, `/collections/ancient-art` |
| `page` | FK `CMSPage` null | route de page |
| `kind` | PAGE / REDIRECT | |
| `redirect_to` | CharField | si redirection |
| `status_code` | 301 / 302 | |
| `is_active` | Boolean | |
| `canonical` | Boolean | |
| `lastmod` | DateTime | sitemap |

Contraintes :

- `(site, path)` unique ;
- `path` normalisé, sans `..`, sans double slash ;
- route système interdite ;
- une route `PAGE` publiée doit pointer une page PUBLISHED.

### 4.4 `CMSPageVersion`

| Champ | Type |
|---|---|
| `page` | FK `CMSPage` |
| `number` | PositiveInteger |
| `snapshot` | JSONField (page + project_data + html + css + seo) |
| `created_by` | FK User |
| `created_at` | DateTime |
| `source` | MANUAL / PUBLISH / RESTORE / IMPORT |
| `note` | CharField |

Contrainte : `(page, number)` unique. Les versions sont supprimables par
rétention configurable.

### 4.5 `CMSTemplate`

| Champ | Type |
|---|---|
| `site` | FK null (null = template système) |
| `name` | CharField |
| `type` | PAGE / HEADER / FOOTER / SECTION / LANDING / EXHIBITION / EVENT / COLLECTION / ABOUT |
| `project_data` | JSONField |
| `html` / `css` | TextField |
| `thumbnail_asset` | FK `CMSAsset` null |
| `is_system` | Boolean |
| `created_by` | FK User null |

### 4.6 `CMSBlock`

| Champ | Type |
|---|---|
| `site` | FK null (null = système) |
| `name` | CharField |
| `category` | CharField |
| `kind` | SYSTEM / CUSTOM |
| `scope` | INDEPENDENT / GLOBAL |
| `project_data` | JSONField |
| `html` / `css` | TextField |
| `thumbnail_asset` | FK `CMSAsset` null |
| `is_system` | Boolean |
| `version` | PositiveInteger |
| `created_by` | FK User null |

### 4.7 `CMSBlockInstance`

| Champ | Type |
|---|---|
| `page` | FK `CMSPage` |
| `block` | FK `CMSBlock` |
| `node_id` | CharField (identifiant GrapesJS) |
| `detached` | Boolean |
| `overrides` | JSONField |

Sert à retrouver toutes les pages utilisant un bloc global. Le bloc reste un
placeholder dans le projet GrapesJS et est expansé au rendu public par le
serveur. Un détachement copie le HTML/CSS du bloc dans la page et supprime
l’instance.

### 4.8 `CMSMenu` / `CMSMenuItem`

`CMSMenu` :

```text
site, name, slug, location (HEADER/FOOTER/SIDEBAR), is_active
```

`CMSMenuItem` :

```text
menu, parent, label, type (PAGE/ROUTE/URL), page, route, url,
target, sort_order, is_visible
```

Contrainte : ordre et profondeur limités (profondeur max 3).

### 4.9 `CMSAsset` / `CMSFolder`

`CMSFolder` :

```text
site, parent, name, slug
```

`CMSAsset` :

```text
site, folder, file, kind (IMAGE/VIDEO/DOCUMENT/SVG),
title, alt, description, mime, size, width, height,
checksum, variants JSON, metadata JSON, uploaded_by
```

Les fichiers ne sont jamais stockés dans les JSON de pages ; seuls des IDs ou
URLs d’assets sont référencés.

### 4.10 `CMSRedirect`

```text
site, from_path unique, to_path, status_code (301/302),
is_active, hits, created_by
```

### 4.11 `CMSPublication`

```text
page, version, action (PUBLISH/UNPUBLISH/SCHEDULE/ARCHIVE),
scheduled_for, published_by, published_at, status, notes
```

Journal immuable des publications. La publication est atomique.

### 4.12 `CMSAuditLog` (recommandé)

```text
site, actor, action, target_type, target_id, payload JSON, created_at
```

Pour les actions sensibles : publication, suppression, restauration, modification
de route, script personnalisé.

### 4.13 Modèles existants réutilisés

- `Museum` : identité, coordonnées, description, statut.
- `Collection` : collections dynamiques.
- `Artwork` : œuvres publiées, fiches.
- `ArtworkMedia` : images des œuvres pour les galeries dynamiques.
- `ArtworkVisit` : analytics existantes, à ne pas confondre avec les analytics
  CMS.

Aucun modèle `CMSAsset` ne remplace `ArtworkMedia` : les deux ont des cycles de
vie et des permissions différents.

---

## 5. Permissions et isolation multi-musées

### 5.1 Matrice

| Action | VIEWER | CURATOR | TICKETING | EDITOR | ADMIN | OWNER |
|---|---:|---:|---:|---:|---:|---:|
| Voir CMS / pages | oui | oui | non | oui | oui | oui |
| Prévisualiser une page | oui | oui | non | oui | oui | oui |
| Créer / éditer page, bloc, template | non | non | non | oui | oui | oui |
| Supprimer une page | non | non | non | oui | oui | oui |
| Publier / dépublier | non | non | non | oui | oui | oui |
| Programmer / archiver | non | non | non | non | oui | oui |
| Restaurer une version | non | non | non | non | oui | oui |
| Gérer routes / redirections | non | non | non | non | oui | oui |
| Gérer menus | non | non | non | oui | oui | oui |
| Uploader des médias | non | non | non | oui | oui | oui |
| Modifier les paramètres du site | non | non | non | non | oui | oui |
| Scripts personnalisés | non | non | non | non | non | oui |
| Gérer les membres | non | non | non | non | oui | oui |

### 5.2 Règles

- Toute requête CMS est filtrée par `site.museum` et l’appartenance active de
  l’utilisateur.
- Un objet d’un autre musée renvoie **404**, pas 403, pour éviter les fuites
  d’existence.
- Les brouillons ne sont jamais accessibles aux endpoints publics.
- Les endpoints de prévisualisation exigent un membre autorisé ou un token
  signé court.
- Les actions de publication, routes, scripts et paramètres sont journalisées.

---

## 6. Workflows

### 6.1 Cycle de vie d’une page

```text
DRAFT → REVIEW → PUBLISHED → DRAFT (dépublier)
                         └→ ARCHIVED
DRAFT → SCHEDULED → PUBLISHED (commande planifiée)
PUBLISHED → ARCHIVED
Toute version → RESTORE → DRAFT
```

### 6.2 Création

1. Choix : page vierge, template, duplication.
2. Création du `CMSPage` en DRAFT.
3. Création de la route canonique dans `CMSRoute`.
4. Initialisation du projet GrapesJS (page vide ou template).

### 6.3 Sauvegarde

- Autosave : mise à jour de `project_data`, `html`, `css`, `version` toutes les
  1,5–2 s après une modification, avec indicateur d’état.
- Sauvegarde explicite : crée une `CMSPageVersion`.
- Verrou optimiste : si `version` ne correspond plus, réponse `409` avec la
  version courante ; l’éditeur propose recharger ou écraser.

### 6.4 Publication

Transaction unique :

1. Verrouiller la page et sa route.
2. Valider la page (titre, route, HTML/CSS sanitizés).
3. Vérifier les conflits de route.
4. Créer une version si nécessaire.
5. Passer la page en PUBLISHED et `published_at`.
6. Activer la route.
7. Créer `CMSPublication`.
8. Invalider le cache public et le sitemap.

Le public ne voit jamais un état partiel.

### 6.5 Dépublication / archivage

- Dépublication : page → DRAFT, route inactive, cache invalidé.
- Archivage : page → ARCHIVED, route inactive, conservation de l’historique.

### 6.6 Publication programmée

- Statut SCHEDULED + `scheduled_for`.
- Commande `python manage.py publish_scheduled_pages`.
- En Docker : petit service planificateur ou cron ; Redis/Celery pourra prendre
  le relais en phase ultérieure.

### 6.7 Restauration

La restauration copie le snapshot d’une version dans le brouillon courant,
crée une nouvelle version `RESTORE`, et exige une nouvelle publication pour
rendre le changement public.

### 6.8 Blocs globaux

- Insertion : placeholder `data-cms-global-block="<block_id>"` +
  `CMSBlockInstance`.
- Rendu : le serveur remplace le placeholder par le HTML/CSS courant du bloc.
- Mise à jour du bloc : invalidation du cache de toutes les pages utilisant
  l’instance. Pas de réécriture du JSON de page.
- Détachement : copie du contenu dans la page, suppression de l’instance.

---

## 7. API REST

Préfixe : `/api/v1/cms/`.

### 7.1 Backoffice

```text
GET/POST    /sites/
GET/PATCH   /sites/{site_id}/
GET         /sites/{site_id}/dashboard/

GET/POST    /sites/{site_id}/pages/
GET/PATCH/DELETE /pages/{page_id}/
POST        /pages/{page_id}/duplicate/
POST        /pages/{page_id}/autosave/
POST        /pages/{page_id}/save/
POST        /pages/{page_id}/publish/
POST        /pages/{page_id}/unpublish/
POST        /pages/{page_id}/schedule/
POST        /pages/{page_id}/archive/
POST        /pages/{page_id}/preview-token/
GET         /pages/{page_id}/versions/
POST        /pages/{page_id}/versions/{version_id}/restore/

GET/POST    /sites/{site_id}/templates/
GET/PATCH/DELETE /templates/{id}/

GET/POST    /sites/{site_id}/blocks/
GET/PATCH/DELETE /blocks/{id}/
POST        /blocks/{id}/sync/

GET/POST    /sites/{site_id}/assets/
POST        /sites/{site_id}/assets/upload/
PATCH/DELETE /assets/{id}/
GET/POST    /sites/{site_id}/folders/

GET/POST    /sites/{site_id}/menus/
GET/PATCH/DELETE /menus/{id}/
GET/POST    /menus/{id}/items/
PATCH/DELETE /menu-items/{id}/
POST        /menus/{id}/reorder/

GET/POST    /sites/{site_id}/routes/
PATCH/DELETE /routes/{id}/
GET/POST    /sites/{site_id}/redirects/
PATCH/DELETE /redirects/{id}/

GET         /sites/{site_id}/publications/
GET/PATCH   /sites/{site_id}/settings/
```

Les listes utilisent la pagination existante (`StandardPagination`), la
recherche et les filtres de statut.

### 7.2 Public

```text
GET  /
GET  /<path:path>
GET  /sitemap.xml
GET  /robots.txt
GET  /preview/<page_id>/?token=...
```

Ces routes sont servies par Django sur le sous-domaine du musée, pas par
React. En Docker, nginx route chaque `*.TARIKU_PUBLIC_BASE_DOMAIN` vers
l’API ; le domaine principal continue de servir le backoffice React.

### 7.3 Erreurs normalisées

```json
{
  "code": "route_conflict",
  "detail": "Cette route est déjà utilisée par une page publiée.",
  "field": "slug"
}
```

Codes : `route_conflict`, `reserved_route`, `page_not_published`,
`invalid_project`, `stale_version`, `forbidden_script`, `unsafe_html`.

---

## 8. Page Builder GrapesJS

### 8.1 Intégration

- `grapesjs` chargé uniquement dans la route builder, via `lazy()`.
- CSS GrapesJS importé uniquement dans le chunk builder.
- Storage Manager personnalisé `tariku`.
- `editor.getProjectData()` conservé intégralement.
- `editor.getHtml()` et `editor.getCss()` générés à la sauvegarde.
- Aucun stockage de fichier dans le JSON : uniquement des URLs/IDs d’assets.

### 8.2 Storage Manager

```text
load  → GET page.project_data + page.html/css/seo
store → POST page/autosave ou save
```

Le store envoie :

```json
{
  "project_data": { "...": "GrapesJS getProjectData()" },
  "html": "...",
  "css": "...",
  "version": 12
}
```

En cas de `409`, l’éditeur affiche un conflit de version et ne détruit pas le
travail local.

### 8.3 Barre supérieure

- Retour aux pages.
- Nom de la page et statut.
- Enregistrer.
- Autosave : indicateur « Modification… / Enregistré à HH:MM / Erreur ».
- Annuler / Rétablir.
- Desktop / Tablet / Mobile.
- Prévisualiser.
- Paramètres de page.
- Historique des versions.
- Publier / Dépublier (selon rôle).

### 8.4 Panneaux

- Gauche : blocs par catégories.
- Centre : canvas.
- Droite : onglets Styles / Propriétés / Calques.
- Bas ou modale : gestion des assets.

### 8.5 Commandes et traits

Commandes personnalisées :

```text
save, preview, publish, open-page-settings, open-versions,
save-as-block, detach-global-block, open-media-library
```

Traits des blocs musée :

```text
collection, artwork, limit, cta_label, cta_url, layout, theme
```

Les traits sont validés côté serveur ; ils ne permettent pas l’exécution de
code.

### 8.6 Responsive

- Devices GrapesJS : Desktop, Tablet, Mobile.
- Les media queries sont stockées dans le projet GrapesJS.
- Le rendu public reprend le CSS généré.
- Tests de restauration du projet après fermeture/réouverture.

### 8.7 Blocs

Catégories et blocs minimum :

```text
Structure : container, section, grid, columns, flexbox, divider, spacer
Contenu : heading, paragraph, rich text, image, video, gallery, icon,
          button, link
Navigation : header, navbar, footer, breadcrumb, sidebar
Marketing : hero, CTA, testimonials, statistics, cards, features
Musée : Museum Hero, Introduction, History, Collections, Object Card,
        Gallery, Exhibition, Events, Visit Information, Opening Hours,
        Ticket Booking, Guided Tours, Location, Contact, Team
```

Les blocs système sont versionnés par fixtures/seed. Les blocs personnalisés
sont créés depuis le builder.

### 8.8 Assets GrapesJS

- Asset Manager connecté à `/sites/{id}/assets/`.
- Upload multiple via l’endpoint CMS.
- Filtres images/vidéos/documents.
- Insertion d’URL d’asset, pas de base64.
- Miniatures et variantes générées côté serveur.

---

## 9. SEO

Champs `CMSPage` :

```text
meta_title
meta_description
canonical_url
og_title
og_description
og_image (CMSAsset)
robots_index (bool)
robots_follow (bool)
structured_data (JSON)
```

Règles :

- `title` par défaut = `meta_title` sinon titre de page.
- Canonical par défaut = URL publique absolue de la route.
- `noindex` désactive l’indexation et retire la page du sitemap.
- Open Graph et Twitter Card dans le template public.
- JSON-LD échappé et validé.
- Sitemap XML généré depuis les routes publiées.
- `robots.txt` par site.
- Redirections 301/302 gérées avant le rendu de page.
- 404 personnalisée par site, le cas échéant.

---

## 10. Contenu dynamique

Les blocs dynamiques sont des placeholders HTML interprétés côté serveur :

```html
<div data-cms-dynamic="museum.collections"
     data-limit="6"
     data-layout="grid"></div>
```

Registre initial :

| Source | Données |
|---|---|
| `museum.hero` | nom, description courte, bannière |
| `museum.intro` | description, ville, pays |
| `museum.collections` | collections + œuvres publiées |
| `museum.object_card` | une œuvre publiée |
| `museum.gallery` | images d’œuvres publiées |
| `museum.visit` | adresse, téléphone, email, site |
| `museum.location` | adresse + lien carte |
| `museum.contact` | coordonnées |
| `museum.hours` | `visits.OpeningHours` + `visits.SpecialOpeningHours` |
| `museum.tickets` | `commerce.TicketType` + parcours de réservation existant |
| `museum.tours` | `visits.Activity` de type `GUIDED_TOUR` + sessions publiées |
| `museum.team` | `visits.Guide` actifs |
| `museum.exhibitions` | `visits.Activity` de type `EXHIBITION` publiées |
| `museum.events` | `visits.Activity` de type `EVENT` publiées |
| `museum.visit` | `visits.AccessPolicy` + coordonnées du musée |

Règles :

- Seules les données publiées sont exposées.
- Aucune exécution de template arbitraire.
- Les propriétés sont validées par schéma.
- Les données manquantes produisent un fallback propre.
- Les modifications de `Museum`, `Collection`, `Artwork` ou `ArtworkMedia`
  invalident le cache des pages concernées.

---

## 11. Médias

- Upload multiple, 20 Mo par défaut, configurable.
- Types : JPG, PNG, WebP, GIF, SVG sécurisé, MP4, PDF.
- Validation MIME + extension + contenu (Pillow pour images).
- SVG : sanitisation XML stricte ou refus initial.
- Variantes : thumbnail, medium, large en WebP.
- Alt text, description, dimensions, poids, checksum.
- Dossiers hiérarchiques, recherche, filtres.
- Suppression avec vérification des références (pages, blocs, templates).
- Servis par `/media/cms/...` via nginx.

---

## 12. Interface CMS

### 12.1 Navigation

Groupe « SITE WEB » dans la sidebar :

```text
Dashboard
Pages
Templates
Blocs
Médias
Navigation
Routes
Paramètres
```

### 12.2 Dashboard

- Pages totales / publiées / brouillons / programmées.
- Dernières modifications.
- Dernières publications.
- Blocs/templates/assets.
- Activité récente.
- Accès rapide « Créer une page ».

### 12.3 Pages

- Liste paginée, recherche, filtres statut.
- Colonnes : titre, route, statut, auteur, modification.
- Actions : éditer, builder, dupliquer, prévisualiser, publier/dépublier,
  archiver, supprimer.
- Confirmation de suppression.

### 12.4 Builder

Route plein écran distincte du layout backoffice :

```text
/backoffice/museums/:museumId/cms/pages/:pageId/builder
```

- Header CMS dédié.
- Canvas GrapesJS.
- Barre de sauvegarde et statut.
- Modales : paramètres, versions, publication, médias.
- Message si écran trop petit ; l’édition reste possible mais optimisée desktop.

### 12.5 Autres écrans

- Templates : grille de cartes, création, duplication, import/export JSON.
- Blocs : catégories, blocs système, blocs personnalisés, aperçu, édition.
- Médias : grille, dossiers, upload, recherche, détails.
- Navigation : menus, items, drag-and-drop, sous-menus.
- Routes : table, création, redirections, conflits.
- Paramètres : identité, SEO, favicon, scripts autorisés, publication.

---

## 13. Rendu public et routing

### 13.1 Résolution

1. Résoudre `CMSSite` par slug (ou domaine en phase 6).
2. Vérifier musée actif, site actif.
3. Résoudre `CMSRoute` par path.
4. Si redirection : retourner 301/302.
5. Vérifier page PUBLISHED et date de publication.
6. Rendre le template public avec HTML/CSS/SEO/menus.
7. Étendre les blocs globaux et dynamiques.
8. Mettre en cache la réponse.

### 13.2 Pages non publiées

- Jamais accessibles sur le sous-domaine public du musée.
- Preview via token signé uniquement.
- Les routes inactives renvoient 404.

### 13.3 Domaines personnalisés

Phase 6 :

- `CMSDomain` ou `CMSSite.domain`.
- Middleware host → site.
- Routes publiques à la racine du domaine.
- Réservation des chemins système également appliquée.

### 13.4 Intégration frontend/Docker

- Vite : proxy `/site` vers Django en développement.
- Nginx : `server_name *.<domaine-racine>` proxy vers `tariku-api:8000`.
- Aucune route publique CMS dans React Router.
- Les assets CMS restent sur `/media/` et `/static/`.

---

## 14. Sécurité

### 14.1 Sanitisation

- HTML avec `nh3` : balises/attributs allowlist, pas de scripts, pas
  d’événements `on*`, pas de `javascript:`.
- CSS avec `tinycss2` : rejet de `@import` non autorisé, `expression`,
  `javascript:`, `behavior`.
- Les placeholders CMS (`data-cms-*`) sont explicitement autorisés.
- Les iframes vidéo sont limitées à une allowlist de domaines.

### 14.2 Scripts

- Aucun script arbitraire dans le HTML de page.
- `custom_head` / `custom_body` réservés OWNER, désactivés par défaut.
- CSP avec nonce pour les scripts explicitement autorisés.
- Les scripts externes doivent être allowlistés par domaine.

### 14.3 Uploads

- Taille maximale.
- MIME + extension + vérification du contenu.
- Noms de fichiers générés, jamais contrôlés par l’utilisateur.
- SVG sanitizé ou refusé.
- Jamais d’exécution depuis le dossier média.

### 14.4 Routes

- Slugs normalisés.
- Préfixes réservés interdits.
- Pas de `..`, `//`, caractères de contrôle.
- Conflit de route bloqué en base et en service.
- Redirections validées (pas de boucle).

### 14.5 Multi-musées

- Tous les querysets CMS filtrés par musée.
- Vérification objet par objet.
- Tests d’isolation croisée.
- Les tokens de prévisualisation incluent page + site + expiration.

### 14.6 Journalisation

- Publications, dépublications, restaurations, suppressions, changements de
  routes, scripts et paramètres.

---

## 15. Performance

- Rendu public sans GrapesJS.
- HTML/CSS stockés et servis directement.
- Cache page/site/version avec invalidation ciblée.
- Redis recommandé en production ; fallback cache Django.
- Indexes : `(site, status)`, `(site, path)`, `(page, created_at)`,
  `(block, page)`, `(site, created_at)`.
- Pagination systématique.
- `select_related`/`prefetch_related`.
- Assets : variantes WebP, `loading="lazy"`, dimensions explicites.
- Builder chargé en lazy chunk.
- Autosave debounce, pas de requête par frappe.
- Sitemap mis en cache et invalidé à la publication.

---

## 16. Docker et déploiement

Modifications prévues :

- `tariku-web` nginx : proxy des sous-domaines musée vers `tariku-api:8000`.
- Vite dev : proxy `/site`.
- Volume `tariku_media` déjà partagé ; ajouter `media/cms/`.
- Migration CMS exécutée par `entrypoint.sh`.
- Option Redis :

```text
tariku-redis (redis:7-alpine)
TARIKU_CACHE_URL=redis://tariku-redis:6379/1
```

- Option planificateur :

```text
tariku-scheduler → boucle publish_scheduled_pages toutes les 60 s
```

ou cron hôte. Redis/Celery pourra remplacer la boucle plus tard.

---

## 17. Tests

### Backend

- Création site/page.
- CRUD page, duplication.
- Slug automatique, conflits, routes réservées.
- Publication/dépublication atomique.
- Brouillon inaccessible publiquement.
- Publication programmée.
- Versions et restauration.
- Blocs globaux et détachement.
- Templates.
- Menus et ordre.
- Upload média et validation.
- Sanitisation HTML/CSS.
- SEO, canonical, sitemap, robots.
- Permissions par rôle.
- Isolation entre deux musées.
- Rendu public et blocs dynamiques.
- Conflit de version `409`.
- Cache invalidé après publication.

### Frontend

- API client CMS.
- Construction du payload de sauvegarde.
- Restauration d’un projet GrapesJS.
- Helpers de routes/slugs.
- Composants de liste/statut.
- Test de non-régression : GrapesJS absent du bundle public.

### E2E (Playwright recommandé)

```text
login → créer page → builder → ajouter bloc → sauvegarder →
fermer → rouvrir → projet restauré → publier → visiter l’URL publique →
dépublier → 404
```

Tests d’isolation : un utilisateur du musée A ne voit jamais les pages du
musée B.

---

## 18. Phases de développement

### Phase 1 — Audit & design

Livrable : ce document, validé.

### Phase 2 — Fondations CMS

- App `apps.cms`.
- Modèles, migrations, contraintes.
- Permissions et querysets isolés.
- Création automatique du site par défaut.
- API sites/pages minimale.
- Tests modèles/permissions.

### Phase 3 — Pages, routes, rendu public

- CRUD pages/routes.
- Slugs, réservations, conflits.
- Rendu public Django sur `<slug>.<domaine-racine>`.
- Sitemap/robots.
- Prévisualisation protégée.
- Tests de publication/brouillon/conflits.

### Phase 4 — Builder GrapesJS

- Route builder lazy.
- Storage Manager + autosave + verrou optimiste.
- Panneaux, devices, undo/redo.
- Blocs de base.
- Asset Manager.
- Tests de sauvegarde/rechargement.

### Phase 5 — Bibliothèque

- Blocs système et personnalisés.
- Blocs globaux + instances + détachement.
- Templates.
- Médiathèque complète.
- Menus.
- Tests.

### Phase 6 — Publication, versions, SEO

- Versions, restauration.
- Workflow REVIEW/PUBLISHED/SCHEDULED/ARCHIVED.
- Publication atomique.
- SEO complet.
- Cache et invalidation.
- Domaines personnalisés (option).
- Planificateur.

### Phase 7 — Contenu dynamique

- Registre de blocs musée.
- Connexion aux collections/œuvres/médias.
- Fallbacks pour expositions/événements/équipe/horaires.
- Cache invalidation sur données métier.
- Tests.

### Phase 8 — Tests, sécurité, performance

- Audit XSS/uploads/routes.
- Tests E2E.
- Optimisation images/cache.
- Documentation.
- Recette des 16 critères d’acceptation.

---

## 19. Critères d’acceptation — correspondance

| # | Critère | Phase |
|---:|---|---|
| 1 | Créer/gérer le site du musée | 2 |
| 2 | Créer plusieurs pages | 3 |
| 3 | Modifier visuellement avec GrapesJS | 4 |
| 4 | Enregistrer/restaurer les modifications | 4/6 |
| 5 | Créer ses propres blocs | 5 |
| 6 | Réutiliser des blocs | 5 |
| 7 | Créer/modifier des templates | 5 |
| 8 | Gérer les menus | 5 |
| 9 | Créer des routes personnalisées | 3 |
| 10 | Gérer les médias | 5 |
| 11 | Prévisualiser | 3/4 |
| 12 | Publier/dépublier | 3/6 |
| 13 | Pages publiées accessibles | 3 |
| 14 | Brouillons privés | 3 |
| 15 | Données dynamiques du musée | 7 |
| 16 | Isolation multi-musées | 2 + tests |

---

## 20. Décisions à valider avant la Phase 2

1. **URL publique** : un sous-domaine par musée
   (`<site_slug>.<TARIKU_PUBLIC_BASE_DOMAIN>`), avec redirection 301 des
   anciennes URL `/site/<site_slug>/...`. Les domaines personnalisés restent
   supportés via `CMSSite.domain`.
2. **Droits de publication** : dans le système de permissions actuel, EDITOR
   possède `pages.publish` et peut publier ; les routes/paramètres restent
   réservés à ADMIN/OWNER (`settings.manage`).
3. **Nombre de sites par musée** : un site par défaut, modèle multi-sites.
4. **Modules métier existants** : `apps.visits` et `apps.commerce` fournissent
   déjà horaires, activités, guides, billetterie et réservations ; les blocs
   dynamiques doivent s’y connecter.
5. **Scripts personnalisés** : réservés OWNER, désactivés par défaut, CSP nonce.
6. **Redis** : ajout recommandé en Docker pour cache/publication planifiée.
7. **Rendu public** : Django server-side, pas React/GrapesJS. Confirmer que le
   site public doit être SEO-friendly et indépendant de la SPA.

---

## 21. Risques et parades

| Risque | Parade |
|---|---|
| XSS via HTML/CSS GrapesJS | sanitisation double, allowlist, tests |
| Conflit de routes | contrainte DB + service + tests |
| Fuite entre musées | querysets filtrés, tests croisés, 404 |
| Blocs globaux désynchronisés | placeholders rendus serveur, registre d’instances |
| Perte de travail dans l’éditeur | autosave, versions, verrou optimiste, beforeunload |
| Chargement GrapesJS sur le public | rendu Django, contrôle du bundle |
| Cache obsolète | invalidation par version/site/page |
| Upload malveillant | validation MIME/contenu, SVG sanitizé, pas d’exécution |
| Complexité GrapesJS | phases, commandes ciblées, tests de réouverture |
| Modèles métier manquants | fallbacks explicites, extension par registre |

---

## 22. Structure de fichiers prévue

Backend :

```text
apps/cms/
  __init__.py
  apps.py
  models.py
  serializers.py
  permissions.py
  views.py
  urls.py
  public_views.py
  public_urls.py
  services/
    pages.py
    routes.py
    publication.py
    blocks.py
    sanitization.py
    dynamic.py
    cache.py
  templates/cms/
    page.html
    preview.html
    sitemap.xml
    robots.txt
  management/commands/
    seed_cms_blocks.py
    publish_scheduled_pages.py
  tests/
    test_models.py
    test_api.py
    test_permissions.py
    test_public.py
    test_publication.py
    test_blocks.py
    test_media.py
    test_seo.py
```

Frontend :

```text
src/pages/backoffice/cms/
  CmsDashboardPage.tsx
  CmsPagesPage.tsx
  CmsPageBuilderPage.tsx
  CmsTemplatesPage.tsx
  CmsBlocksPage.tsx
  CmsMediaPage.tsx
  CmsNavigationPage.tsx
  CmsRoutesPage.tsx
  CmsSettingsPage.tsx
src/components/cms/
  CmsPageSettingsModal.tsx
  CmsPublishDialog.tsx
  CmsVersionHistory.tsx
  CmsAssetPicker.tsx
  CmsBlockLibrary.tsx
  CmsBuilderTopbar.tsx
src/lib/
  cms-api.ts
  cms-types.ts
  cms-hooks.ts
```

---

## 23. Conclusion

Le CMS sera construit comme une infrastructure complète autour de GrapesJS,
pas comme une démonstration embarquée. Les points non négociables sont :

- stockage natif du projet GrapesJS ;
- rendu public serveur sans GrapesJS ;
- isolation stricte par musée ;
- publication atomique et versionnée ;
- routes réservées et conflits bloqués ;
- médias centralisés et sanitizés ;
- blocs globaux synchronisés ;
- tests de permissions, de rendu public et de restauration.

**Prochaine étape : validation de ce design, puis Phase 2 — Fondations CMS.**
