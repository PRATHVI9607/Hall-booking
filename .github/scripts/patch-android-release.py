#!/usr/bin/env python3
"""Patch the prebuilt android/app/build.gradle for a release build.

Usage: patch-android-release.py <build.gradle> <versionName> <versionCode>

Sets versionName/versionCode and a `release` signing config that reads the keystore from the
ANDROID_KEYSTORE_PATH / ANDROID_KEYSTORE_PASSWORD / ANDROID_KEY_ALIAS / ANDROID_KEY_PASSWORD
environment variables at build time (nothing secret is written to the file). Fails loudly if the
Expo template changed shape.
"""
import re
import sys

SIGNING = """signingConfigs {
        release {
            storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }"""


def patch(src: str, name: str, code: int) -> str:
    steps = [
        (r"versionCode \d+", f"versionCode {code}"),
        (r'versionName "[^"]*"', f'versionName "{name}"'),
        (r"signingConfigs \{", SIGNING),
        (r"(release \{[^}]*?)signingConfig signingConfigs\.debug", r"\1signingConfig signingConfigs.release"),
    ]
    for pattern, repl in steps:
        src, n = re.subn(pattern, repl, src, count=1)
        if n != 1:
            sys.exit(f"patch-android-release: pattern not found: {pattern}")
    return src


if __name__ == "__main__":
    path, name, code = sys.argv[1], sys.argv[2], int(sys.argv[3])
    with open(path, encoding="utf-8") as f:
        out = patch(f.read(), name, code)
    with open(path, "w", encoding="utf-8") as f:
        f.write(out)
