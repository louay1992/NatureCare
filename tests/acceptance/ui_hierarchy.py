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


def field_in_focus(root):
    return next((n for n in root.iter("node") if n.get("class") == "android.widget.EditText" and n.get("focused") == "true"), None)


def holds_typed(root, value):
    """Whether the field in focus took what was typed into it: a busy emulator drops keys, now one, now all of them. Only
    letters and digits count, whatever their case, because a field may group digits, drop a leading zero or write capitals;
    a password is compared by its length. True also when it cannot be told: nothing was typed, no field holds the focus any
    more, or the screen reads no text for a password."""
    field = field_in_focus(root)
    if not value or field is None:
        return True
    text = field.get("text") or ""
    if field.get("password") == "true":
        return not text or len(text) == len(value)
    plain = lambda s: "".join(c for c in s if c.isalnum()).casefold().lstrip("0")
    return plain(text) == plain(value)


def typed_arrives(dump, value, sleep, still=6, most=60):
    """Whether the typed text arrives, read with dump() once a second. A slow emulator shows it letter by letter, long after
    `input text` returned (29 December 2026: «Device Super» of «Device Supervisor», run 52482859447), so a text that still
    changes is waited for; only one that stands still for `still` readings is lost."""
    last, same = None, 0
    for _ in range(most):
        root = dump()
        if holds_typed(root, value):
            return True
        text = field_in_focus(root).get("text") or ""
        same = same + 1 if text == last else 0
        if same >= still:
            return False
        last = text
        sleep(1)
    return False


def rest_to_type(root, value):
    """What is still missing when the field in focus stopped in the middle of what was typed, else None."""
    field = field_in_focus(root)
    text = "" if field is None or field.get("password") == "true" else field.get("text") or ""
    return value[len(text):] if text and value.startswith(text) and text != value else None


def type_in_focus(value, *, adb, dump, sleep, label, clear, tries=5):
    """Types into the field in focus, which is emptied first with `clear` presses, until it holds the value. A very slow
    emulator loses the end of the text each time (29 December 2026, run 52550370041: «Device S», then «Device Supe» of
    «Device Supervisor»), so a text that stopped in the middle is carried on from there instead of typed all over again."""
    rest = None
    for _ in range(tries):
        adb("shell", "input keyevent KEYCODE_MOVE_END", check=False)
        for _ in range(0 if rest else clear):
            adb("shell", "input keyevent KEYCODE_DEL", check=False)
        if value:
            adb("shell", "input text '" + (rest or value).replace(" ", "%s") + "'")
        if typed_arrives(dump, value, sleep):
            return
        rest = rest_to_type(dump(), value)
        print("the typed text did not arrive in «%s»; %s" % (label, "the rest of it is typed" if rest else "it is typed again"), flush=True)
    raise RuntimeError("the typed text never arrived in " + label)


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


def resumed_activity(read, clock, sleep):
    """Wait at most four seconds for a real resumed activity after a single Back.
    Return the first populated read, even if it is still our app. Let adb errors propagate."""
    deadline = clock() + 4
    while True:
        lines = [line for line in read().splitlines()
                 if re.search(r"\b(?:topResumedActivity|mResumedActivity)\s*[:=]\s*ActivityRecord\{", line)
                 and re.search(r"[a-zA-Z0-9_.]+/[a-zA-Z0-9_.$]+", line)]
        if lines:
            return "\n".join(lines)
        remaining = deadline - clock()
        if remaining <= 0:
            raise RuntimeError("No resumed activity recorded by Android after Back")
        sleep(min(0.25, remaining))
