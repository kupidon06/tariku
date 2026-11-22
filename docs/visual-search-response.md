# Contrat de réponse — scan visuel d'une œuvre

Endpoint utilisé par la page client AR et le backoffice :

```http
POST /api/v1/tariku/public/artworks/visual-search/
Content-Type: multipart/form-data
```

Champs de requête :

| Champ | Requis | Description |
|---|---|---|
| `image` | oui | Photo JPEG/PNG/WebP, 20 Mo max |
| `museum_slug` | oui | Slug du musée |
| `collection` | non | ID de catégorie |
| `limit` | non | Nombre max de résultats, 1 à 48. Utiliser `1` pour le scan AR. |

L'image envoyée n'est jamais persistée. La réponse ne contient **aucun embedding,
aucune donnée utilisateur et aucun fichier binaire** : uniquement des URL et des
métadonnées.

---

## Réponse

```json
{
  "count": 1,
  "exact": true,
  "results": [
    {
      "artwork": {
        "id": "8cdd4a11-44bc-4b5e-a34a-9f8602058138",
        "museum": "9961e40f-cc81-4afa-8b3f-19a4d6bf6ebf",
        "collection_id": "ac812b36-947b-4f32-945e-27cd6687f0c6",
        "collection_name": "Antiquités égyptiennes",
        "title": "Masque rituel",
        "slug": "masque-rituel",
        "inventory_number": "INV-2026-001",
        "short_description": "Masque cérémoniel de démonstration.",
        "description": "<p>Ce masque...</p><ul><li>Bois sculpté</li><li>Traces de pigments</li></ul>",
        "history": "Provenance de démonstration.",
        "origin": "Égypte",
        "period": "Époque tardive",
        "creator": "Atelier anonyme",
        "materials": "Bois, pigments",
        "dimensions": "32 × 18 cm",
        "status": "PUBLISHED",
        "is_featured": true,
        "content_blocks": [],
        "media": [
          {
            "id": "d07b0974-b69f-4882-bc96-8db9aa26035b",
            "file_url": "http://127.0.0.1:8000/media/.../photo-principale.jpg",
            "kind": "IMAGE",
            "title": "Vue frontale",
            "alt_text": "Masque rituel, vue frontale",
            "caption": "Vue frontale",
            "mime": "image/jpeg",
            "size": 86344,
            "sort_order": 0,
            "is_cover": true,
            "embedding_ready": true,
            "provider": "clip-onnx",
            "model_version": "clip-vit-b32-v1",
            "embedding_error": "",
            "indexed_at": "2026-11-11T19:26:17.487412+01:00",
            "created_at": "2026-11-11T02:59:14.343856+01:00"
          },
          {
            "id": "92d7f420-d65d-4dc0-a1fe-2ab37e6f11c1",
            "file_url": "http://127.0.0.1:8000/media/.../panorama-360.jpg",
            "kind": "PANORAMA",
            "title": "Vue 360°",
            "alt_text": "Vue panoramique de la salle",
            "caption": "Vue 360°",
            "mime": "image/jpeg",
            "size": 2450000,
            "sort_order": 1,
            "is_cover": false,
            "embedding_ready": true,
            "provider": "clip-onnx",
            "model_version": "clip-vit-b32-v1",
            "embedding_error": "",
            "indexed_at": "2026-11-11T19:27:02+01:00",
            "created_at": "2026-11-11T19:27:02+01:00"
          },
          {
            "id": "5a98f08d-6ffb-4bd4-a3f0-633df9da3c91",
            "file_url": "http://127.0.0.1:8000/media/.../narration.mp3",
            "kind": "AUDIO",
            "title": "Narration",
            "alt_text": "",
            "caption": "Commentaire audio",
            "mime": "audio/mpeg",
            "size": 1200000,
            "sort_order": 2,
            "is_cover": false,
            "embedding_ready": false,
            "provider": "",
            "model_version": "",
            "embedding_error": "",
            "indexed_at": null,
            "created_at": "2026-11-11T19:28:00+01:00"
          },
          {
            "id": "ab28d18d-0b77-4759-8b9f-12173974aa08",
            "file_url": "http://127.0.0.1:8000/media/.../gestes-rituels.mp4",
            "kind": "VIDEO",
            "title": "Gestes rituels",
            "alt_text": "",
            "caption": "Vidéo de démonstration",
            "mime": "video/mp4",
            "size": 8400000,
            "sort_order": 3,
            "is_cover": false,
            "embedding_ready": false,
            "provider": "",
            "model_version": "",
            "embedding_error": "",
            "indexed_at": null,
            "created_at": "2026-11-11T19:29:00+01:00"
          },
          {
            "id": "fc48c4ce-4c1f-4293-81cc-95a2897a2b09",
            "file_url": "http://127.0.0.1:8000/media/.../dossier-oeuvre.pdf",
            "kind": "DOCUMENT",
            "title": "Dossier de l'œuvre",
            "alt_text": "",
            "caption": "Documentation PDF",
            "mime": "application/pdf",
            "size": 540000,
            "sort_order": 4,
            "is_cover": false,
            "embedding_ready": false,
            "provider": "",
            "model_version": "",
            "embedding_error": "",
            "indexed_at": null,
            "created_at": "2026-11-11T19:30:00+01:00"
          },
          {
            "id": "772cb762-3e0b-4b0e-b7a9-db1db31a02e6",
            "file_url": "http://127.0.0.1:8000/media/.../modele.glb",
            "kind": "MODEL3D",
            "title": "Modèle 3D",
            "alt_text": "",
            "caption": "Modèle interactif",
            "mime": "model/gltf-binary",
            "size": 12400000,
            "sort_order": 5,
            "is_cover": false,
            "embedding_ready": false,
            "provider": "",
            "model_version": "",
            "embedding_error": "",
            "indexed_at": null,
            "created_at": "2026-11-11T19:31:00+01:00"
          }
        ],
        "cover_url": "http://127.0.0.1:8000/media/.../photo-principale.jpg",
        "visit_count": 0,
        "created_at": "2026-11-11T02:42:43.823071+01:00",
        "updated_at": "2026-11-11T20:14:55.222415+01:00"
      },
      "visual_score": 1.0,
      "match_type": "exact",
      "reference_image_url": "http://127.0.0.1:8000/media/.../photo-principale.jpg"
    }
  ],
  "took_ms": 37,
  "provider": "clip-onnx",
  "model_version": "clip-vit-b32-v1",
  "ambiguous": false,
  "candidate_count": 1,
  "threshold": 0.80
}
```

