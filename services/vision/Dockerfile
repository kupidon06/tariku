FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Le modèle CLIP ONNX est téléchargé pendant le build : l'image est autonome
# et ne dépend plus d'un fichier présent sur l'hôte du serveur.
COPY download_model.py .
RUN python download_model.py --output /app/models/clip-vit-b32.onnx

COPY app.py .

ENV MODEL_PATH=/app/models/clip-vit-b32.onnx

EXPOSE 8010

CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8010", "--workers", "1"]
