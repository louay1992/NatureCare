#!/usr/bin/env python3
"""Verify a real EAS APK downloads, explicitly applies, and retains a real OTA.

The exact official fixture and isolated preview are installed; only the preview
package is cleared. No backend login or data mutation is needed. Targets pin the exact APK hash and published update UUID.
"""
import hashlib
import datetime
import zipfile
import struct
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
import xml.etree.ElementTree as ET

target = json.loads(pathlib.Path(sys.argv[1]).read_text())
out = pathlib.Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
pkg = "net.naturecare.delivery.captain.preview"
assert target["package"] == pkg
assert str(uuid.UUID(target["update_id"])) == target["update_id"]
assert str(uuid.UUID(target["embedded_update_id"])) == target["embedded_update_id"]
assert target["embedded_update_id"] != target["update_id"]
assert re.fullmatch(r"[a-f0-9]{64}", target["apk_sha256"])
steps = []
recording = None
official_pkg = "net.naturecare.delivery.captain"
official_hash = "91c0fad6923ff3aa60f16a7601a8f4deae0e6daf7e2088640ad0f03cab699344"
official_url = "https://github.com/louay1992/NatureCare/releases/download/captain-v3.5.3/Delivery-Captain-3.5.3.apk"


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
        (out / "hierarchy-error.txt").write_text(raw)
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


