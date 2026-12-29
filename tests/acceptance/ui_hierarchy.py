"""The screen as uiautomator writes it, read back over adb."""
import re
import xml.etree.ElementTree as ET


def parse_hierarchy(xml):
    """The root of a whole hierarchy, or None when the dump failed or came back cut short (a busy emulator, after a
    fling: run 50992011160 ended on half a node), so the caller takes another one instead of reading half a screen."""
    if not (xml or "").strip().startswith("<?xml"):
        return None
    try:
        return ET.fromstring(xml.encode())
    except ET.ParseError:
        return None


def holds_typed(root, value):
    """Whether the field in focus took what was typed into it: a busy emulator drops keys, now one, now all of them. Only
    letters and digits count, whatever their case, because a field may group digits, drop a leading zero or write capitals;
    a password is compared by its length. True also when it cannot be told: nothing was typed, no field holds the focus any
    more, or the screen reads no text for a password."""
    field = next((n for n in root.iter("node") if n.get("class") == "android.widget.EditText" and n.get("focused") == "true"), None)
    if not value or field is None:
        return True
    text = field.get("text") or ""
    if field.get("password") == "true":
        return not text or len(text) == len(value)
    plain = lambda s: "".join(c for c in s if c.isalnum()).casefold().lstrip("0")
    return plain(text) == plain(value)


def close_emulator_dialog(root, adb):
    """Presses «Wait» on Android's «System UI isn't responding» and the like, which a slow emulator draws over the app, and
    says so; True when it did, so the caller reads the screen again (24 December 2026: runs 51572579646, 51572579712 and
    51587678722 failed on it with the sign-in screen drawn behind). A dialog that names a NatureCare app, or none, stays:
    an app of ours that stops responding is the journey's finding, never something to close quietly here."""
    title = next((n.get("text") or "" for n in root.iter("node") if n.get("resource-id") == "android:id/alertTitle"), "")
    wait = next((n for n in root.iter("node") if n.get("resource-id") == "android:id/aerr_wait"), None)
    if wait is None or not title or "naturecare" in title.lower():
        return False
    l, t, r, b = map(int, re.findall(r"\d+", wait.get("bounds")))
    adb("shell", "input tap %d %d" % ((l + r) // 2, (t + b) // 2), check=False)
    print("the emulator's own dialog was closed with «Wait»:", title, flush=True)
    return True
