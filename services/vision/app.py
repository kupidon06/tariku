"""Service d'embedding visuel TARIKU.

Le modèle CLIP ViT-B/32 est chargé en ONNX Runtime. Il vit dans ce service
FastAPI séparé pour ne jamais bloquer Django/Gunicorn. Le service fournit aussi
une vérification ORB/homographie pour rejeter les faux positifs uniquement
texturaux. Sans modèle CLIP, le service refuse de démarrer.
"""
from __future__ import annotations

import io
import os
from contextlib import asynccontextmanager
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from PIL import Image, ImageOps

SERVICE_DIR = Path(__file__).resolve().parent
MODEL_PATH = os.environ.get("MODEL_PATH", str(SERVICE_DIR / "models" / "clip-vit-b32.onnx"))
MODEL_VERSION = os.environ.get("MODEL_VERSION", "clip-vit-b32-v1")
API_KEY = os.environ.get("VISION_API_KEY", "")
MAX_BYTES = int(os.environ.get("MAX_IMAGE_BYTES", str(5 * 1024 * 1024)))
MAX_BATCH_IMAGES = int(os.environ.get("MAX_BATCH_IMAGES", "12"))
DIMS = 512

_session: ort.InferenceSession | None = None
_input_name = "pixel_values"
_image_output_name = "image_embeds"
_text_inputs: list[str] = []


def _load_model() -> None:
    global _session, _input_name, _image_output_name, _text_inputs
    if not os.path.exists(MODEL_PATH):
        raise RuntimeError(
            f"Modèle ONNX introuvable : {MODEL_PATH}. "
            "Lancez `python download_model.py` dans services/vision."
        )
    _session = ort.InferenceSession(MODEL_PATH, providers=["CPUExecutionProvider"])
    inputs = _session.get_inputs()
    names = [item.name for item in inputs]
    _input_name = "pixel_values" if "pixel_values" in names else names[0]
    _text_inputs = [name for name in names if name in ("input_ids", "attention_mask")]
    outputs = _session.get_outputs()
    _image_output_name = next(
        (item.name for item in outputs if item.name == "image_embeds"),
        outputs[0].name,
    )
    print(f"[vision] modèle chargé : {MODEL_PATH}", flush=True)


@asynccontextmanager
async def lifespan(_: FastAPI):
    _load_model()
    yield


app = FastAPI(title="TARIKU Vision", lifespan=lifespan)


def _check_key(key: str | None) -> None:
    if API_KEY and key != API_KEY:
        raise HTTPException(status_code=401, detail="Clé API invalide.")


def _load_image(raw: bytes) -> Image.Image:
    if len(raw) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="Image trop volumineuse.")
    try:
        image = Image.open(io.BytesIO(raw))
        image = ImageOps.exif_transpose(image)
        image.verify()
        image = Image.open(io.BytesIO(raw))
        return ImageOps.exif_transpose(image).convert("RGB")
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail="Image invalide.") from exc


def _preprocess(image: Image.Image) -> np.ndarray:
    image = ImageOps.fit(image, (224, 224), method=Image.Resampling.BICUBIC)
    arr = np.asarray(image, dtype=np.float32) / 255.0
    mean = np.array([0.48145466, 0.4578275, 0.40821073], dtype=np.float32)
    std = np.array([0.26862954, 0.26130258, 0.27577711], dtype=np.float32)
    arr = (arr - mean) / std
    return np.transpose(arr, (2, 0, 1))[None, ...].astype(np.float32)


def _phash_hex(image: Image.Image) -> str:
    """dHash 64 bits, sans dépendance scipy."""
    gray = image.convert("L").resize((9, 8), Image.Resampling.LANCZOS)
    pixels = list(gray.getdata())
    bits: list[str] = []
    for y in range(8):
        for x in range(8):
            left = pixels[y * 9 + x]
            right = pixels[y * 9 + x + 1]
            bits.append("1" if left > right else "0")
    value = 0
    for bit in bits:
        value = (value << 1) | int(bit)
    return f"{value:016x}"


def _embed(image: Image.Image) -> list[float]:
    if _session is None:
        raise HTTPException(status_code=503, detail="Modèle vision non chargé.")
    feeds: dict[str, np.ndarray] = {_input_name: _preprocess(image)}
    # Certains exports CLIP conservent les entrées texte. Une séquence neutre
    # suffit : seule la branche image est utilisée.
    for name in _text_inputs:
        feeds[name] = np.zeros((1, 77), dtype=np.int64)
    output = _session.run([_image_output_name], feeds)[0]
    vector = np.asarray(output, dtype=np.float32).reshape(-1)
    if vector.shape[0] != DIMS:
        raise HTTPException(
            status_code=500,
            detail=f"Dimension du modèle invalide : {vector.shape[0]}",
        )
    norm = float(np.linalg.norm(vector))
    if norm <= 0:
        raise HTTPException(status_code=500, detail="Embedding nul.")
    return (vector / norm).tolist()


