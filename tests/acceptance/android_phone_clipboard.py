#!/usr/bin/env python3
"""Build the isolated, test-only clipboard companion with Android SDK tools already used by the APK job.

    python3 tests/acceptance/android_phone_clipboard.py build <output.apk>

No Gradle dependency/download is needed. The key is an ephemeral test key, never the application's release key.
The companion is not bundled into NatureCare. Its only purpose is real Unicode ClipboardManager copy/paste on
the emulator; evidence from it must not be described as a WhatsApp copy/paste test.
"""
from pathlib import Path
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile


def version(path):
    return tuple(int(part) for part in re.findall(r"\d+", path.name))


def build(destination):
    sdk = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT")
    if not sdk:
        raise RuntimeError("Android SDK is required; run this in the existing acceptance APK build job")
    sdk = Path(sdk)
    platforms = sorted((sdk / "platforms").glob("android*/android.jar"), key=lambda path: version(path.parent))
    tool_dirs = sorted((sdk / "build-tools").glob("*"), key=version)
    if not platforms or not tool_dirs:
        raise RuntimeError("Android platform and build-tools are required")
    android_jar = platforms[-1]
    build_tools = tool_dirs[-1]
    source = Path(__file__).with_suffix("")
    destination = Path(destination).resolve()
    destination.parent.mkdir(parents=True, exist_ok=True)
    for binary in ("javac", "keytool"):
        if not shutil.which(binary):
            raise RuntimeError(binary + " is required")
    for binary in ("d8", "aapt2", "zipalign", "apksigner"):
        if not (build_tools / binary).is_file():
            raise RuntimeError("Missing Android build tool: " + binary)

    def run(*command):
        subprocess.run([str(value) for value in command], check=True, capture_output=True, text=True)

    with tempfile.TemporaryDirectory(prefix="naturecare-test-clipboard-") as temporary:
        work = Path(temporary)
        classes, dex = work / "classes", work / "dex"
        classes.mkdir()
        dex.mkdir()
        run("javac", "-source", "8", "-target", "8", "-encoding", "UTF-8", "-classpath", android_jar,
            "-d", classes, source / "ClipboardActivity.java")
        run(build_tools / "d8", "--min-api", "28", "--lib", android_jar, "--output", dex,
            *sorted(classes.rglob("*.class")))
        unsigned, aligned = work / "unsigned.apk", work / "aligned.apk"
        run(build_tools / "aapt2", "link", "-o", unsigned, "--manifest", source / "AndroidManifest.xml",
            "-I", android_jar, "--min-sdk-version", "28", "--target-sdk-version", "35")
        with zipfile.ZipFile(unsigned, "a", zipfile.ZIP_DEFLATED) as archive:
            archive.write(dex / "classes.dex", "classes.dex")
        run(build_tools / "zipalign", "-f", "4", unsigned, aligned)
        # Disposable fixture identity, unrelated to either NatureCare release signing key.
        key = work / "test-only.jks"
        run("keytool", "-genkeypair", "-noprompt", "-keystore", key, "-storepass", "test-only",
            "-keypass", "test-only", "-alias", "acceptance", "-keyalg", "RSA", "-keysize", "2048",
            "-validity", "30", "-dname", "CN=NatureCare disposable acceptance fixture")
        run(build_tools / "apksigner", "sign", "--ks", key, "--ks-key-alias", "acceptance",
            "--ks-pass", "pass:test-only", "--key-pass", "pass:test-only", "--out", destination, aligned)
        run(build_tools / "apksigner", "verify", destination)
    print("Built synthetic clipboard fixture:", destination)


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] != "build":
        raise SystemExit(__doc__)
    try:
        build(sys.argv[2])
    except subprocess.CalledProcessError as error:
        print(error.stdout or "", file=sys.stderr)
        print(error.stderr or "", file=sys.stderr)
        raise SystemExit(error.returncode)
