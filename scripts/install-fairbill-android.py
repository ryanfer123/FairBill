#!/usr/bin/env python3
"""Verify and install the FairBill ARM64 Android release on a USB-connected phone."""

import argparse
import hashlib
import json
import subprocess
from pathlib import Path

APK_NAMES = (
    "FairBill-base.apk",
    "FairBill-arm64.apk",
    "FairBill-E2B-pack-a.apk",
    "FairBill-E2B-pack-b.apk",
)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--adb", default="adb", help="Path to Android Platform-Tools adb")
    parser.add_argument("--serial", help="Target device serial when more than one phone is connected")
    args = parser.parse_args()
    directory = Path(__file__).resolve().parent
    try:
        hashes = json.loads((directory / "APK-SHA256.json").read_text(encoding="utf-8"))
        if not isinstance(hashes, dict) or set(hashes) != set(APK_NAMES):
            raise ValueError("The checksum manifest does not describe this release’s APKs.")
        files = [directory / name for name in APK_NAMES]
        for apk in files:
            print(f"Checking {apk.name}", flush=True)
            with apk.open("rb") as handle:
                digest = hashlib.sha256()
                for block in iter(lambda: handle.read(1024 * 1024), b""):
                    digest.update(block)
            if digest.hexdigest() != hashes.get(apk.name):
                raise ValueError(f"The checksum for {apk.name} differs. Download that file again.")
        command = [args.adb]
        if args.serial:
            command.extend(["-s", args.serial])
        subprocess.run([*command, "install-multiple", "-r", *map(str, files)], check=True)
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"Install stopped. {error}\n")


if __name__ == "__main__":
    main()
