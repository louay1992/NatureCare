"""Read the visible IME content edge, excluding its transparent full-screen window."""
import re


def keyboard_content_top(windows):
    candidates = []
    for block in re.split(r"(?=Window #\d+)", windows):
        if not re.match(r"Window #\d+ Window\{[^\n]*\bInputMethod\}", block):
            continue
        if "mHasSurface=true" not in block or "isVisible=true" not in block:
            continue
        frame = re.search(r"(?:mFrame|\bframe)=\[(\d+),(\d+)\]\[(\d+),(\d+)\]", block)
        if not frame:
            continue
        left, top, right, bottom = map(int, frame.groups())
        insets = re.search(r"mGivenVisibleInsets=\[(\d+),(\d+)\]\[(\d+),(\d+)\]", block)
        # Android 15's IME window begins at y=128 but its visible content starts at
        # y=1633 (1505px inset), as the captured Gboard window and screenshot show.
        content_top = top + (int(insets[2]) if insets else 0)
        if right > left and bottom > content_top > 0:
            candidates.append(content_top)
    if not candidates:
        raise ValueError("No visible IME content frame found")
    return min(candidates)


def keyboard_hide_control(root):
    """Only Android's visible IME hide control; an app's Back button is never a substitute."""
    for node in root.iter("node"):
        resource = node.get("resource-id", "")
        package = node.get("package", "")
        description = node.get("content-desc", "").lower()
        system_back = resource == "com.android.systemui:id/back"
        ime_hide = package in ("com.android.systemui", "com.google.android.inputmethod.latin") and (
            "hide keyboard" in description or "إخفاء لوحة المفاتيح" in description)
        if not (system_back or ime_hide) or node.get("enabled") == "false":
            continue
        bounds = re.fullmatch(r"\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]", node.get("bounds", ""))
        if not bounds:
            continue
        left, top, right, bottom = map(int, bounds.groups())
        if left >= 0 and top >= 0 and right - left >= 24 and bottom - top >= 24:
            return node
    return None
