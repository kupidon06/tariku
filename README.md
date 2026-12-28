# TARIKU

Backoffice musée inspiré de l'architecture et du design system de
`djengoo_market`. Le workflow de cette première étape est :

```text
Créer un compte → Créer un musée → Accéder au backoffice du musée
```

> Le moteur de visites, réservations et billetterie est documenté dans
> [`design.md`](./design.md). Un MVP backend/frontend est intégré ; les
> notifications avancées, paiements réels, devis/acomptes et check-in caméra
> restent à finaliser. Le design du CMS est dans
> [`docs/cms-design.md`](./docs/cms-design.md).

## Stack

- Backend : Django 6, Django REST Framework, SimpleJWT.
- Base de données : SQLite en développement local, PostgreSQL en Docker.
- Frontend : React 18, TypeScript, Vite, Tailwind CSS, TanStack Query, Zustand.
- Design : interface neutre inspirée de Notion, avec thèmes clair et sombre.
- Vision : service FastAPI séparé + CLIP ViT-B/32 exporté en ONNX Runtime.

## Démarrage

### Backend

```bash
cd tariku
python3 manage.py migrate
python3 manage.py seed_demo
python3 manage.py runserver 127.0.0.1:8000
```

Compte de démonstration :

```text
demo / TARIKU-Demo-2026!
```

### Frontend

```bash
cd tariku/frontend
npm install
npm run dev -- --host 127.0.0.1
```

Ouvrir `http://127.0.0.1:5173`.

## Docker — architecture type Djengoo Market

TARIKU peut tourner avec la même séparation de services que Market :

```text
navigateur
   │
   ▼
tariku-web  (nginx : SPA + reverse proxy /api, /admin, /media, /static)
   │
   ├── tariku-api     (Django + Gunicorn)
   │        │
   │        └── tariku-db (PostgreSQL 16)
   │        │
   │        └── tariku-vision (FastAPI + ONNX Runtime + CLIP)
   │
   └── volumes : media, static, pgdata
```

### Prérequis

1. Docker et Docker Compose.
2. Le modèle ONNX CLIP est téléchargé automatiquement dans l’image
   `tariku-vision` lors du `docker compose build` (aucun fichier modèle requis
   sur l’hôte). Pour un lancement hors Docker, récupérez-le avec
   `cd services/vision && python3 download_model.py`.

### Lancement

```bash
cp .env.example .env
# Modifier au minimum DJANGO_SECRET_KEY et les mots de passe PostgreSQL.
docker compose up -d --build
```

Ouvrir :

```text
http://localhost:8080
```

Compte de démonstration :

```text
demo / TARIKU-Demo-2026!
```

Le service vision n’est pas exposé publiquement : l’API l’appelle sur
`http://tariku-vision:8010`.

### Commandes utiles

```bash
# Logs
docker compose logs -f tariku-api tariku-vision tariku-web

# Réindexer les images
docker compose exec tariku-api python manage.py index_visual --force

# Redémarrer
docker compose restart

# Arrêter sans perdre les données
docker compose down

# Tout réinitialiser (PostgreSQL, médias, static)
docker compose down -v
```

La base Docker est séparée de la base SQLite locale : elle démarre vide.
Créez le musée et les œuvres via l’interface, ou importez un dump.
Le volume `tariku_media` conserve les images ; `tariku_static` sert les
fichiers Django collectés ; `tariku_pgdata` conserve PostgreSQL.

Les services Market spécifiques (Elasticsearch, MinIO, Redis, Celery) ne sont
pas repris car TARIKU ne les utilise pas. L’architecture web / API / vision /
base de données et le modèle CLIP local sont identiques.

## Parcours

1. Se connecter ou créer un compte.
2. L'application ouvre l'onboarding `/onboarding` si aucun musée n'existe.
3. Renseigner l'identité du musée, la ville, l'adresse et les contacts.
4. Valider : le backend crée automatiquement
   - le musée avec le rôle `OWNER` pour le créateur,
   - le bâtiment « Bâtiment principal »,
   - l'étage « Rez-de-chaussée ».
5. Le backoffice affiche la vue d'ensemble du musée et permet de modifier ses
   paramètres.

Le backoffice dispose d’une section **Équipe** avec rôles granulaires,
invitations par email et permissions personnalisables par le propriétaire.
Voir [`docs/rbac.md`](./docs/rbac.md).

