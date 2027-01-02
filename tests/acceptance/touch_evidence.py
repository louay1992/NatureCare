"""Preserve a missed tap on an isolated device before the next step rotates logcat."""
from pathlib import Path
import re
import subprocess
import sys


def save_touch_log(adb, package, out, stem, *, with_tags=False):
    try:
        pid = adb("shell", "pidof", "-s", package, check=False).strip()
        if not re.fullmatch(r"[1-9][0-9]*", pid):
            return
        raw = adb("logcat", "-d", "-v", "threadtime", "--pid=" + pid,
                  "ReactHost:V", "ReactNative:V", "SurfaceMountingManager:V", "ReactNativeJS:V",
                  "ExpoUpdates:V", "Worklets:W", "Reanimated:W", "*:E", check=False)
        redactor = Path(__file__).with_name("android_diagnostics.py")
        clean = subprocess.run([sys.executable, str(redactor), "--redact-logcat"], input=raw,
                               capture_output=True, text=True, check=True, timeout=45).stdout
        (Path(out) / (stem + "-process.txt")).write_text(clean, encoding="utf-8")
        if with_tags:
            dump = adb("shell", "dumpsys", "activity", "top", check=False)
            (Path(out) / (stem + "-tags.txt")).write_text("".join(view_tags(dump, package, pid)), encoding="utf-8")
    except Exception as problem:
        # Keep the original assertion. A command error may include unredacted output.
        print("Touch log unavailable:", type(problem).__name__, flush=True)


def view_tags(dump, package, pid):
    """The accessibility XML has no native tags. Keep only indentation, bounds and hex IDs."""
    selected = hierarchy = False
    for line in dump.splitlines():
        clean = line.strip()
        if clean.startswith("ACTIVITY "):
            selected = clean.startswith("ACTIVITY " + package + "/") and ("pid=" + pid) in clean.split()
            hierarchy = False
        elif selected and clean == "View Hierarchy:":
            hierarchy = True
        elif hierarchy:
            if clean.startswith("Looper "):
                break
            entry = re.search(r" (-?\d+,-?\d+--?\d+,-?\d+) (#[0-9a-fA-F]+)\b", line)
            if entry:
                yield " " * (len(line) - len(line.lstrip())) + entry[2] + " " + entry[1] + "\n"
