#!/usr/bin/env python3
"""Verify the selected public E2B checkpoint and stage Android install-time assets."""

import argparse
import hashlib
import shutil
import tempfile
from pathlib import Path

MODEL_BYTES = 2_290_860_128
MODEL_SHA256 = "3d95ada2a122c9c0b42803317239b64b262ac9226a307ff895b3d87eec0c2acd"
PACKS = ("fairbill_e2b_a", "fairbill_e2b_b")

BUILD_GRADLE = """plugins {
    id 'com.android.asset-pack'
}

assetPack {
    packName = '%s'
    dynamicDelivery {
        deliveryType = 'install-time'
    }
}
"""


def stage(model: Path, output: Path) -> None:
    if output.exists():
        raise ValueError("Choose a new empty destination for the model packs.")
    if model.stat().st_size != MODEL_BYTES:
        raise ValueError("The model size differs from the pinned E2B checkpoint.")
    digest = hashlib.sha256()
    with tempfile.TemporaryDirectory(dir=output.parent, prefix=".fairbill-e2b-") as temp:
        stage_dir = Path(temp) / "packs"
        with model.open("rb") as source:
            for index, pack in enumerate(PACKS):
                project = stage_dir / pack
                assets = project / "src/main/assets/fairbill-e2b"
                assets.mkdir(parents=True)
                (project / "build.gradle").write_text(BUILD_GRADLE % pack, encoding="utf-8")
                remaining = MODEL_BYTES // len(PACKS)
                with (assets / f"base-{index}.gguf.part").open("wb") as target:
                    while remaining:
                        chunk = source.read(min(1024 * 1024, remaining))
                        if not chunk:
                            raise ValueError("The model ended before the pinned size.")
                        digest.update(chunk)
                        target.write(chunk)
                        remaining -= len(chunk)
            if source.read(1) or digest.hexdigest() != MODEL_SHA256:
                raise ValueError("The model SHA-256 differs from FairBill's pinned checkpoint.")
        shutil.move(stage_dir, output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    stage(args.model, args.output)