def _orb_verify(raw_a: bytes, raw_b: bytes) -> dict:
    """Compare les points ORB de deux images et estime une homographie."""
    a = _load_image(raw_a).convert("L")
    b = _load_image(raw_b).convert("L")

    def prepare(image: Image.Image) -> np.ndarray:
        width, height = image.size
        scale = min(1.0, 900 / max(width, height))
        if scale < 1.0:
            image = image.resize(
                (max(1, int(width * scale)), max(1, int(height * scale))),
                Image.Resampling.BILINEAR,
            )
        return np.asarray(image, dtype=np.uint8)

    gray_a = prepare(a)
    gray_b = prepare(b)
    orb = cv2.ORB_create(nfeatures=1400, fastThreshold=8)
    key_a, desc_a = orb.detectAndCompute(gray_a, None)
    key_b, desc_b = orb.detectAndCompute(gray_b, None)
    if desc_a is None or desc_b is None or len(key_a) < 8 or len(key_b) < 8:
        return {
            "query_keypoints": len(key_a or []),
            "reference_keypoints": len(key_b or []),
            "matches": 0,
            "inliers": 0,
            "ok": False,
        }
    matcher = cv2.BFMatcher(cv2.NORM_HAMMING)
    pairs = matcher.knnMatch(desc_a, desc_b, k=2)
    good = []
    for pair in pairs:
        if len(pair) != 2:
            continue
        first, second = pair
        if first.distance < 0.78 * second.distance:
            good.append(first)
    inliers = 0
    if len(good) >= 8:
        src = np.float32([key_a[m.queryIdx].pt for m in good]).reshape(-1, 1, 2)
        dst = np.float32([key_b[m.trainIdx].pt for m in good]).reshape(-1, 1, 2)
        _homography, mask = cv2.findHomography(src, dst, cv2.RANSAC, 5.0)
        if mask is not None:
            inliers = int(mask.sum())
    denominator = max(1, min(len(key_a), len(key_b)))
    inlier_ratio = inliers / denominator
    return {
        "query_keypoints": len(key_a),
        "reference_keypoints": len(key_b),
        "matches": len(good),
        "inliers": inliers,
        "inlier_ratio": round(inlier_ratio, 4),
        "ok": inliers >= 8 and len(good) >= 14 and inlier_ratio >= 0.01,
    }


@app.post("/verify")
async def verify(
    query: UploadFile = File(...),
    reference: UploadFile = File(...),
    x_api_key: str | None = Header(default=None),
):
    _check_key(x_api_key)
    query_raw = await query.read()
    reference_raw = await reference.read()
    return _orb_verify(query_raw, reference_raw)


@app.get("/health")
def health():
    return {
        "status": "ok" if _session is not None else "degraded",
        "provider": "clip-onnx" if _session is not None else "unavailable",
        "model_version": MODEL_VERSION,
        "dimensions": DIMS,
    }


@app.post("/embed")
async def embed(file: UploadFile = File(...), x_api_key: str | None = Header(default=None)):
    _check_key(x_api_key)
    raw = await file.read()
    image = _load_image(raw)
    return {
        "vector": _embed(image),
        "phash": _phash_hex(image),
        "model_version": MODEL_VERSION,
        "dimensions": DIMS,
        "provider": "clip-onnx",
    }


@app.post("/embed-batch")
async def embed_batch(
    files: list[UploadFile] = File(...),
    x_api_key: str | None = Header(default=None),
):
    """Embedde plusieurs recadrages en un seul appel (indexation multi-crop)."""
    _check_key(x_api_key)
    if not files:
        raise HTTPException(status_code=400, detail="Aucune image.")
    if len(files) > MAX_BATCH_IMAGES:
        raise HTTPException(
            status_code=400,
            detail=f"Trop d'images (max {MAX_BATCH_IMAGES}).",
        )
    results = []
    for file in files:
        raw = await file.read()
        image = _load_image(raw)
        results.append(
            {
                "name": file.filename or "",
                "vector": _embed(image),
                "phash": _phash_hex(image),
                "model_version": MODEL_VERSION,
                "dimensions": DIMS,
                "provider": "clip-onnx",
            }
        )
    return {
        "results": results,
        "model_version": MODEL_VERSION,
        "dimensions": DIMS,
        "provider": "clip-onnx",
    }
