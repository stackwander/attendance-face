"""Fetch and verify the OpenCV and MiniFASNetV2 models used by the demo."""

import hashlib
import os
import shutil
import tempfile
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models"
MODELS = {
    "face_detection_yunet_2023mar.onnx": (
        f"{BASE}/face_detection_yunet/face_detection_yunet_2023mar.onnx",
        "8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4",
    ),
    "face_recognition_sface_2021dec.onnx": (
        f"{BASE}/face_recognition_sface/face_recognition_sface_2021dec.onnx",
        "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79",
    ),
    "minifasnet_v2.onnx": (
        "https://huggingface.co/garciafido/minifasnet-v2-anti-spoofing-onnx/"
        "resolve/d29c87568ca9b5662da803b10f217c4db20b142b/minifasnet_v2.onnx",
        "d7b3cd9ba8a7ceb13baa8c4720902e27ca3112eff52f926c08804af6b6eecc7b",
    ),
}


def digest(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def download_models() -> None:
    folder = Path(os.environ.get("ATTENDANCE_MODELS_DIR", ROOT / "models")).resolve()
    folder.mkdir(parents=True, exist_ok=True)
    for filename, (url, expected) in MODELS.items():
        target = folder / filename
        if target.is_file() and digest(target) == expected:
            print(f"Verified {target.name}")
            continue
        print(f"Downloading {target.name}", flush=True)
        with tempfile.NamedTemporaryFile(dir=folder, suffix=".download", delete=False) as file:
            temporary = Path(file.name)
        try:
            with urlopen(url, timeout=60) as response, temporary.open("wb") as file:
                shutil.copyfileobj(response, file, length=1024 * 1024)
            if digest(temporary) != expected:
                raise ValueError(f"Checksum mismatch for {target.name}")
            temporary.replace(target)
        finally:
            temporary.unlink(missing_ok=True)


if __name__ == "__main__":
    download_models()