Le catalogue Œuvres est disponible : liste, création/édition, catégories,
CKEditor 5 pour la description, import et glisser-déposer de médias
(images, audio, vidéo, documents, modèles 3D), analytics de fréquentation
et recherche visuelle des œuvres par photo.
Le formulaire d'œuvre reste volontairement limité au nom, à la catégorie,
à la description et aux médias.

La reconnaissance visuelle reprend le pipeline de Djengoo Market :

- embedding **CLIP ViT-B/32 ONNX** en 512 dimensions ;
- **pHash** pour les doublons ;
- similarité **cosinus** avec un seuil configurable ;
- **6 recadrages CLIP** par image de référence pour les vues partielles ;
- décision : exact, similaire, ambiguë ou non reconnue.

Aucun modèle local supplémentaire, ORB, FAISS ou RANSAC n’est utilisé.

Documentation détaillée : [`docs/visual-search.md`](./docs/visual-search.md).

## Galerie immersive Three.js

La route `/ar` du sous-domaine musée affiche une **galerie 3D immersive**
(l’ancienne route `/m/:museumSlug/ar` reste compatible) :

- œuvres encadrées et disposées en arc dans une scène Three.js ;
- profondeur, lumière cinématographique, sol réfléchissant et particules ;
- rotation automatique contrôlable, orbite à la souris ou au doigt ;
- clic sur une œuvre : fiche flottante (pas de drawer), description CKEditor ;
- bouton **Scanner** vers `/scan` pour la reconnaissance caméra.

La fiche publique est `/museum` sur le sous-domaine. Les œuvres publiées sont chargées via
`/api/v1/public/museums/{slug}/artworks/`.

## Service de vision local

Le modèle n'est pas chargé dans Django. Il tourne dans un service FastAPI :

```bash
cd tariku/services/vision
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
# Placer le modèle ONNX dans services/vision/models/clip-vit-b32.onnx
.venv/bin/uvicorn app:app --host 127.0.0.1 --port 8010
```

Le backend utilise par défaut `http://127.0.0.1:8010`. Variables utiles :

```text
TARIKU_VISION_URL=http://127.0.0.1:8010
TARIKU_VISION_MODEL_VERSION=clip-vit-b32-v1
TARIKU_VISUAL_MIN_SCORE=0.84
TARIKU_VISUAL_GRAY_MIN_SCORE=0.82
TARIKU_VISUAL_COLOR_WEIGHT=0.25
TARIKU_VISUAL_ORB_ENABLED=1
TARIKU_VISUAL_ORB_REQUIRED=1
TARIKU_VISUAL_ORB_MIN_MATCHES=14
TARIKU_VISUAL_ORB_MIN_INLIERS=8
TARIKU_VISUAL_ORB_MIN_INLIER_RATIO=0.01
TARIKU_VISUAL_AMBIGUITY_MARGIN=0.02
```

Après avoir ajouté ou remplacé une image de référence, l'index visuel est mis à
jour automatiquement. Pour tout réindexer :

```bash
python3 manage.py index_visual --force
```

Benchmark réel sur rotations, recadrages, lumière, perspective, compression,
flou et vues partielles :

```bash
python3 manage.py benchmark_visual --output docs/visual-benchmark.json
```

## Page Builder GrapesJS

Le builder est accessible depuis la liste des pages :

```text
/backoffice/museums/<museumId>/cms/pages/<pageId>/builder
```

Fonctionnalités :

- éditeur GrapesJS chargé uniquement dans l’administration ;
- sauvegarde du projet natif GrapesJS (`project_data`), du HTML et du CSS ;
- autosave avec indicateur d’état et verrou optimiste ;
- blocs Structure, Contenu, Navigation, Marketing et Musée ;
- responsive Desktop / Tablet / Mobile ;
- undo/redo ;
- médiathèque CMS et import d’images/vidéos ;
- paramètres de page et SEO ;
- prévisualisation signée ;
- publication directe selon les permissions.

Le rendu public reste indépendant de GrapesJS.

## CMS public

Les pages CMS publiées sont rendues côté serveur par Django, sans GrapesJS.
Chaque musée possède son propre sous-domaine :

```text
http://<site_slug>.localhost:5173/          # Vite local
http://<site_slug>.localhost:8000/          # Django local
http://<site_slug>.localhost:8080/          # Docker
https://<site_slug>.<domaine-racine>/        # production
```

Exemple pour le musée MIIT :

