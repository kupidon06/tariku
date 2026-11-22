# Moteur de recherche visuelle TARIKU

## 1. Pipeline aligné sur Djengoo Market

TARIKU utilise le même socle visuel que Djengoo Market :

- **CLIP ViT-B/32** exporté en **ONNX Runtime** ;
- embedding image de **512 dimensions** ;
- **pHash** pour les doublons exacts ;
- recherche par **similarité cosinus** ;
- seuil de décision configurable.

Aucun second modèle lourd, aucun ORB, aucun FAISS, aucun RANSAC.

Seule adaptation : chaque image de référence produit **6 recadrages CLIP**
(image entière, centre, quatre zones) pour retrouver une œuvre partiellement
visible. Une œuvre peut avoir plusieurs photographies de référence.

```text
photo
  → prétraitement EXIF + redimensionnement
  → CLIP ONNX (512D) + pHash
  → comparaison cosinus avec les 6 recadrages de chaque média publié
  → pHash proche = exact
  → cosinus >= seuil = similaire
  → ambiguïté si deux œuvres sont à moins de 0,02
  → sinon aucune correspondance
```

## 2. Indexation

Chaque `ArtworkMedia` image/panorama produit :

- un embedding global CLIP ;
- un pHash ;
- 6 entrées `VisualIndexEntry` (`FULL`, `CENTER`, `TL`, `TR`, `BL`, `BR`) ;
- la version du modèle et le provider.

L’indexation est automatique après ajout ou modification d’un média. En cas de
changement de modèle, l’index est recalculé avec `--force`.

```bash
python3 manage.py index_visual --force
```

Docker :

```bash
docker compose exec tariku-api python manage.py index_visual --force
```

## 3. Recherche

```http
POST /api/v1/public/artworks/visual-search/
Content-Type: multipart/form-data
```

Champs : `image`, `museum_slug`, `collection` (optionnel), `limit`.

Réponse :

- `count`, `exact`, `ambiguous`, `candidate_count` ;
- `results[].artwork` ;
- `results[].visual_score` ;
- `results[].match_type` (`exact` ou `similar`) ;
- `results[].verification` : méthode (`phash` ou `clip_global`), crop, score ;
- `provider`, `model_version`, `threshold`, `took_ms`.

Si `count = 0`, l’interface affiche « œuvre non reconnue ». Aucune
identification n’est forcée.

## 4. Benchmark réel

```bash
python3 manage.py benchmark_visual --output docs/visual-benchmark.json
```

Le benchmark génère : original, rotations 15/30/45°, luminosité, contraste,
saturation, recadrages, zoom, perspective, JPEG qualité 35, flou, vues
partielles, occlusion ~30 % et ombre.

Dernier résultat local (2 identités visuelles uniques, 36 requêtes) :

```json
{
  "top1_accuracy": 0.9722,
  "top5_accuracy": 0.9722,
  "recall_at_1": 0.9722,
  "recall_at_5": 0.9722,
  "mrr": 0.9722,
  "false_positive_rate": 0.0,
  "no_match_rate": 0.0278,
  "average_latency_ms": 404.2,
  "negatives": 1,
  "negative_false_positives": 0
}
```

La seule transformation non reconnue est une perspective sur une des deux
références. Aucun faux positif sur l’image sans rapport.

Le catalogue local ne contient que deux identités visuelles distinctes ; le
benchmark doit être relancé sur un catalogue plus large.

## 5. Paramètres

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
TARIKU_VISUAL_MAX_BYTES=20971520
```

Market utilise `0.72`. TARIKU utilise `0.80` par défaut pour éviter qu’une
image sombre ou abstraite ne soit identifiée à tort. Le seuil reste
configurable.

## 6. Limites

- CLIP est un embedding global : une vue très partielle ou un gros plan peut
  produire un score faible.
- Deux œuvres qui partagent exactement la même photographie sont
  indiscernables ; `ambiguous=true` les signale.
- Aucune vérification géométrique locale (ORB/RANSAC) n’est utilisée, par choix
  de simplicité et d’alignement avec Market.
- Le benchmark local porte sur peu de références ; il faut le relancer sur le
  catalogue réel.
