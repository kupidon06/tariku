# TARIKU Vision

Service FastAPI d'embedding d'images basé sur **CLIP ViT-B/32 exporté en ONNX**.

## Installation

```bash
cd services/vision
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

En Docker, le modèle est téléchargé pendant la construction de l'image
(`docker compose build tariku-vision`) vers `/app/models/clip-vit-b32.onnx` :
l'image est autonome et ne dépend pas d'un fichier présent sur l'hôte.

En lancement direct (hors Docker), récupérez le modèle dans
`services/vision/models/clip-vit-b32.onnx` avec :

```bash
python3 download_model.py
```

Aucune connexion à Hugging Face n'est faite à l'exécution : le service charge
uniquement le fichier local.

## Lancement

```bash
.venv/bin/uvicorn app:app --host 127.0.0.1 --port 8010
```

## Variables

- `MODEL_PATH` : chemin du fichier ONNX (défaut : `models/clip-vit-b32.onnx`)
- `MODEL_VERSION` : version logique (défaut : `clip-vit-b32-v1`)
- `VISION_API_KEY` : clé optionnelle envoyée dans `X-API-Key`
- `MAX_IMAGE_BYTES` : taille maximale de l'image (défaut : 5 Mo)

Aucun descripteur couleur de secours n'est activé. Si le modèle est absent,
le service refuse de démarrer et le backend renvoie une erreur explicite.
