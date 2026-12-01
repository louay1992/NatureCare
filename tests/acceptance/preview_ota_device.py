#!/usr/bin/env python3
"""Verify a real EAS APK downloads, explicitly applies, and retains a real OTA.

Only the isolated preview package is installed/cleared. No backend login or data
mutation is needed. Targets pin the exact APK hash and published update UUID.
"""
import hashlib
import datetime
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import time
import urllib.parse
import uuid
import zipfile
import xml.etree.ElementTree as ET

target = json.loads(pathlib.Path(sys.argv[1]).read_text())
out = pathlib.Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
pkg = "net.naturecare.marketer.preview"
assert target["package"] == pkg
assert str(uuid.UUID(target["update_id"])) == target["update_id"]
assert str(uuid.UUID(target["embedded_update_id"])) == target["embedded_update_id"]
assert target["embedded_update_id"] != target["update_id"]
assert re.fullmatch(r"[a-f0-9]{64}", target["apk_sha256"])
steps = []


def adb(*args, check=True, binary=False):
    r = subprocess.run(["adb", *args], capture_output=True, text=not binary, timeout=180)
    if check and r.returncode:
        raise RuntimeError("adb: " + str(r.stderr))
    return r.stdout


def record(name):
    steps.append(name)
    print(name, flush=True)


def dump():
    # Never accept a stale hierarchy after a failed dump.
    adb("shell", "rm", "-f", "/sdcard/preview-ui.xml", check=False)
    adb("shell", "uiautomator", "dump", "/sdcard/preview-ui.xml", check=False)
    raw = adb("exec-out", "cat", "/sdcard/preview-ui.xml", check=False)
    if not raw.lstrip().startswith("<?xml"):
        return ET.fromstring("<hierarchy/>")
    (out / "latest.xml").write_text(raw)
    root = ET.fromstring(raw)
    for node in root.iter("node"):
        if node.get("resource-id") == "android:id/aerr_wait":
            tap_node(node)
    return root