```text
http://miit.localhost:5173/
http://miit.localhost:5173/about
http://miit.localhost:5173/collections/ancient-art
http://miit.localhost:5173/sitemap.xml
http://miit.localhost:5173/robots.txt
```

Le domaine racine est configuré par `TARIKU_PUBLIC_BASE_DOMAIN` (défaut :
`localhost`). En production :

```dotenv
TARIKU_PUBLIC_BASE_DOMAIN=tariku.djengoo.com
TARIKU_PUBLIC_SCHEME=https
TARIKU_PUBLIC_URL=https://tariku.djengoo.com
```

Créez les enregistrements DNS `tariku.djengoo.com`, `www.tariku.djengoo.com`
et wildcard `*.tariku.djengoo.com` vers le gateway central, ainsi qu'un
certificat TLS couvrant `*.tariku.djengoo.com` pour les sous-domaines de
musées. Le gateway central (`central_nginx`, `conf.d/prod/tariku.conf`) route
`tariku.djengoo.com` et `*.tariku.djengoo.com` vers `tariku-web`. Nginx route
alors `miit.tariku.djengoo.com` vers Django tandis que `tariku.djengoo.com`
continue de servir le backoffice. Les anciennes URL
`/site/<site_slug>/...` sont redirigées en 301 vers le sous-domaine.

### Production sur le serveur (`tariku.djengoo.com`)

Le déploiement serveur utilise l'override `docker-compose.prod.yml`, qui
attache `tariku-web` au réseau externe `djengoo-network` (pour que le gateway
central le joigne via `http://tariku-web:80`) et fixe les URL publiques ainsi
que les origines de confiance sur `tariku.djengoo.com` :

```bash
cp .env.prod.example .env.prod
# Renseigner au minimum DJANGO_SECRET_KEY, POSTGRES_PASSWORD et les clés API.
./build.sh
```

`build.sh` synchronise `origin/main`, construit la stack avec
`docker-compose.prod.yml`, vérifie que `tariku-web` est bien attaché au réseau
`djengoo-network`, redémarre le gateway central s'il est présent dans
`../central_nginx`, attend que `tariku-vision` soit prêt, indexe les médias
manquants pour la recherche visuelle, puis teste `https://tariku.djengoo.com`.
Équivalent manuel :

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml \
  --env-file .env.prod up -d --build
```

Variables publiques appliquées en production :

```dotenv
TARIKU_PUBLIC_URL=https://tariku.djengoo.com
TARIKU_PUBLIC_BASE_DOMAIN=tariku.djengoo.com
TARIKU_PUBLIC_SCHEME=https
TARIKU_PUBLIC_PORT=
DJANGO_ALLOWED_HOSTS=.tariku.djengoo.com,localhost,127.0.0.1
CSRF_TRUSTED_ORIGINS=https://tariku.djengoo.com,https://*.tariku.djengoo.com
```

Vérification :

```bash
curl -sS -o /dev/null -w '%{http_code}\n' https://tariku.djengoo.com/
curl -sS https://tariku.djengoo.com/health
```

Les pages en brouillon renvoient 404 ; une prévisualisation signée est
disponible via l’action API :

```text
GET /api/v1/cms/pages/{id}/preview-token/
```

Le rendu applique une sanitisation HTML/CSS stricte, les redirections 301/302,
les menus Header/Footer, les métadonnées SEO et un cache invalidé à chaque
publication. Redis est utilisé pour le cache en Docker.

## Analytics réels

La page Analytics d'une œuvre n'utilise aucune donnée statique. Les événements
sont enregistrés côté serveur dans `ArtworkVisit` :

- `SCAN` : œuvre reconnue par l'expérience AR (`source=ar`) ;
- `VIEW` : fiche/drawer AR agrandi (`source=ar-detail`) ;
- `MEDIA` : média ouvert depuis le drawer (`source=ar-media`).

Chaque événement contient la session anonyme, le hash d'IP, le score visuel,
le type de correspondance, le fournisseur, la version du modèle et la durée du
scan. La page calcule ainsi :

- scans AR, fiches ouvertes, médias ouverts ;
- visiteurs uniques par session anonyme ;
- taux de reconnaissance exacte et score moyen ;
- temps moyen et maximum de scan ;
- activité sur 14 jours, sources et derniers événements.

Aucun événement n'est fabriqué : les chiffres apparaissent après de vrais
scans/ouvertures. La session visiteur est stockée localement dans le navigateur
sous une clé anonyme.

## Modèles

- `Museum` : adapté de `Vendor` (identité, statut, vérification, coordonnées,
  propriétaire).
- `MuseumMember` : adapté de `VendorMember`, avec rôles fixes
  `OWNER / ADMIN / EDITOR / VIEWER`.
- `Building` et `Floor` : structure initiale créée avec le musée.

`VendorPayoutAccount` n'est pas repris.

## API

### Authentification

- `POST /api/v1/auth/register/`
- `POST /api/v1/auth/token/`
- `POST /api/v1/auth/token/refresh/`
- `GET /api/v1/auth/me/`

### Musées

- `GET/POST /api/v1/collections/`
- `GET/POST /api/v1/artworks/`
- `GET/PATCH/DELETE /api/v1/artworks/{id}/`
- `GET/POST /api/v1/artworks/{id}/media/`
- `PATCH/DELETE /api/v1/artworks/{id}/media/{media_id}/`
- `GET /api/v1/artworks/{id}/analytics/`
- `POST /api/v1/artworks/{id}/index-visual/` (éditeur+)
- `POST /api/v1/public/artworks/visual-search/`
- `POST /api/v1/public/artworks/{museum_slug}/{artwork_slug}/view/` (`VIEW` / `MEDIA`)
- `GET/POST /api/v1/museums/`
- `GET/PATCH/DELETE /api/v1/museums/{id}/`
- `GET /api/v1/museums/{id}/overview/`
- `GET /api/v1/museums/{id}/members/`
- `GET /api/v1/buildings/`
- `GET /api/v1/floors/`

## Tests et build

```bash
python3 manage.py check
python3 manage.py test apps.tariku