def wait_text(text, timeout=100, exact=False):
    until = time.monotonic() + timeout
    while time.monotonic() < until:
        for node in dump().iter("node"):
            labels = (node.get("text", ""), node.get("content-desc", ""))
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
        embedded=json.loads(archive.read("assets/app.manifest"))
    assert embedded["id"]==target["embedded_update_id"]
    if target.get("update_created_at"):
        published=datetime.datetime.fromisoformat(target["update_created_at"].replace("Z","+00:00")).timestamp()*1000
        assert published>embedded["commitTime"], "OTA must be newer than embedded JavaScript"
    record("Verified the exact signed EAS APK; SHA-256 matches")
    tools = sorted((pathlib.Path(os.environ["ANDROID_HOME"]) / "build-tools").glob("*/apksigner"))
    assert tools, "Android signing tools not found"
    signer = str(tools[-1])
    cert = subprocess.check_output([signer, "verify", "--verbose", "--print-certs", str(apk)], text=True)
    (out / "preview-signature.txt").write_text(cert)
    match = re.search(r"certificate SHA-256 digest: ([a-fA-F0-9]+)", cert)
    assert match
    assert re.search(r"Verified using v2.*true",cert)
    preview_certificate = match.group(1).lower()
    assert preview_certificate != "a4e18905a53de6c77fa238cfbbc238589655928694e51614102b81ad67ad6b62"
    assert "CN=Android Debug" not in cert
    if target.get("certificate_sha256"):
        assert preview_certificate==target["certificate_sha256"], "Preview signing identity changed"
    official = out / "official.apk"
    subprocess.run(["curl", "--fail", "--location", "--silent", "--show-error", official_url, "--output", str(official)], check=True, timeout=240)
    assert hashlib.sha256(official.read_bytes()).hexdigest() == official_hash
    adb("install", "-r", str(official))
    before_official = adb("shell", "dumpsys", "package", official_pkg)
    assert "versionCode=35003 " in before_official
    adb("install", "-r", str(apk))
    after_official = adb("shell", "dumpsys", "package", official_pkg)
    assert "versionCode=35003 " in after_official
    official_device_path = adb("shell", "pm", "path", official_pkg).strip().removeprefix("package:")
    assert official_hash in adb("shell", "sha256sum", official_device_path)
    record("Installed preview beside official captain 3.5.3; official APK bytes and version unchanged")
    adb("shell", "pm", "clear", pkg)
    details = adb("shell", "dumpsys", "package", pkg)
    assert "versionCode=" + str(target["version_code"]) + " " in details
    installed_preview_path=adb("shell","pm","path",pkg).strip().removeprefix("package:")
    assert target["apk_sha256"] in adb("shell","sha256sum",installed_preview_path)
    (out / "package.txt").write_text(details)
    adb("shell", "input", "keyevent", "KEYCODE_WAKEUP")
    adb("shell", "wm", "dismiss-keyguard")
    adb("logcat", "-c")
    # AnimatedLogo continuously invalidates UIAutomator's idle hierarchy. Use the
    # app's real system reduced-motion path rather than changing the binary.
    for setting in ("window_animation_scale","transition_animation_scale","animator_duration_scale"):
        adb("shell", "settings", "put", "global", setting, "0")
    recording = subprocess.Popen(["adb", "shell", "screenrecord", "--size", "720x1600", "--bit-rate", "2000000", "--time-limit", "180", "/sdcard/captain-preview-flow.mp4"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    adb("shell", "am", "start", "-W", "-n", pkg + "/.MainActivity")
    wait_text(target["embedded_update_id"][:8], timeout=180)
    wait_text(target["embedded_message"])
    screenshot("01-embedded")
    record("Installed the preview package and rendered embedded JavaScript")
    tap("جلب آخر تعديل")
    wait_text("المعاينة جاهزة؛ احفظ عملك قبل تطبيقها", timeout=240)
    wait_text(target["embedded_update_id"][:8])
    screenshot("02-downloaded-not-applied")
    record("Downloaded compatible OTA; embedded JavaScript stayed active")
    tap("تطبيق المعاينة")
    tap("لاحقاً")
    wait_text(target["embedded_update_id"][:8])
    tap("تطبيق المعاينة")
    tap("حفظت عملي، طبّق المعاينة")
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
    # Exercise the new bar on a 375dp phone, enlarged system text and landscape.
    adb("shell", "wm", "size", "750x1540")
    adb("shell", "wm", "density", "320")
    adb("shell", "settings", "put", "system", "font_scale", "2.0")
    adb("shell", "settings", "put", "global", "window_animation_scale", "0")
    adb("shell", "settings", "put", "global", "transition_animation_scale", "0")
    adb("shell", "settings", "put", "global", "animator_duration_scale", "0")
    adb("shell", "am", "force-stop", pkg)
    adb("shell", "am", "start", "-W", "-n", pkg + "/.MainActivity")
    wait_text(target["update_id"][:8], timeout=120)
    action=wait_text("جلب آخر تعديل",exact=True)
    l,t,r,b=map(int,re.findall(r"\d+",action.get("bounds","")))
    assert 0<=l<r<=750 and 0<=t<b<=1540, "Preview action clipped at 375dp / font scale 2"
    bar=next(n for n in dump().iter("node") if n.get("resource-id","").endswith("captain-preview-tools"))
    _,top,_,bottom=map(int,re.findall(r"\d+",bar.get("bounds","")))
    assert bottom-top<1540*0.5, "Preview bar consumes the large-text viewport"
    screenshot("05-small-phone-large-text-reduced-motion")
    record("Preview action remains visible on 375dp with font scale 2 and system animations disabled")
    adb("shell", "settings", "put", "system", "font_scale", "1.0")
    adb("shell", "settings", "put", "system", "accelerometer_rotation", "0")
    adb("shell", "settings", "put", "system", "user_rotation", "1")
    adb("shell", "wm", "user-rotation", "lock", "1")
    # Pin the actual viewport as landscape too; assert pixels rather than a setting alone.
    adb("shell", "wm", "size", "1540x750")
    adb("shell", "am", "force-stop", pkg)
    adb("shell", "am", "start", "-W", "-n", pkg + "/.MainActivity")
    wait_text(target["update_id"][:8],timeout=90)
    wait_text("جلب آخر تعديل",exact=True)
    screenshot("06-landscape")
    dimensions=struct.unpack(">II",(out/"06-landscape.png").read_bytes()[16:24])
    assert dimensions[0]>dimensions[1], "Landscape viewport was not exercised"
    record("Preview revision and action remain present in a verified landscape viewport")
    crash = adb("logcat", "-d", "-b", "crash")
    (out / "crash.txt").write_text(crash)
    assert not re.search(r"FATAL EXCEPTION|Fatal signal", crash), crash
    result = {"passed": True, "target": target, "steps": steps,
              "preview_certificate_sha256": preview_certificate, "official_coinstalled": True, "official_sha256": official_hash,
              "api": adb("shell", "getprop", "ro.build.version.sdk").strip(),
              "abi": adb("shell", "getprop", "ro.product.cpu.abilist").strip(),
              "backend_acceptance": "not exercised; no signed-in business data"}
    (out / "result.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
finally:
    (out / "final-screen.png").write_bytes(adb("exec-out", "screencap", "-p", binary=True))
    if recording is not None:
        adb("shell", "pkill", "-2", "screenrecord", check=False)
        try: recording.wait(timeout=15)
        except subprocess.TimeoutExpired: recording.terminate()
        subprocess.run(["adb", "pull", "/sdcard/captain-preview-flow.mp4", str(out / "preview-flow.mp4")], capture_output=True, timeout=60)
    (out / "logcat.txt").write_text(adb("logcat", "-d", check=False))
    (out / "steps.json").write_text(json.dumps(steps, ensure_ascii=False, indent=2))
    # Artifact evidence includes screenshots and hashes, not a duplicate 100MB APK.
    (out / "preview.apk").unlink(missing_ok=True)
    (out / "official.apk").unlink(missing_ok=True)
