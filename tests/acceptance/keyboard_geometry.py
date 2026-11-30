"""Read the visible IME content edge, excluding its transparent full-screen window."""
import re


def keyboard_content_top(windows):
    candidates = []
    for block in re.split(r"(?=Window #\d+)", windows):
        if not re.match(r"Window #\d+ Window\{[^\n]*\bInputMethod\}", block):
            continue
        if "mHasSurface=true" not in block or "isVisible=true" not in block:
            continue
        if re.search(r"Surface:\s+shown=false", block):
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