cd frontend
npm run build
```

## Visites, réservations et billetterie — MVP

Le socle métier est maintenant implémenté et visible dans le frontend :

- modes d'accès configurables par musée ;
- horaires réguliers et exceptionnels ;
- règles de capacité et génération de créneaux ;
- demandes de visite (rendez-vous, groupes) ;
- activités, excursions et événements avec sessions ;
- catégories et types de billets ;
- réservations, participants et tickets ;
- QR codes et validation d'entrée ;
- paiement manuel / sur place, sans simulation de paiement carte ;
- dashboard opérationnel.

### Routes publiques

Sur le sous-domaine du musée (ex. `miit.localhost:5173`) :

- `/` : site CMS public
- `/museum` : fiche publique du musée
- `/ar` : galerie 3D immersive
- `/scan` : reconnaissance caméra
- `/visit` : demande de visite ou de groupe
- `/tickets` : billetterie et créneaux
- `/activities/:slug` : sessions d'une activité
- `/bookings/:reference` : suivi de réservation et billets

Le backoffice est aussi accessible sur le sous-domaine :
`/backoffice`, `/login`, `/register`. Les anciennes URL `/m/:museumSlug/...`
sont conservées pour compatibilité.

### Back-office

- `Accès & horaires`
- `Demandes`
- `Réservations`
- `Activités`
- `Billetterie`
- `Contrôle d'entrée`

### Données de démonstration

```bash
python3 manage.py seed_booking_demo
```

La commande active les modes d'accès, crée les catégories/types de billets,
une activité avec sessions et les créneaux des 30 prochains jours.

### Limites du MVP

- Paiement manuel uniquement ; aucun prestataire de paiement réel intégré.
- Notifications email/SMS/push non encore branchées.
- Devis, acomptes et remboursements partiels à finaliser.
- Contrôle d'entrée manuel ; scanner caméra et terminaux hors ligne à venir.
- Tests de concurrence PostgreSQL à compléter.

## Langues

L’interface prend en charge :

- **Français** (`fr`)
- **English** (`en`)
- **Русский** (`ru`)

Le sélecteur de langue est disponible dans le back-office, sur les pages
publiques, la connexion et l’expérience AR. Le choix est mémorisé dans
`localStorage` et appliqué aux écrans traduits.

Les dates, heures et montants utilisent le format de la langue active
(`fr-FR`, `en-GB`, `ru-RU`).

Les appels API transmettent aussi `Accept-Language` pour préparer la
traduction côté serveur.

Limites actuelles : les contenus saisis par les utilisateurs (titres,
descriptions, noms d’œuvres) ne sont pas traduits automatiquement, certains
messages de validation backend restent en français, et les écrans avancés
CMS / onboarding / équipe sont encore partiellement en français.