---

## Règles d'affichage recommandées pour le frontend

### Résultat global
- `count` : nombre d'œuvres distinctes retournées.
- `exact` : au moins une correspondance exacte.
- `ambiguous` : plusieurs œuvres sont très proches ; afficher un message.
- `candidate_count` : nombre de médias candidats vérifiés.
- `verification` : méthode (`phash` ou `clip_global`), crop, score global, distance pHash.
- `visual_score` : score entre `0` et `1`. Afficher `Math.round(score * 100) %`.
- `match_type` : `exact` ou `similar`.
- Les résultats sous le seuil CLIP de secours sont déjà supprimés côté serveur.
- Une correspondance `exact` signifie pHash identique ou très proche ;
  une correspondance `similar` repose sur la similarité cosinus CLIP.
- Si `count` vaut `0`, afficher « œuvre non reconnue » : aucun fallback couleur
  n'est utilisé.
- Pour le scan AR, envoyer `limit=1` et utiliser uniquement `results[0]`.
- `took_ms`, `provider` et `model_version` sont utiles pour le debug, pas pour
  l'expérience visiteur principale.

### Image du résultat
Ordre de priorité pour une carte ou un overlay :
1. `reference_image_url` : image de référence qui a réellement matché.
2. `artwork.cover_url` : couverture éditoriale.
3. première `media` de type `IMAGE`.
4. placeholder.

### Médias
`artwork.media` est une bibliothèque complète, pas une galerie à charger d'un
coup. Elle peut contenir :

| `kind` | Rendu recommandé |
|---|---|
| `IMAGE` | `<img loading="lazy">`, clic pour agrandir |
| `PANORAMA` | visionneuse 360°, pas une simple image |
| `AUDIO` | lecteur audio, chargement à la demande |
| `VIDEO` | `<video controls preload="none">`, poster si disponible |
| `DOCUMENT` | lien `target="_blank"` |
| `MODEL3D` | visionneuse 3D chargée uniquement à l'ouverture |

Optimisations :
- Ne jamais charger toutes les vidéos ou modèles 3D dans l'overlay AR.
- Pour l'overlay AR : afficher seulement la couverture ou l'image de référence.
- Pour la fiche détaillée : afficher d'abord les images, puis charger les autres
  médias à la demande.
- Utiliser `is_cover` pour choisir l'image principale.
- Utiliser `embedding_ready` uniquement pour l'administration/debug.
  Ce champ n'a pas besoin d'être affiché au visiteur.
- `content_blocks` peut être vide. Ne pas l'utiliser comme source principale ;
  utiliser `description`, `short_description` et `media`.
- `description` est du HTML CKEditor. Le nettoyer/sanitiser avant rendu
  (DOMPurify côté frontend) puis afficher le HTML enrichi.
- Gérer les valeurs nulles : `cover_url`, `reference_image_url`,
  `collection_name` et `short_description` peuvent être vides.

### Performance scan AR
- Envoyer `limit=1`.
- Ne pas lancer un nouveau scan si un précédent est en cours.
- Espacer les scans d'environ 2 secondes.
- Arrêter les scans dès qu'un résultat est trouvé.
- Pour le suivi AR, réutiliser `reference_image_url` comme modèle visuel.
- Éviter de re-render tout le JSON : extraire au moment du scan uniquement
  `artwork.title`, `artwork.collection_name`, `description`, `visual_score`,
  `match_type` et l'image principale.
