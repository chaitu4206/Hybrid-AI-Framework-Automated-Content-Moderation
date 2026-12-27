"""Download and verify Git LFS BERT model weights into ml/model_registry/."""

from __future__ import annotations

import hashlib
import os
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Dict

import requests

PROJECT_ROOT = Path(__file__).resolve().parents[1]
REGISTRY_DIR = PROJECT_ROOT / "ml" / "model_registry"

MODEL_SPECS: Dict[str, Dict[str, object]] = {
    "toxicity": {
        "repo": "chaitu4206/BERT-Toxic-Content-Moderation",
        "branch": "main",
        "repo_path": "models/final/model.safetensors",
        "sha256": "b0eeb898dda9c3ddc59c7f1f0574a564dd670e10b25e86e84b5e8370b79bbd63",
        "size": 437970928,
    },
    "hate_speech": {
        "repo": "chaitu4206/Hate-Speech-Detection",
        "branch": "main",
        "repo_path": "models/hate_speech_bert/model.safetensors",
        "sha256": "440ed6063f31c0a747890bdc3ea3300739098684295dd919a0991be42ce7721b",
        "size": 437961700,
    },
    "spam": {
        "repo": "chaitu4206/Spam-Detection",
        "branch": "main",
        "repo_path": "models/spam_bert/model.safetensors",
        "sha256": "970afec9ae77813ea2548a3753e2313d36941ed15cb9f05af5e5e209ce17388d",
        "size": 437958624,
    },
    "sensitive": {
        "repo": "chaitu4206/Sensitive-Content-Detection",
        "branch": "main",
        "repo_path": "models/sensitive_bert/model.safetensors",
        "sha256": "2950db52100152ff39914a06bb71a43c6c9e5b9327afa4aef4afa8ae6aa02b14",
        "size": 437958624,
    },
    "violence": {
        "repo": "chaitu4206/Violence-Detection",
        "branch": "main",
        "repo_path": "models/violence_bert/model.safetensors",
        "sha256": "31c7e4a74b8acf16f6b3ff9373e92a0e164133457271607d6502e46b2f7c08f9",
        "size": 437958624,
    },
}


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def is_valid_weights(path: Path, expected_sha: str, expected_size: int) -> bool:
    if not path.exists() or path.stat().st_size != expected_size:
        return False
    return sha256_file(path) == expected_sha


def download_one(module_name: str, spec: Dict[str, object]) -> str:
    dest = REGISTRY_DIR / module_name / "model.safetensors"
    dest.parent.mkdir(parents=True, exist_ok=True)
    expected_sha = str(spec["sha256"])
    expected_size = int(spec["size"])  # type: ignore[arg-type]

    if is_valid_weights(dest, expected_sha, expected_size):
        return f"[{module_name}] already valid ({expected_size} bytes)"

    url = (
        f"https://media.githubusercontent.com/media/"
        f"{spec['repo']}/{spec['branch']}/{spec['repo_path']}"
    )
    tmp_path = dest.with_suffix(".safetensors.part")
    print(f"[{module_name}] downloading from {url} ...", flush=True)

    with requests.get(url, stream=True, timeout=60, allow_redirects=True) as resp:
        resp.raise_for_status()
        h = hashlib.sha256()
        downloaded = 0
        with tmp_path.open("wb") as out:
            for chunk in resp.iter_content(chunk_size=1024 * 1024):
                if not chunk:
                    continue
                out.write(chunk)
                h.update(chunk)
                downloaded += len(chunk)
                if downloaded % (50 * 1024 * 1024) < 1024 * 1024:
                    pct = (downloaded / expected_size) * 100
                    print(f"[{module_name}] {downloaded / (1024*1024):.1f} MB ({pct:.1f}%)", flush=True)

    actual_sha = h.hexdigest()
    if downloaded != expected_size or actual_sha != expected_sha:
        tmp_path.unlink(missing_ok=True)
        raise RuntimeError(
            f"[{module_name}] checksum/size mismatch: got size={downloaded} sha={actual_sha}, "
            f"expected size={expected_size} sha={expected_sha}"
        )

    os.replace(tmp_path, dest)
    return f"[{module_name}] downloaded and verified ({downloaded} bytes)"


def main() -> int:
    selected = sys.argv[1:] if len(sys.argv) > 1 else list(MODEL_SPECS.keys())
    unknown = [m for m in selected if m not in MODEL_SPECS]
    if unknown:
        print(f"Unknown modules: {unknown}. Valid: {list(MODEL_SPECS.keys())}", file=sys.stderr)
        return 1

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = {pool.submit(download_one, name, MODEL_SPECS[name]): name for name in selected}
        for fut in as_completed(futures):
            name = futures[fut]
            try:
                print(fut.result(), flush=True)
            except Exception as exc:
                print(f"[{name}] FAILED: {exc}", file=sys.stderr, flush=True)
                return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