def tap_node(node):
    l, t, r, b = map(int, re.findall(r"\d+", node.get("bounds", "")))
    assert r > l and b > t
    adb("shell", "input", "tap", str((l + r) // 2), str((t + b) // 2))


def wait_text(text, timeout=100, exact=False, reject=()):
    until = time.monotonic() + timeout
    while time.monotonic() < until:
        for node in dump().iter("node"):
            labels = (node.get("text", ""), node.get("content-desc", ""))
            if any(message in label for message in reject for label in labels):
                raise AssertionError("Unexpected update status: " + " | ".join(labels))
            if any(text == s if exact else text in s for s in labels):
                return node
        time.sleep(1)
    raise AssertionError("Visible text not found: " + text)


def tap(text, exact=True):
    tap_node(wait_text(text, exact=exact))


def screenshot(name):
    (out / (name + ".png")).write_bytes(adb("exec-out", "screencap", "-p", binary=True))
    (out / (name + ".xml")).write_text(ET.tostring(dump(), encoding="unicode"))


try:
    apk = out / "preview.apk"
    if len(sys.argv) > 3:
        # EAS's authenticated download_build step supplies the exact artifact.
        shutil.copyfile(sys.argv[3], apk)
    else:
        # The internal install link stays outside the public repository.
        apk_url = os.environ["PREVIEW_APK_URL"]
        url = urllib.parse.urlsplit(apk_url)
        assert url.scheme == "https" and url.hostname == "expo.dev"
        assert url.path.startswith("/artifacts/eas/") and url.path.endswith(".apk")
        subprocess.run(["curl", "--fail", "--location", "--silent", "--show-error",
                        "--retry", "2", apk_url, "--output", str(apk)],
                       check=True, timeout=180)
    assert hashlib.sha256(apk.read_bytes()).hexdigest() == target["apk_sha256"]
    with zipfile.ZipFile(apk) as archive:
        embedded = json.loads(archive.read("assets/app.manifest"))
    assert embedded["id"] == target["embedded_update_id"]
    if "update_created_at" in target:
        published = datetime.datetime.fromisoformat(target["update_created_at"].replace("Z", "+00:00"))
        assert published.timestamp() * 1000 > embedded["commitTime"], "OTA must be newer than the APK's embedded update"
        record("Published OTA is newer than the exact APK embedded update")
    record("Verified the exact signed EAS APK; SHA-256 matches")
    if len(sys.argv) > 4:
        old_apk = pathlib.Path(sys.argv[4])
        assert hashlib.sha256(old_apk.read_bytes()).hexdigest() == target["upgrade_from_apk_sha256"]
        assert target["upgrade_from_version_code"] < target["version_code"]
        adb("install", "-r", str(old_apk))
        old_details = adb("shell", "dumpsys", "package", pkg)
        assert "versionCode=" + str(target["upgrade_from_version_code"]) + " " in old_details
        record("Installed the exact previous preview APK for signed upgrade verification")
    adb("install", "-r", str(apk))
    details = adb("shell", "dumpsys", "package", pkg)
    assert "versionCode=" + str(target["version_code"]) + " " in details
    if len(sys.argv) > 4:
        record("Android accepted the signed upgrade to the new preview build number")
    # The OTA journey starts clean; the upgrade check above does not claim signed-in data retention.
    adb("shell", "pm", "clear", pkg)
    (out / "package.txt").write_text(details)
    adb("shell", "input", "keyevent", "KEYCODE_WAKEUP")
    adb("shell", "wm", "dismiss-keyguard")
    adb("logcat", "-c")
    adb("shell", "am", "start", "-W", "-n", pkg + "/.MainActivity")
    wait_text(target["embedded_update_id"][:8], timeout=180)
    wait_text(target["embedded_message"])
    wait_text("تسجيل الدخول")
    screenshot("01-embedded")
    record("Installed the preview package and rendered embedded JavaScript")
    tap("جلب آخر تعديل")
    wait_text("المعاينة جاهزة؛ احفظي عملك قبل تطبيقها", timeout=240, reject=(
        "هذه أحدث معاينة متوافقة مع نسختك", "تعذّر جلب المعاينة"))
    wait_text(target["embedded_update_id"][:8])
    screenshot("02-downloaded-not-applied")
    record("Downloaded compatible OTA; embedded JavaScript stayed active")
    tap("تطبيق المعاينة")
    tap("لاحقاً")
    wait_text(target["embedded_update_id"][:8])
    tap("تطبيق المعاينة")
    tap("حفظت عملي، طبّقي المعاينة")
    wait_text(target["update_id"][:8], timeout=180)
    wait_text(target["updated_message"])
    screenshot("03-applied")
    record("Explicit confirmation restarted into the published update UUID and changed text")
    adb("shell", "am", "force-stop", pkg)
    adb("shell", "am", "start", "-W", "-n", pkg + "/.MainActivity")
    wait_text(target["update_id"][:8], timeout=120)
    wait_text(target["updated_message"])
    tap("جلب آخر تعديل")
    wait_text("هذه أحدث معاينة متوافقة مع نسختك", timeout=120)
    screenshot("04-retained-after-cold-start")
    record("Cold start retained OTA; another check reports current")
    crash = adb("logcat", "-d", "-b", "crash")
    (out / "crash.txt").write_text(crash)
    assert not re.search(r"FATAL EXCEPTION|Fatal signal", crash), crash
    result = {"passed": True, "target": target, "steps": steps,
              "api": adb("shell", "getprop", "ro.build.version.sdk").strip(),
              "abi": adb("shell", "getprop", "ro.product.cpu.abilist").strip(),
              "backend_acceptance": "not exercised; no signed-in business data"}
    (out / "result.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
except Exception:
    screenshot("failure")
    raise
finally:
    (out / "logcat.txt").write_text(adb("logcat", "-d", check=False))
    (out / "steps.json").write_text(json.dumps(steps, ensure_ascii=False, indent=2))
    # Artifact evidence includes screenshots and hashes, not a duplicate 100MB APK.
    (out / "preview.apk").unlink(missing_ok=True)
