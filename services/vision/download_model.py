"""Télécharge le modèle CLIP ViT-B/32 quantifié (ONNX)."""
from __future__ import annotations

import argparse
import shutil
from pathlib import Path
from urllib.request import urlopen

DEFAULT_URL = (
    "https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main/"
    "onnx/model_quantized.onnx"
)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default=DEFAULT_URL)
    parser.add_argument(
        "--output",
        default=str(Path(__file__).resolve().parent / "models" / "clip-vit-b32.onnx"),
    )
    args = parser.parse_args()
    target = Path(args.output)
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(".part")
    with urlopen(args.url, timeout=180) as response, tmp.open("wb") as fh:
        shutil.copyfileobj(response, fh)
    tmp.replace(target)
    print(f"Modèle téléchargé : {target} ({target.stat().st_size / 1024 / 1024:.1f} Mo)")


if __name__ == "__main__":
    main()
