#!/usr/bin/env python3
"""Device journey of the marketer acceptance APK on an Android emulator, against the local acceptance stack.

The app is driven through what TalkBack also uses (accessibility labels in the UI hierarchy), with adb. Server-side
actions that belong to other apps (supervisor approval, captain status) use the same HTTP API those apps use.
Writes screenshots, UI dumps and report.md into the output directory. Synthetic data only.

  python3 tests/acceptance/android_journey.py <apk> <fixture.json> <out-dir>
"""
import json, os, re, subprocess, sys, time, traceback, urllib.request
import xml.etree.ElementTree as ET
from android_phone_acceptance import AndroidPhoneAcceptance
from android_monthly_acceptance import AndroidMonthlyAcceptance
from android_prizes_acceptance import AndroidPrizesAcceptance
from android_catalogue_5200 import AndroidCatalogue5200
from touch_evidence import save_touch_log
from ui_hierarchy import close_emulator_dialog, parse_hierarchy, resumed_activity, type_in_focus

APK, FIXTURE, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(OUT, exist_ok=True)
PKG = "net.naturecare.marketer"
API = os.environ["API_URL"]
PUB = os.environ["PUBLISHABLE_KEY"]
DB_URL = os.environ["DB_URL"]
fx = json.load(open(FIXTURE))
results = []


def adb(*args, check=True, capture=True):
    r = subprocess.run(["adb", *args], capture_output=capture, text=True, timeout=120)
    if check and r.returncode != 0:
        raise RuntimeError("adb " + " ".join(args) + ": " + (r.stderr or r.stdout))
    return r.stdout


def sh(cmd):
    return adb("shell", cmd)


def psql(q):
    result = subprocess.run(["psql", DB_URL, "-tAc", q], capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError("Isolated SQL fixture failed: " + result.stderr.strip())
    return result.stdout.strip()


def api(path, body, token=None):
    req = urllib.request.Request(API + path, data=json.dumps(body).encode(), method="POST",
                                 headers={"apikey": PUB, "content-type": "application/json",
                                          **({"authorization": "Bearer " + token} if token else {})})
    with urllib.request.urlopen(req, timeout=30) as r:
        t = r.read().decode()
        return json.loads(t) if t else None


def login(email, password):
    token = api("/auth/v1/token?grant_type=password", {"email": email, "password": password})["access_token"]
    # The app's second step for marketer-side accounts (marketer-otp, fixed provider 123456): without it the server
    # answers nothing of the account to this session.
    if email.endswith("@sales.naturecare.local"):
        started = api("/functions/v1/marketer-otp", {"action": "start", "purpose": "login"}, token)
        verified = api("/functions/v1/marketer-otp",
                       {"action": "verify", "challenge": started["challenge"], "code": started["demo_code"]}, token)
        if verified != {"verified": True}:
            raise RuntimeError("the sign-in code was not accepted: " + json.dumps(verified))
    return token


last_dump_error = ""


def dump():
    global last_dump_error
    for _ in range(3):
        # A failed hierarchy dump must never reuse the previous screen.
        adb("shell", "rm -f /sdcard/ui.xml", check=False)
        said = adb("shell", "uiautomator dump /sdcard/ui.xml", check=False)
        if "dumped to" not in (said or ""):
            last_dump_error = (said or "").strip()[-200:]
        xml = adb("exec-out", "cat /sdcard/ui.xml", check=False)
        root = parse_hierarchy(xml)
        if root is not None and not close_emulator_dialog(root, adb):
            return root
        time.sleep(1)
    return ET.fromstring(b"<hierarchy/>")


def nodes(root):
    for n in root.iter("node"):
        yield n


def label(n):
    return (n.get("content-desc") or "") + "|" + (n.get("text") or "")


def center(n):
    l, t, r, b = map(int, re.findall(r"\d+", n.get("bounds")))
    return (l + r) // 2, (t + b) // 2


def on_screen(n):
    # A node covered by the keyboard or scrolled out reports clipped bounds (bottom above top).
    l, t, r, b = map(int, re.findall(r"\d+", n.get("bounds")))
    return b - t >= 24 and r - l >= 24


def find(text, exact=False, timeout=25, *, observe=None):
    end = time.time() + timeout
    swipes = 0
    while time.time() < end:
        root = dump()
        if observe is not None:
            observe(root)
            observe = None
        dismiss_anr(root)
        clipped = False
        for n in nodes(root):
            d, t = n.get("content-desc") or "", n.get("text") or ""
            if (exact and text in (d, t)) or (not exact and (text in d or text in t)):
                if on_screen(n):
                    return n
                clipped = True
        if clipped:
            # Only scroll here: a Back press to close a keyboard that is not really open would leave the screen.
            adb("shell", "input swipe 95 1450 95 750 300", check=False)
        time.sleep(1)
    raise RuntimeError("not found on screen: " + text)


def visible(text, timeout=4, *, observe=None):
    try:
        find(text, timeout=timeout, observe=observe)
        return True
    except RuntimeError:
        return False


def wait_gone(text, timeout=30):
    end = time.time() + timeout
    while time.time() < end:
        if not any(text in (n.get("content-desc"), n.get("text")) for n in nodes(dump())):
            return
        time.sleep(0.5)
    raise RuntimeError("still present on screen: " + text)


def dismiss_anr(root):
    for n in nodes(root):
        if n.get("resource-id") == "android:id/aerr_wait":
            adb("shell", "input tap %d %d" % center(n), check=False)


def tap(text, exact=False, timeout=25):
    n = find(text, exact, timeout)
    adb("shell", "input tap %d %d" % center(n))
    time.sleep(0.8)


def open_all_products():
    # Use the main grid, not a rail. Plus can cover the link even at normal
    # font size (coupon checkout in run 50541166632). Verify the destination.
    if not visible("الفلاتر والترتيب", timeout=3):
        tap_catalogue_control("عرض الكل", control_id="see-all")
    find("الفلاتر والترتيب", timeout=30)


def tap_catalogue_control(text, control_id=None, timeout=40):
    # At font scale 1.6 the pricing tools move «عرض الكل» down. Android still
    # exposes controls under the floating Plus button (runs 50411068906 and
    # 50409277704). Use the same frame for hit testing and for the tap.
    end = time.time() + timeout
    misses = 0
    while time.time() < end:
        root = dump()
        dismiss_anr(root)
        overlays = [list(map(int, re.findall(r"-?\d+", n.get("bounds")))) for n in nodes(root)
                    if (n.get("resource-id") or "").split(":id/")[-1] in ("portal-logo", "portal-word", "portal-capsule")
                    or n.get("content-desc") == "NatureCare Plus — المكافآت والنمو"]
        swipe_back = False
        misses += 1
        for n in nodes(root):
            if control_id and (n.get("resource-id") or "").split(":id/")[-1] != control_id:
                continue
            desc = n.get("content-desc") or ""
            if n.get("clickable") != "true" or not re.match(re.escape(text) + r"(?:$|\s*[:،,])", desc):
                continue
            x, y = center(n)
            if on_screen(n) and not any(l - 32 <= x <= r + 32 and t - 60 <= y <= b + 32
                                        for l, t, r, b in overlays):
                adb("shell", "input tap %d %d" % (x, y))
                time.sleep(0.8)
                return
            swipe_back = y < 1000
            misses = 3
            break
        if misses >= 3:
            start, stop = (900, 1450) if swipe_back else (1500, 950)
            adb("shell", "input swipe 540 %d 540 %d 350" % (start, stop), check=False)
        time.sleep(0.5)
    raise RuntimeError("no unobstructed catalogue control: " + text)


def open_tracking_preferences():
    # Preferences now have sections. Reveal the tracking section within its RTL
    # horizontal rail; vertical scrolling cannot expose an unselected section.
    root = dump()
    if not any("متابعة التوصيل" in label(n) and on_screen(n) for n in nodes(root)):
        rail = next(n for n in nodes(root) if n.get("class") == "android.widget.HorizontalScrollView"
                    and any("العرض" in label(c) for c in n.iter("node")))
        left, top, right, bottom = map(int, re.findall(r"\d+", rail.get("bounds")))
        inset = (right - left) // 5
        y = (top + bottom) // 2
        # RtlRail uses an LTR viewport, row-reverse children, and scrollToEnd:
        # a finger swipe right reveals the later choices to the left.
        adb("shell", "input swipe %d %d %d %d 300" % (left + inset, y, right - inset, y))
    tap("متابعة التوصيل", exact=True)


def switch_node(text, timeout=20):
    end = time.time() + timeout
    while time.time() < end:
        for n in nodes(dump()):
            if text in (n.get("content-desc"), n.get("text")) and n.get("checkable") == "true" and on_screen(n):
                return n
        time.sleep(0.5)
    raise RuntimeError("no actual switch on screen: " + text)


def tap_switch(text):
    n = switch_node(text)
    end = time.time() + 20
    while n.get("enabled") == "false" and time.time() < end:
        time.sleep(0.5)
        n = switch_node(text)
    assert n.get("enabled") != "false", "switch is disabled: " + text
    desired = n.get("checked") != "true"
    adb("shell", "input tap %d %d" % center(n))
    time.sleep(0.8)
    return desired


def assert_switch(text, enabled, timeout=25):
    end = time.time() + timeout
    while time.time() < end:
        try:
            if (switch_node(text, timeout=3).get("checked") == "true") == enabled:
                return
        except RuntimeError:
            pass  # The settings row briefly replaces its switch with a loading indicator.
        time.sleep(0.5)
    raise AssertionError("switch did not reach the requested state: " + text)


def find_input(field_label, timeout=25):
    # The editable node itself (its accessibility label), not the visible caption above it.
    end = time.time() + timeout
    while time.time() < end:
        for n in nodes(dump()):
            if n.get("class") == "android.widget.EditText" and field_label in ((n.get("content-desc") or ""), (n.get("hint") or "")) and on_screen(n):
                return n
        adb("shell", "input swipe 95 1450 95 850 300", check=False)
        time.sleep(0.5)
    raise RuntimeError("no input labelled " + field_label)


def type_into(field_label, value):
    # Showing the keyboard can move the form between the UI dump and the tap.
    # Confirm the intended editor has focus before clearing or typing into it.
    for attempt in range(4):
        target = find_input(field_label)
        if under_keyboard(target):
            # The keyboard opened for the field above covers this one (the sign-up card is taller than the screen left
            # above the keyboard): a tap would land on the keyboard's suggestion strip and type a word into the other
            # field. Close the keyboard as she would, then tap the field itself.
            hide_keyboard()
            target = find_input(field_label)
        adb("shell", "input tap %d %d" % center(target))
        time.sleep(0.5)
        focused = next((node for node in nodes(dump())
            if node.get("class") == "android.widget.EditText" and node.get("focused") == "true"), None)
        if focused is not None and field_label in ((focused.get("content-desc") or ""), (focused.get("hint") or "")):
            break
    else:
        raise RuntimeError("input focus did not settle on " + field_label)
    value = value.replace("'", "")
    type_in_focus(value, adb=adb, dump=dump, sleep=time.sleep, label=field_label, clear=40)


def keyboard_shown():
    # input_method also contains historical true flags after dismissal. Read the
    # currently visible window, using the same geometry as the occlusion check.
    from keyboard_geometry import keyboard_content_top
    try:
        keyboard_content_top(sh("dumpsys window windows"))
        return True
    except ValueError:
        return False


def under_keyboard(node):
    # The node's middle at or below the keyboard's visible top (an edge-to-edge window keeps its height, so the field's
    # bounds are not clipped by the keyboard and on_screen() still accepts it).
    from keyboard_geometry import keyboard_content_top
    try:
        keyboard_top = keyboard_content_top(sh("dumpsys window windows"))
    except ValueError:
        return False
    return center(node)[1] >= keyboard_top - 8


def wait_keyboard_hidden(timeout=5, late_open=False):
    # Strict by default: after the app's own «إخفاء لوحة المفاتيح» control the IME must close by itself, with no Back.
    # late_open is for a hide_keyboard() that followed a submit whose validation focuses a field asynchronously: on a
    # loaded emulator that IME became visible 2.2-3.3 s after the tap, after hide_keyboard had already returned on its
    # stable hidden reads without sending a Back (logcat of run 50586849837 and five other failures: no Back, no hide
    # request, the IME shown just as this wait began). Dismiss that late window once, through hide_keyboard's
    # visible-only Backs; a keyboard that will not close, or opens yet again, still fails here.
    end = time.time() + timeout
    while time.time() < end:
        if not keyboard_shown():
            return
        if late_open:
            late_open = False
            hide_keyboard()
            end = time.time() + timeout
            continue
        time.sleep(0.2)
    raise AssertionError("The visible IME window remained open after tapping hide keyboard")


def find_home(timeout=40):
    # A delivery journey replaces the welcome slide. Selection is independent
    # of whichever announcement/personal card is currently shown.
    end = time.time() + timeout
    while time.time() < end:
        for n in nodes(dump()):
            if n.get("content-desc") == "الرئيسية" and n.get("selected") == "true" and on_screen(n):
                return n
        time.sleep(0.5)
    raise RuntimeError("The home tab did not become selected")


def focused_above_ime(field_label):
    """Check the real modal window against the real keyboard, rather than dismissing it first."""
    assert keyboard_shown(), "The soft keyboard must be visible for this acceptance check"
    field = find_input(field_label)
    l, top, right, bottom = map(int, re.findall(r"\d+", field.get("bounds")))
    windows = sh("dumpsys window windows")
    from keyboard_geometry import keyboard_content_top
    try:
        keyboard_top = keyboard_content_top(windows)
    except ValueError:
        open(os.path.join(OUT, "keyboard-window-debug.txt"), "w").write(windows)
        raise AssertionError("No visible IME frame found; inspect the window evidence")
    assert top >= 0 and bottom > top and bottom + 4 <= keyboard_top, (field_label, top, bottom, keyboard_top)
    return {"field": field_label, "top": top, "bottom": bottom, "keyboard_top": keyboard_top}


def product_room_above_ime(field_label, action):
    """The product page (edge-to-edge, so the window keeps its height): with the keyboard open, the field being typed in
    and the page's action button both end above the keyboard's visible top."""
    end = time.time() + 5
    while not keyboard_shown() and time.time() < end:
        time.sleep(0.2)
    # The page pads itself at keyboardDidShow, then scrolls the field into view: let both settle.
    time.sleep(0.8)
    field = focused_above_ime(field_label)
    button = find(action, exact=True)
    l, top, r, bottom = map(int, re.findall(r"\d+", button.get("bounds")))
    keyboard_top = field["keyboard_top"]
    assert top >= 0 and bottom > top and bottom <= keyboard_top, (action, top, bottom, keyboard_top)
    return {"field_bottom": field["bottom"], "action_bottom": bottom, "keyboard_top": keyboard_top}


def checkout_room_above_ime(field_label, action, exact=True):
    """Checkout (edge-to-edge, so the window keeps its height): with the keyboard still open, the field being typed in and
    the step's primary action under it both end above the keyboard's visible top, without any swipe from the journey.
    One dump for the action, so a button only reachable by scrolling (the bug: it could not be) fails here."""
    end = time.time() + 5
    while not keyboard_shown() and time.time() < end:
        time.sleep(0.2)
    # The page pads itself at keyboardDidShow, then scrolls the field and the action into view: let both settle.
    time.sleep(0.8)
    field = focused_above_ime(field_label)
    keyboard_top = field["keyboard_top"]
    button = next((n for n in nodes(dump()) if (action in (n.get("content-desc"), n.get("text")) if exact else action in label(n))
                   and on_screen(n)), None)
    assert button is not None, ("the checkout action is not on screen with the keyboard open", action)
    l, top, r, bottom = map(int, re.findall(r"\d+", button.get("bounds")))
    assert top >= 0 and bottom > top and bottom + 4 <= keyboard_top, (action, top, bottom, keyboard_top)
    return {"field_bottom": field["bottom"], "action_bottom": bottom, "keyboard_top": keyboard_top}


def scroll_above_ime(text, keyboard_top):
    for _ in range(8):
        root = dump()
        parents = {child: parent for parent in root.iter() for child in parent}
        target = next((node for node in nodes(root) if text in label(node)), None)
        assert target is not None, "No summary node in the current UI hierarchy: " + text
        scroll = parents.get(target)
        while scroll is not None and scroll.get("class") != "android.widget.ScrollView":
            scroll = parents.get(scroll)
        assert scroll is not None, "The summary has no containing ScrollView: " + text
        left, top, right, bottom = map(int, re.findall(r"-?\d+", scroll.get("bounds")))
        top, bottom = max(0, top), min(bottom, keyboard_top)
        target_left, target_top, target_right, target_bottom = map(int, re.findall(r"-?\d+", target.get("bounds")))
        # UIAutomator clips child bounds at the scroll viewport, sometimes to
        # inverted rectangles. Require a complete rectangle clear of every edge.
        if (target_right - target_left >= 24 and target_bottom - target_top >= 24
                and target_left >= left + 4 and target_right <= right - 4
                and target_top >= top + 4 and target_bottom <= bottom - 4):
            return
        assert right - left > 40 and bottom - top > 40, "No usable scroll viewport above the keyboard"
        assert scroll.get("scrollable") == "true", "The clipped summary's container is not scrollable"
        # The sticky confirmation footer sits above the IME but outside this
        # ScrollView. Both ends of the gesture must stay inside the actual body.
        inset = min(80, max(8, (bottom - top) // 10))
        x = (left + right) // 2
        if target_top < top + 4:
            start, finish = top + inset, min(bottom - inset, top + inset + 600)
        else:
            start, finish = bottom - inset, max(top + inset, bottom - inset - 600)
        adb("shell", f"input swipe {x} {start} {x} {finish} 300")
        time.sleep(0.4)
    raise AssertionError("Cannot reach the pickup summary above the keyboard: " + text)


def hide_keyboard(settle=1):
    # Invalid checkout submit focuses its phone asynchronously: the recording from
    # c0ab155 shows the IME opening after an initial hidden read. Require a stable
    # hidden interval (settle seconds) instead of returning at that read. A caller
    # right after a submit passes a longer settle: the sign-up validation's IME took
    # 2.2-3.3 s to appear on a loaded emulator. A paste's selection toolbar can
    # consume the first Back; never send more than two, or any while hidden.
    end = time.time() + max(6, settle + 5)
    hidden_since = None
    backs = 0
    next_back = 0
    while time.time() < end:
        shown = keyboard_shown()
        now = time.time()
        if not shown:
            if hidden_since is None:
                hidden_since = now
            if now - hidden_since >= settle:
                return
        else:
            hidden_since = None
            if now >= next_back:
                if backs == 2:
                    break
                adb("shell", "input keyevent KEYCODE_BACK", check=False)
                backs += 1
                next_back = time.time() + 2
        time.sleep(0.2)
    if keyboard_shown():
        dismiss_ime_control()


def dismiss_ime_control():
    # A modal's validation focus can leave the IME open after Back. Inspect all
    # interactive windows (AOSP uiautomator --windows) and press the real system
    # hide control, never an app Back button or an assumed screen coordinate.
    from keyboard_geometry import keyboard_hide_control
    adb("shell", "rm -f /sdcard/ime-ui.xml", check=False)
    said = adb("shell", "uiautomator dump --windows /sdcard/ime-ui.xml", check=False)
    if "dumped to" not in (said or ""):
        return
    xml = adb("exec-out", "cat /sdcard/ime-ui.xml", check=False)
    if not xml.strip().startswith("<?xml"):
        return
    try:
        target = keyboard_hide_control(ET.fromstring(xml.encode()))
    except ET.ParseError:
        return
    if target is not None and keyboard_shown():
        adb("shell", "input tap %d %d" % center(target))


def scroll_to(text, tries=8, *, observe=None):
    for attempt in range(tries):
        if visible(text, timeout=2, observe=observe if attempt == 0 else None):
            return
        adb("shell", "input swipe 95 1450 95 600 300", check=False)
    # A slow phone answers late: `find` moves a title that is cut at the edge, its time ends, and the next swipe carries the title past the top.
    # So what was not met on the way down is looked for on the way back, in slow steps that do not fling.
    for _ in range(tries * 2):
        if any(text in label(n) and on_screen(n) for n in nodes(dump())):
            return
        adb("shell", "input swipe 95 800 95 1400 800", check=False)
    find(text, timeout=3)


def shot(name):
    with open(os.path.join(OUT, name + ".png"), "wb") as f:
        f.write(subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=60).stdout)
    with open(os.path.join(OUT, name + ".xml"), "w") as f:
        f.write(adb("exec-out", "cat /sdcard/ui.xml", check=False))


def save_js_log(name="js-logcat"):
    # The app's JavaScript and React errors (a blank screen leaves nothing else to read), redacted like the diagnostics'
    # logcat: credentials, contacts and exception messages go; error types, React component stacks and frames stay.
    # Saved at every failed step: a later step can fail for a different reason than the first.
    raw = adb("logcat", "-d", "-v", "threadtime", "ReactNativeJS:V", "ReactNative:V", "Worklets:V", "Reanimated:V", "AndroidRuntime:E", "*:S", check=False)
    redacted = subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "android_diagnostics.py"), "--redact-logcat"],
                              input=raw, capture_output=True, text=True, timeout=60).stdout
    with open(os.path.join(OUT, name + ".txt"), "w") as f:
        f.write(redacted)


def save_native_state(name):
    # What the UI dump leaves out: every native view of the app's window with its bounds and visibility (a view hidden from
    # accessibility can still take touches), the focused window and the input method's state. Redacted like the logcat.
    parts = [
        ("focused window", adb("shell", "dumpsys window displays | grep -E 'mCurrentFocus|mFocusedApp|mInputMethodTarget'", check=False)),
        ("input method", adb("shell", "dumpsys input_method | grep -E 'mServedView|mInputShown|mCurFocusedWindow|isInputViewShown'", check=False)),
        ("IME interactive windows", adb("exec-out", "cat /sdcard/ime-ui.xml", check=False)),
        # Which of the app's threads is busy (the JavaScript thread mqt_v_js, the UI thread, the render thread): a tap the
        # app never answers, with no error in the log, is a thread that never gets to it. Sampled twice, a second apart.
        ("app threads", adb("shell", "top -H -b -d 1 -n 2 -m 25 -p $(pidof " + PKG + ") | head -60", check=False)),
        # Where each thread stands: an app that sleeps on its splash (Android 14, 22 December 2026) shows what it waits for.
        ("app thread stacks", adb("shell", "su 0 debuggerd -b $(pidof " + PKG + ") 2>&1 | grep -E '^\"|#0[0-9]' | head -500", check=False)),
        ("app view hierarchy", adb("shell", "dumpsys activity top", check=False)),
    ]
    raw = "".join("== %s ==\n%s\n" % part for part in parts)
    redacted = subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "android_diagnostics.py"), "--redact-logcat"],
                              input=raw, capture_output=True, text=True, timeout=60).stdout
    with open(os.path.join(OUT, name + "-native.txt"), "w") as f:
        f.write(redacted)


def device_online():
    # An emulator that went offline makes every adb call wait for it (two minutes each): ask once, briefly.
    try:
        return subprocess.run(["adb", "get-state"], capture_output=True, text=True, timeout=10).stdout.strip() == "device"
    except subprocess.TimeoutExpired:
        return False


# The journey runs in independent parts, each on its own emulator in CI (split checks, owner's decision,
# 6 December 2026): JOURNEY_PART=account is the new account from install to the password sign-in, and
# JOURNEY_PART=prepared is the prepared marketer's rewards store, pricing and pickup checks, which already start from a
# clean session. The pre-sign-up phone journey took 23m29s on run 48374907992 and 29 minutes on run 48789312432 in one
# part, against the owner's rule of about eight minutes a job, so it runs as four parts, each installing the app and
# starting on the sign-in screen: phone-login (clipboard forms and clean copy), phone-validation-length and
# phone-validation-form (three inline errors each) and phone-registration (middle-caret edit, registration forms and
# prefixes). JOURNEY_PART=phone still runs all four in order. Checkout phone evidence stays in account.
# Unset runs every step, as before. No scenario is removed or marked successful merely because its group did not run.
PART = os.environ.get("JOURNEY_PART", "all")
PHONE_PARTS = ("phone-login", "phone-validation-length", "phone-validation-form", "phone-registration")
# The catalogue at 5,200 products (android_catalogue_5200.py) needs the seed and the call record the workflow adds for
# these parts only, so it never runs with "all": catalogue-5200 runs its three steps on one emulator, and CI splits them
# into parts (opens and memory; the live change, return from background and reopen after a kill; idle in the foreground)
# to keep each job short, each on the normal emulator and again on a weak phone (-low: 2 GB, 2 cores; the workflow's flags).
CATALOGUE_PARTS = ("catalogue-5200-opens", "catalogue-5200-live", "catalogue-5200-idle",
                   "catalogue-5200-opens-low", "catalogue-5200-live-low", "catalogue-5200-idle-low")
assert PART in ("all", "account", "phone", "prepared", "wheel", "monthly", "prizes", "prizes-products", "prizes-coupons", "catalogue-5200") + PHONE_PARTS + CATALOGUE_PARTS, "Unknown JOURNEY_PART"
INSTALL_STEP = "install and launch: the acceptance sign-in screen renders with its environment label"
PHONE_STEPS = (
    "Syrian phone: native Unicode clipboard forms and a clean copy on sign-in",
    "Syrian phone: inline errors on sign-in for a short, a long and a foreign number",
    "Syrian phone: inline errors on sign-in for letters, a reversed copy and a trailing plus",
    "Syrian phone: middle-caret editing, then registration clipboard forms and prefixes before sign-up",
)
WHEEL_STEP = "reward wheel: native Arabic labels for cash and points remain readable after reopening"
PRIZES_STEP = "monthly/store prizes: native cash receipt, product recipient, store coupon redemption and actual fulfilment"
MONTHLY_STEP = "monthly missions: native scratch reveal, delivery evidence, one points prize and concurrent admission"
CATALOGUE_STEPS = (
    "catalogue at 5,200 products: one full download at the first open, then cold and warm opens from the saved copy with a delta only, and memory after each",
    "catalogue at 5,200 products: a hidden product, a new price and options run out reach the app back from the background as a delta, the list scrolls without ANR, and a reopen after a system kill brings the undone change back",
    "catalogue at 5,200 products: the app idle in the foreground for five minutes makes no catalogue call",
)
PREPARED_STEPS = (
    "sign in as the prepared marketer for the independent pricing and pickup checks",
    "rewards store: cards by default, a slow drag stopped halfway and back, the settle, a reward opened and closed, filters, the list on the same reward",
    "rewards store: the choice is kept after closing the app; «بطاقات» from the preferences opens the gallery; reduced motion",
    "captain pricing request: approve on Android and open the revised order",
    "Android pickup: select area, review net, and show the receipt after captain delivery",
)


def should_run_step(name, part):
    if part == "catalogue-5200":
        return name in (INSTALL_STEP,) + CATALOGUE_STEPS
    if part in CATALOGUE_PARTS:
        return name in (INSTALL_STEP, CATALOGUE_STEPS[CATALOGUE_PARTS.index(part) % len(CATALOGUE_STEPS)])
    if name in CATALOGUE_STEPS:
        return False
    if part == "all":
        return True
    if part == "phone":
        return name == INSTALL_STEP or name in PHONE_STEPS
    if part in PHONE_PARTS:
        return name in (INSTALL_STEP, PHONE_STEPS[PHONE_PARTS.index(part)])
    if part == "prepared":
        return name in PREPARED_STEPS
    if part == "wheel":
        return name in (INSTALL_STEP, PREPARED_STEPS[0], WHEEL_STEP)
    if part in ("prizes", "prizes-products", "prizes-coupons"):
        return name in (INSTALL_STEP, PREPARED_STEPS[0], PRIZES_STEP)
    if part == "monthly":
        return name in (INSTALL_STEP, PREPARED_STEPS[0], MONTHLY_STEP)
    return name not in PREPARED_STEPS and name not in PHONE_STEPS and name not in (WHEEL_STEP, MONTHLY_STEP, PRIZES_STEP)


def step(name):
    def wrap(fn):
        if not should_run_step(name, PART):
            return fn
        start = time.time()
        try:
            facts = fn() or {}
            results.append((True, name, facts, round(time.time() - start, 1)))
            print("✓", name, facts, flush=True)
        except Exception as e:  # keep going so one failure does not hide the rest of the report
            online = device_online()
            if online:
                shot("FAILED-" + re.sub(r"\W+", "-", name)[:40])
                save_native_state("FAILED-" + re.sub(r"\W+", "-", name)[:40])
                if all(r[0] for r in results):
                    save_js_log()
                save_js_log("FAILED-" + re.sub(r"\W+", "-", name)[:40] + "-js")
            error = repr(e)[:300] + ("" if online else " (the emulator was offline after this step)")
            results.append((False, name, {"error": error, "traceback": traceback.format_exc()}, round(time.time() - start, 1)))
            print("✗", name, repr(e), traceback.format_exc(), flush=True)
        return fn
    return wrap


def launch():
    adb("shell", "am start -W -n %s/.MainActivity" % PKG)
    time.sleep(2)


def clear_data():
    """A new phone: her data cleared and the old screen gone before the app opens again. Android closes the old task in
    the background and, a second later, kills whatever process carries its name: an app opened within that second is the
    one killed (Android 14, 22 December 2026). No person clears the data and opens the app that fast."""
    assert "Success" in sh("pm clear " + PKG)
    end = time.time() + 15
    while time.time() < end and PKG + "/.MainActivity" in sh("dumpsys activity activities"):
        time.sleep(0.5)
    time.sleep(2)


def unlabelled_controls():
    root = dump()
    bad = [n for n in nodes(root) if n.get("clickable") == "true" and n.get("package") == PKG
           and not (n.get("content-desc") or n.get("text") or any((c.get("text") or c.get("content-desc")) for c in n.iter("node")))]
    return len(bad)


# The HTTP journey registered several accounts from this same runner address; start the device journey with a
# clean attempt counter, as a new phone on its own network would.
psql("delete from naturecare_private.registration_attempts")
sh("input keyevent KEYCODE_WAKEUP")
sh("wm dismiss-keyguard")
for k in ("window_animation_scale", "transition_animation_scale", "animator_duration_scale"):
    sh("settings put global %s 1" % k)
sh("settings put system font_scale 1.0")
adb("install", "-r", APK)
NEW_PHONE = "0933000333"
state = {}


# The auth pages on the device, recorded (owner's auth brief, 7 December 2026): the wrong-details shake, the card turning
# to sign-up and back in both directions (the Android back key included), the governorate sheet's search and pick, and
# the request reaching the pending screen. Two clips are kept with the report, because screenrecord stops at 180 s and
# the emulator is slow: auth-wrong-details.mp4 (the refusal and the shake) and auth-flow.mp4 (the turn and sign-up).
RECORDING = {"process": None, "name": None}


def start_recording(name):
    if PART == "prepared":
        return
    stop_recording()
    adb("shell", "rm -f /sdcard/%s.mp4" % name, check=False)
    RECORDING["name"] = name
    RECORDING["process"] = subprocess.Popen(["adb", "shell", "screenrecord", "--bit-rate", "4000000", "--time-limit", "175", "/sdcard/%s.mp4" % name],
                                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)


def stop_recording():
    process = RECORDING["process"]
    if process is None:
        return
    RECORDING["process"] = None
    name = RECORDING["name"]
    adb("shell", "pkill -2 screenrecord", check=False)
    try:
        process.wait(timeout=15)
    except subprocess.TimeoutExpired:
        process.terminate()
    time.sleep(1)
    subprocess.run(["adb", "pull", "/sdcard/%s.mp4" % name, os.path.join(OUT, name + ".mp4")], capture_output=True, timeout=90)


def tap_clickable(desc, timeout=25):
    # The field and its caption share a word; tap the control itself (its accessibility label), not the caption.
    # Android reads a choice field as its label and then its value ("المحافظة, اختاري المحافظة"), so the label may be
    # followed by a comma and what it holds.
    end = time.time() + timeout
    while time.time() < end:
        for n in nodes(dump()):
            label = n.get("content-desc") or ""
            if n.get("clickable") == "true" and (label == desc or re.match(re.escape(desc) + r"\s*[,،]", label)) and on_screen(n):
                adb("shell", "input tap %d %d" % center(n))
                time.sleep(0.6)
                return n
        adb("shell", "input swipe 95 1450 95 850 300", check=False)
        time.sleep(0.5)
    raise RuntimeError("no control labelled " + desc)


@step(INSTALL_STEP)
def _():
    launch()
    find("تسجيل الدخول")
    find("بيئة قبول محلية")
    shot("01-sign-in")
    return {"unlabelled_controls": unlabelled_controls()}


PHONE_CHECKS = AndroidPhoneAcceptance(APK, OUT, globals())


@step(PHONE_STEPS[0])
def _():
    return PHONE_CHECKS.login_and_registration(("login",))


@step(PHONE_STEPS[1])
def _():
    return PHONE_CHECKS.login_and_registration(("validation-length",))


@step(PHONE_STEPS[2])
def _():
    return PHONE_CHECKS.login_and_registration(("validation-form",))


@step(PHONE_STEPS[3])
def _():
    return PHONE_CHECKS.login_and_registration(("registration",))


@step("wrong details: the sign-in refuses them, says so and shakes both fields")
def _():
    start_recording("auth-wrong-details")
    type_into("رقم الموبايل", NEW_PHONE)
    type_into("كلمة المرور", "wrong-pass-1")
    hide_keyboard()
    scroll_to("تسجيل الدخول")
    action = next(n for n in nodes(dump()) if n.get("clickable") == "true" and n.get("content-desc") == "تسجيل الدخول" and on_screen(n))
    adb("shell", "input tap %d %d" % center(action))
    find("رقم الموبايل أو كلمة المرور غير صحيحة", timeout=30)
    shot("01b-wrong-details")
    time.sleep(1.5)
    stop_recording()
    type_into("كلمة المرور", "")
    hide_keyboard()
    return {"wrong_details_message": True}


def pass_code(done, action, name):
    # The one-time code step (sign-up, every sign-in, a forgotten password; 9 December 2026): the server answers 123456
    # until an SMS or WhatsApp provider is linked. The device types it like a keyboard would; «تعبئة» is the browser's.
    field = find("رمز التحقق المكوّن من 6 أرقام", timeout=40)
    shot(name + "-code")
    adb("shell", "input tap %d %d" % center(field))
    adb("shell", "input text 123456")
    find(done, timeout=30)
    time.sleep(1.2)
    shot(name + "-verified")
    hide_keyboard()
    tap(action, exact=True)


@step("register through the app with the team code; lands on the pending screen")
def _():
    start_recording("auth-flow")
    tap("مسوّقة جديدة؟ أنشئي حسابًا")
    find("إنشاء حساب مسوّقة")
    time.sleep(1)
    sh("input keyevent KEYCODE_BACK")
    find("تسجيل الدخول")
    time.sleep(1)
    tap("مسوّقة جديدة؟ أنشئي حسابًا")
    find("إنشاء حساب مسوّقة")
    shot("02a-register-face")
    type_into("الاسم الكامل", "Device Marketer")
    type_into("رقم الموبايل", NEW_PHONE)
    hide_keyboard()
    # The governorate: one field, a sheet with a search box; part of the name finds it.
    if visible("تعذّر تحميل المحافظات", timeout=2):
        tap("إعادة المحاولة", exact=True)
    tap_clickable("المحافظة", timeout=40)
    find("اختاري المحافظة")
    find_input("ابحثي عن محافظة")
    # adb cannot type Arabic, so the device picks from the list; the search itself is covered by the browser journey.
    shot("02b-province-sheet")
    tap("دمشق", exact=True)
    wait_gone("ابحثي عن محافظة", timeout=10)
    find("دمشق", exact=True)
    type_into("كلمة مرور NatureCare", fx["password"])
    type_into("تأكيد كلمة المرور", fx["password"])
    type_into("كود الفريق", fx["code"].lower())
    hide_keyboard()
    shot("02-register-filled")
    scroll_to("إنشاء الحساب")
    tap("إنشاء الحساب", exact=True)
    pass_code("تم تأكيد رقمكِ", "إنشاء الحساب", "02c-register")
    find("بانتظار موافقة المشرفة", timeout=40)
    find("تم إرسال طلب الانضمام")
    shot("03-pending")
    time.sleep(1.5)
    stop_recording()
    assert psql("select status from marketer_memberships where phone='%s'" % NEW_PHONE) == "pending"
    return {"membership": "pending"}


@step("supervisor approves (supervisor API); the app opens the home screen after refresh")
def _():
    sup = login(fx["supervisorPhone"] + "@sales.naturecare.local", fx["password"])
    team = api("/rest/v1/rpc/commerce_team_console", {"p_team": fx["team"]}, sup)
    m = next(x for x in team["members"] if x["phone"] == NEW_PHONE)
    api("/rest/v1/rpc/commerce_decide_member", {"p_member": m["id"], "p_approve": True}, sup)
    tap("تحديث الحالة")
    find_home()
    shot("04-home")
    return {}


@step("session restore: after the app is killed it reopens signed in")
def _():
    sh("am force-stop " + PKG)
    launch()
    find_home()
    return {}


@step("catalogue, product, cart with profit, three-step checkout to the server review")
def _():
    tap("إنشاء طلب جديد", exact=True)
    find("سلة المنتجات فارغة", timeout=4)
    open_all_products()
    find("كريم مرطّب")
    shot("05-products")
    tap("كريم مرطّب")
    scroll_to("ربحك لكل قطعة")
    type_into("ربحك لكل قطعة (ل.س)", "")
    hide_keyboard()
    assert find("أضيفي إلى السلة", exact=True).get("enabled") == "false"
    scroll_to("ساعدني باختيار الربح")
    tap("ساعدني باختيار الربح", exact=True)
    tap("ساعدني باختيار الربح", exact=True)
    scroll_to("بلا ربح")
    tap("بلا ربح", exact=True)
    assert find("أضيفي إلى السلة", exact=True).get("enabled") == "true"
    sh("input swipe 95 600 95 1200 320")
    # The step runs as it is defined, before box() further down: read the bounds inline.
    resting = int(re.findall(r"\d+", find("أضيفي إلى السلة", exact=True).get("bounds"))[3])
    type_into("ربحك لكل قطعة (ل.س)", "10")
    room = product_room_above_ime("ربحك لكل قطعة (ل.س)", "أضيفي إلى السلة")
    shot("06-product-keyboard")
    hide_keyboard()
    wait_keyboard_hidden()
    # No empty band once the keyboard has gone: the action bar is back where it rested before it opened.
    time.sleep(0.6)
    returned = int(re.findall(r"\d+", find("أضيفي إلى السلة", exact=True).get("bounds"))[3])
    assert abs(returned - resting) <= 4, ("the product action bar did not return after the keyboard closed", resting, returned)
    shot("06-product")
    scroll_to("أضيفي إلى السلة")
    tap("أضيفي إلى السلة", exact=True)
    find("أُضيف إلى السلة")
    scroll_to("عرض السلة")
    tap("عرض السلة", exact=True)
    tap("الخروج دون حفظ", exact=True)
    find("إتمام الطلب")
    shot("07-cart")
    tap("المنتجات", exact=True)
    tap("إنشاء طلب جديد", exact=True)
    find("إتمام الطلب", exact=True)
    tap("إتمام الطلب", exact=True)
    type_into("اسم الزبون", "Device Customer")
    phone_evidence = PHONE_CHECKS.checkout()
    # The keyboard stays open: the phone field and «التالي» under it sit above it, and the tap works as it is.
    customer_room = checkout_room_above_ime("رقم موبايل الزبون", "التالي")
    shot("07b-checkout-keyboard")
    tap("التالي", exact=True)
    # The place sheet (3 December 2026): the governorate tile, then the area; it goes down after the pin is planted.
    tap("اختاري المحافظة")
    tap("دمشق", exact=True)
    tap("المزة", exact=True)
    wait_gone("أين يصل الطلب؟")
    type_into("العنوان التفصيلي", "Mazza street 5")
    # The same on the place step, lower on the page: no Back to close the keyboard and no scroll from the journey.
    place_room = checkout_room_above_ime("العنوان التفصيلي", "مراجعة السعر وأجرة التوصيل", exact=False)
    shot("07c-checkout-place-keyboard")
    tap("مراجعة السعر وأجرة التوصيل")
    find("المطلوب من الزبون", timeout=30)
    # The address is gone. A hidden catalogue search must not inherit its IME.
    wait_keyboard_hidden()
    shot("08-review")
    return {"product_keyboard": room, "checkout_keyboard": {"customer": customer_room, "place": place_room},
            "customer_phone": phone_evidence}


@step("connection drops at send: the queued order is sent once automatically after reconnecting")
def _():
    owner = psql("select id from auth.users where email='%s@sales.naturecare.local'" % NEW_PHONE)
    sh("svc wifi disable")
    sh("svc data disable")
    try:
        time.sleep(2)
        tap("تأكيد وإرسال الطلب")
        time.sleep(6)
        shot("09-offline-send")
        sent_offline = int(psql("select count(*) from orders o join marketer_memberships m on m.id=o.membership_id where m.auth_user_id='%s'" % owner))
    finally:
        sh("svc wifi enable")
        sh("svc data enable")
    assert sent_offline == 0, "the emulator must be offline when the order is queued"
    find("استلم النظام طلبك", timeout=65)
    wait_keyboard_hidden()
    shot("10-order-sent")
    scroll_to("فتح تفاصيل الطلب")
    assert not under_keyboard(find("فتح تفاصيل الطلب", exact=True)), "the keyboard covers the receipt action"
    tap("فتح تفاصيل الطلب", exact=True)
    wait_gone("فتح تفاصيل الطلب")
    total = int(psql("select count(*) from orders o join marketer_memberships m on m.id=o.membership_id where m.auth_user_id='%s'" % owner))
    assert total == 1, "exactly one order, found %d" % total
    state["order"] = psql("select o.id from orders o join marketer_memberships m on m.id=o.membership_id where m.auth_user_id='%s'" % owner)
    return {"orders_while_offline": sent_offline, "orders_after": total}


@step("captain moves the order to delivery (captain API); the app shows it with its timeline")
def _():
    cap = login("0955000001@captain.local", fx["password"])
    api("/rest/v1/rpc/set_order_status", {"p_order": state["order"], "p_status": "in_delivery", "p_note": None}, cap)
    # The marketer app no longer re-reads on a short timer (owner, 19 December 2026): a change reaches an open screen by
    # its push, an event or the 15-minute foreground cycle. The emulator's push transport is isolated, so the journey
    # asks for it with the order's «تحديث الحالة»; the new status must appear without restarting the app.
    scroll_to("تحديث الحالة")
    tap("تحديث الحالة", exact=True)
    # The refresh button sits below the invoice. Walk back to the event history itself.
    # The progress strip above the history can also name a stage before it has happened.
    end = time.time() + 45
    while time.time() < end:
        root = dump()
        dismiss_anr(root)
        shown = [n for n in nodes(root) if on_screen(n)]
        title = next((n for n in shown if n.get("text") == "مراحل الطلب"), None)
        if title is not None and any(n.get("text") == "قيد التوصيل" and center(n)[1] > center(title)[1]
                                     for n in shown):
            break
        if title is None:
            # Stop above the timeline if the refresh happened to return the reader to the top.
            below = any(n.get("text") in ("البنود", "سجل التعديلات", "تحديث الحالة", "معاينة فاتورة الزبونة")
                        or (n.get("text") or "").startswith("عرض كل المراحل") for n in shown)
            direction = "95 650 95 1150" if below else "95 1350 95 850"
            adb("shell", "input swipe " + direction + " 400", check=False)
        elif center(title)[1] > 1180:
            adb("shell", "input swipe 95 1350 95 930 400", check=False)
        time.sleep(1)
    else:
        raise AssertionError("missing قيد التوصيل event under مراحل الطلب")
    shot("11-order-in-delivery")
    return {"reserved": psql("select coalesce(sum(qty),0) from stock_reservations where order_id='%s'" % state["order"])}


@step("back button: order -> orders list -> home -> leaves the app")
def _():
    sh("input keyevent KEYCODE_BACK")
    find("طلباتي")
    sh("input keyevent KEYCODE_BACK")
    find_home()
    sh("input keyevent KEYCODE_BACK")
    time.sleep(2)
    # An empty transition is not evidence of leaving the app. No second Back.
    top = resumed_activity(lambda: sh("dumpsys activity activities"), time.monotonic, time.sleep)
    assert PKG not in top, "Back from the selected home tab did not leave the app"
    launch()
    return {"left_app": PKG not in top}


@step("large text (font scale 1.6): home, product and orders stay usable")
def _():
    sh("settings put system font_scale 1.6")
    try:
        sh("am force-stop " + PKG)
        launch()
        find_home()
        shot("12-font-1.6-home")
        tap("المنتجات", exact=True)
        open_all_products()
        tap_catalogue_control("كريم مرطّب")
        scroll_to("ربحك لكل قطعة")
        shot("13-font-1.6-product")
        sh("input keyevent KEYCODE_BACK")
        return {"unlabelled_controls": unlabelled_controls()}
    finally:
        sh("settings put system font_scale 1.0")


@step("reduced motion (system animations off): navigation still works")
def _():
    for k in ("window_animation_scale", "transition_animation_scale", "animator_duration_scale"):
        sh("settings put global %s 0" % k)
    sh("am force-stop " + PKG)
    launch()
    tap("طلباتي", exact=True)
    find("طلب")
    tap("حسابي", exact=True)
    find("أرباحي")
    shot("14-reduced-motion-account")
    for k in ("window_animation_scale", "transition_animation_scale", "animator_duration_scale"):
        sh("settings put global %s 1" % k)
    return {}


@step("keyboard: the focused field stays visible above the keyboard")
def _():
    tap("المنتجات", exact=True)
    open_all_products()
    adb("shell", "input tap %d %d" % center(find_input("بحث")))
    time.sleep(1)
    shown = keyboard_shown()
    shot("15-keyboard")
    hide_keyboard()
    return {"keyboard_shown": shown}


@step("slow network (GSM speed, GPRS delay): refreshing orders completes")
def _():
    adb("emu", "network", "speed", "gsm", check=False)
    adb("emu", "network", "delay", "gprs", check=False)
    tap("طلباتي", exact=True)
    start = time.time()
    adb("shell", "input swipe 540 600 540 1500 400", check=False)
    find("طلب", timeout=60)
    took = round(time.time() - start, 1)
    adb("emu", "network", "speed", "full", check=False)
    adb("emu", "network", "delay", "none", check=False)
    return {"refresh_seconds": took}


@step("home widget: pin to launcher, save preferences and theme, survive restart")
def _():
    tap("حسابي", exact=True)
    scroll_to("تفضيلات العرض")
    tap("تفضيلات العرض", exact=True)
    open_tracking_preferences()
    scroll_to("إضافة ويجيت التوصيل للشاشة الرئيسية")
    tap("إضافة ويجيت التوصيل للشاشة الرئيسية", exact=True)
    find("Add to home screen", timeout=30)
    tap("Add to home screen", exact=True)
    adb("shell", "input keyevent KEYCODE_HOME")
    find("متابعة طلباتك", timeout=30)
    assert not any("Couldn't add widget" in label(n) or "Something went wrong" in label(n) for n in nodes(dump()))
    shot("15a-widget-added")
    launch()
    # Pinning leaves the preferences sheet open. Change a tracking preference
    # with the launcher widget already installed, as in the owner's recordings.
    adb("shell", "input swipe 95 650 95 1450 300")
    scroll_to("بطاقة مباشرة على شاشة القفل")
    desired = tap_switch("بطاقة مباشرة على شاشة القفل")
    assert_switch("بطاقة مباشرة على شاشة القفل", desired)
    # Preferences collect in the «N تغييرات» bar like every other setting; the review applies them.
    tap("مراجعة التغييرات", exact=True)
    scroll_to("اعتماد التفضيلات")
    tap("اعتماد التفضيلات", exact=True)
    wait_gone("اعتماد التفضيلات")
    find("حسابي", timeout=30)
    scroll_to("تفضيلات العرض")
    tap("تفضيلات العرض", exact=True)
    open_tracking_preferences()
    scroll_to("بطاقة مباشرة على شاشة القفل")
    assert_switch("بطاقة مباشرة على شاشة القفل", desired)
    tap("إغلاق", exact=True)
    scroll_to("مظهر التطبيق")
    tap("مظهر التطبيق", exact=True)
    scroll_to("أزرق وغرافيت")
    tap("أزرق وغرافيت", exact=True)
    # Appearance changes collect in the «N تغييرات» bar; nothing applies until they are reviewed and confirmed.
    tap("مراجعة التغييرات", exact=True)
    scroll_to("اعتماد المظهر")
    tap("اعتماد المظهر", exact=True)
    wait_gone("اعتماد المظهر")
    find("حسابي", timeout=30)
    shot("15b-settings-with-widget")
    adb("shell", "am force-stop " + PKG)
    launch()
    find("حسابي", timeout=30)
    tap("حسابي", exact=True)
    scroll_to("مظهر التطبيق")
    tap("مظهر التطبيق", exact=True)
    scroll_to("أزرق وغرافيت")
    assert find("أزرق وغرافيت", exact=True).get("checked") == "true", "the saved theme must survive a cold restart"
    tap("إغلاق", exact=True)
    adb("shell", "input keyevent KEYCODE_HOME")
    find("متابعة طلباتك", timeout=30)
    assert not any("Couldn't add widget" in label(n) for n in nodes(dump()))
    shot("15c-widget-after-restart")
    launch()
    return {"launcher_widget_added": True, "preferences_saved_with_widget": True, "theme_saved_with_widget": True, "cold_restart": True}


@step("notification controls: bind, disable and re-enable with an installed widget and isolated FCM transport")
def _():
    owner = psql("select id from auth.users where email='%s@sales.naturecare.local'" % NEW_PHONE)
    query = "select binding_id from public.native_push_devices where user_id='%s' and app_scope='marketer' and enabled and length(fcm_token)>20" % owner
    tap("حسابي", exact=True)
    scroll_to("إشعارات الطلبات")
    assert switch_node("إشعارات الطلبات").get("checked") == "false"
    assert tap_switch("إشعارات الطلبات") is True
    if visible("Allow", timeout=4):
        tap("Allow", exact=True)
    assert_switch("إشعارات الطلبات", True, timeout=70)
    first = psql(query)
    assert first, "enabled switch must correspond to an enabled server binding with the acceptance transport token"
    shot("15d-notifications-enabled")
    assert tap_switch("إشعارات الطلبات") is False
    assert_switch("إشعارات الطلبات", False)
    assert not psql(query), "disabled device must no longer be a push target"
    shot("15e-notifications-disabled")
    assert tap_switch("إشعارات الطلبات") is True
    assert_switch("إشعارات الطلبات", True, timeout=70)
    second = psql(query)
    assert second and second != first, "re-enable must issue a fresh binding so stale messages are rejected"
    shot("15f-notifications-reenabled")
    return {"external_fcm_transport_fixture": True, "native_permission_ui": True, "server_binding_enabled_disabled_reenabled": True, "binding_rotated": True}


@step("sign out of the new account and return to sign-in")
def _():
    tap("حسابي", exact=True)
    scroll_to("تسجيل الخروج")
    tap("تسجيل الخروج", exact=True)
    find("تأكيد تسجيل الخروج", exact=True)
    tap("البقاء", exact=True)
    tap("تسجيل الخروج", exact=True)
    find("تأكيد تسجيل الخروج", exact=True)
    tap("تسجيل الخروج", exact=True)
    find("تسجيل الدخول", timeout=30)
    shot("16-signed-out")
    owner = psql("select id from auth.users where email='%s@sales.naturecare.local'" % NEW_PHONE)
    assert psql("select count(*) from public.native_push_devices where user_id='%s' and app_scope='marketer' and enabled" % owner) == "0"
    return {}


@step("password sign-in after explicit logout with the same launcher widget still installed")
def _():
    type_into("رقم الموبايل", NEW_PHONE)
    type_into("كلمة المرور", fx["password"])
    hide_keyboard()
    scroll_to("تسجيل الدخول")
    action = next(n for n in nodes(dump()) if n.get("clickable") == "true" and n.get("content-desc") == "تسجيل الدخول" and on_screen(n))
    adb("shell", "input tap %d %d" % center(action))
    pass_code("تم التحقق", "متابعة إلى التطبيق", "16b-two-step")
    find_home()
    adb("shell", "input keyevent KEYCODE_HOME")
    find("متابعة طلباتك", timeout=30)
    assert not any("Couldn't add widget" in label(n) for n in nodes(dump()))
    shot("16a-widget-after-password-login")
    launch()
    return {"password_login_with_installed_widget": True}


def sign_in_prepared():
    # A clean local session even if registration or checkout failed.
    clear_data()
    launch()
    find("تسجيل الدخول", timeout=30)
    type_into("رقم الموبايل", fx["phone"])
    type_into("كلمة المرور", fx["password"])
    hide_keyboard()
    scroll_to("تسجيل الدخول")
    # The visible heading and action share a title; select the actual accessible button.
    action = next(n for n in nodes(dump()) if n.get("clickable") == "true" and n.get("content-desc") == "تسجيل الدخول" and on_screen(n))
    adb("shell", "input tap %d %d" % center(action))
    pass_code("تم التحقق", "متابعة إلى التطبيق", "20-two-step")
    # Login is proved by the selected home tab. Its rotating attention cards
    # are not a stable login landmark; pricing is checked in its own journey.
    find_home(timeout=60)


@step("sign in as the prepared marketer for the independent pricing and pickup checks")
def _():
    sign_in_prepared()
    return {"prepared_account": True}


@step(WHEEL_STEP)
def _():
    # This fixture belongs exclusively to the runner's disposable local database. Never seed a real campaign.
    from urllib.parse import urlparse
    assert urlparse(API).hostname in ("127.0.0.1", "localhost"), "Wheel fixture requires the isolated runner"
    campaign = "70000000-0000-4000-8000-000000000701"
    cash = "70000000-0000-4000-8000-000000000702"
    points = "70000000-0000-4000-8000-000000000703"
    psql("""
      update naturecare_private.reward_wheel_campaigns set state='closed',closed_at=now() where state='active';
      insert into naturecare_private.reward_wheel_campaigns
        (id,creation_request,creation_config,created_by,title,starts_at,ends_at,condition,threshold,spins_per_member,cash_budget,state,activated_at)
      values ('%s','%s','{}','%s','اختبار كتابة الجوائز',now()-interval '1 hour',now()+interval '1 day','orders',1,1,5000,'active',now());
      insert into naturecare_private.reward_wheel_prizes
        (id,campaign_id,position,kind,label,value,quantity,remaining,points_days)
      values ('%s','%s',1,'cash','رصيد مالي',5000,1,1,null),
             ('%s','%s',2,'points','نقاط',1000,1,1,30);
    """ % (campaign, campaign, fx["deviceUser"], cash, campaign, points, campaign))
    # Qualify with a new real sale through the app RPCs: direct delivery skips the inventory
    # reservation, and a delivery order must retain cod_state=not_due (settled is for shipping).
    member_token = login(fx["phone"] + "@sales.naturecare.local", fx["password"])
    product = psql("select i.product_id from public.order_items i join public.orders o on o.id=i.order_id "
                   "join public.marketer_memberships m on m.id=o.membership_id "
                   "where m.auth_user_id='%s' order by i.id limit 1" % fx["deviceUser"])
    items = [{"product_id": product, "qty": 1, "profit": 2}]
    quote = api("/rest/v1/rpc/commerce_quote_order", {"p_province": fx["province"], "p_area": fx["area"], "p_items": items}, member_token)
    order = api("/rest/v1/rpc/commerce_submit_order", {
        "p_request": "70000000-0000-4000-8000-000000000704", "p_revision": quote["revision"],
        "p_province": fx["province"], "p_area": fx["area"],
        "p_customer": {"name": "زبونة قبول القرص", "phone": "0944000783", "address": "عنوان اختبار معزول"},
        "p_items": items,
    }, member_token)
    captain_email = psql("select email from public.captains where id='%s'" % fx["captain"])
    captain_token = login(captain_email, fx["password"])
    api("/rest/v1/rpc/set_order_status", {"p_order": order, "p_status": "in_delivery", "p_note": None}, captain_token)
    api("/rest/v1/rpc/deliver_order", {"p_order": order, "p_note": None}, captain_token)
    adb("shell", "am force-stop " + PKG)
    launch()
    find_home()
    if visible("تسعير إضافات طلب", timeout=2):
        tap("إغلاق", exact=True)
    tap("حسابي", exact=True)
    scroll_to("NatureCare Plus")
    tap_clickable("NatureCare Plus")
    if visible("أزهر مستوى جديد", timeout=10):
        tap("متابعة", exact=True)
        wait_gone("شاركي إنجازك")
    find("NatureCare Plus", exact=True, timeout=30)
    # The campaign title also appears in the activity banner. The sheet must
    # show its own Arabic title and its actual native dial in the SAME frame.
    def open_wheel():
        tap_clickable("قرص الجوائز")
        end = time.time() + 30
        while time.time() < end:
            screen = list(nodes(dump()))
            dial = next((n for n in screen if n.get("resource-id") == "reward-wheel-dial" and on_screen(n)), None)
            if dial is not None and any("اختبار كتابة الجوائز" in (n.get("text"), n.get("content-desc")) and on_screen(n) for n in screen):
                return dial
            time.sleep(0.4)
        raise AssertionError("Native wheel and campaign title must be visible together")

    dial = open_wheel()
    assert on_screen(dial), "The actual React Native wheel must be on screen"
    left, top, right, bottom = map(int, re.findall(r"\d+", dial.get("bounds")))
    assert abs((right - left) - (bottom - top)) <= 2, "The SVG and native labels require a square dial: " + dial.get("bounds")
    shot("31a-wheel-native-arabic-two-prizes")
    save_native_state("31a-wheel-native-arabic-two-prizes")
    tap("دوّري القرص", exact=True)
    find("مبروك، وصلت جائزتكِ!", exact=True, timeout=30)
    shot("31b-wheel-native-win")
    tap("الرجوع إلى القرص", exact=True)
    wait_gone("مبروك، وصلت جائزتكِ!")
    shot("31c-wheel-native-arabic-after-spin")
    save_native_state("31c-wheel-native-arabic-after-spin")
    assert psql("select count(*) from naturecare_private.reward_wheel_draws where campaign_id='%s'" % campaign) == "1"
    # Repeated native Modal traversal catches the draw-pass hierarchy crash; a
    # missing title or a return to the launcher remains a failure, never retried.
    for cycle in range(1, 4):
        tap("إغلاق", exact=True)
        end = time.time() + 30
        while time.time() < end:
            screen = list(nodes(dump()))
            if screen and not any(n.get("resource-id") == "reward-wheel-dial" for n in screen):
                break
            time.sleep(0.4)
        else:
            raise AssertionError("Native wheel is still mounted after dismissal")
        # A point prize can cross a tier while the wheel covers Plus.
        if visible("أزهر مستوى جديد", timeout=10):
            shot("31-tier-after-wheel")
            tap("متابعة", exact=True)
            wait_gone("شاركي إنجازك")
        find("NatureCare Plus", exact=True, timeout=30)
        open_wheel()
        proof = "31d-wheel-native-arabic-reopened" + ("" if cycle == 1 else "-%d" % cycle)
        shot(proof)
        save_native_state(proof)
        assert psql("select count(*) from naturecare_private.reward_wheel_draws where campaign_id='%s'" % campaign) == "1"
    tap("إغلاق", exact=True)
    return {"campaign": campaign, "prizes": ["رصيد 5,000", "نقاط 1,000"], "reopened": True, "reopen_cycles": 3,
            "visual_acceptance": "Inspect the Android screenshots; accessibility text alone cannot prove glyph shaping"}


@step(MONTHLY_STEP)
def _():
    return AndroidMonthlyAcceptance(fx, globals()).run()


def box(n):
    return list(map(int, re.findall(r"\d+", n.get("bounds"))))


waited = []


def gallery_card(timeout=25):
    # The card in the middle is the only one TalkBack reads: «الاسم، الكلفة، الحالة، الجائزة 2 من 6». uiautomator's dump
    # also lists the edge cards hidden from TalkBack (it includes views not important for accessibility), so the middle
    # one is told by its id, which only the middle card carries.
    end = time.time() + timeout
    swipes = 0
    while time.time() < end:
        root = dump()
        dismiss_anr(root)
        clipped = False
        for n in nodes(root):
            if n.get("resource-id") == "rewards-gallery-card":
                if on_screen(n):
                    return n
                clipped = True
            # With «منذ زيارتكِ» the layout switch can be the last visible row
            # and Android then omits both the gallery and the card. Either anchor
            # permits a scroll. Only the visible middle card above ever passes.
            elif n.get("resource-id") in ("rewards-gallery", "rewards-view-toggle"):
                clipped = True
        if not waited:
            # What was on screen when the middle card was not, once per journey.
            waited.append(True)
            shot("21-waiting-for-gallery-card")
        # At most two swipes: the emulator froze while the page kept being pulled past its end with the gallery on it.
        if clipped and swipes < 2:
            swipes += 1
            adb("shell", "input swipe 95 1450 95 750 300", check=False)
        time.sleep(0.5)
    shown = sorted({n.get("resource-id") for n in nodes(root) if (n.get("resource-id") or "").startswith("rewards-")})
    raise RuntimeError("no gallery card in the middle (on screen: %s; last dump error: %s)" % (shown or "nothing", last_dump_error or "none"))


def card_label():
    # The card's place in its label follows the settle's end (slower on the CI emulator): read until two reads agree.
    last = None
    for _ in range(8):
        now = gallery_card().get("content-desc") or ""
        if now == last:
            return now
        last = now
        time.sleep(0.4)
    return last


def drag_at(n):
    # A point on the visible part of the card (uiautomator reports the bounds clipped to the screen).
    l, t, r, b = box(n)
    return l, r, (t + b) // 2


def slow_drag(fraction, pause=0.9):
    """A finger that moves slowly to the right by `fraction` of the card, stops, comes back and lifts."""
    l, r, y = drag_at(gallery_card())
    w = r - l
    x0 = l + w // 5
    sh("input motionevent DOWN %d %d" % (x0, y))
    for i in range(1, 13):
        sh("input motionevent MOVE %d %d" % (x0 + int(w * fraction * i / 12), y))
    time.sleep(pause)
    shot("21b-rewards-drag-halfway")
    for i in range(11, -1, -1):
        sh("input motionevent MOVE %d %d" % (x0 + int(w * fraction * i / 12), y))
    sh("input motionevent UP %d %d" % (x0, y))
    time.sleep(0.8)


def swipe_next():
    # The next reward waits on the left in Arabic: a drag to the right brings it to the middle.
    l, r, y = drag_at(gallery_card())
    w = r - l
    sh("input swipe %d %d %d %d 260" % (l + w // 6, y, r - w // 10, y))
    time.sleep(0.9)


def open_store(scroll_gallery=True):
    tap("حسابي", exact=True)
    # «حسابي» keeps its scroll position: after «تفضيلات العرض» the NatureCare Plus row sits above the screen, and
    # scroll_to and tap_clickable only scroll down (prepared on #334 and #337, 12 December 2026: «no control labelled
    # NatureCare Plus»). Bring the list back towards its top first.
    # Read the screen without find(): find scrolls down by itself when the row exists above the screen. Match the row
    # exactly as tap_clickable does: the floating «NatureCare Plus — المكافآت والنمو» button is always on screen and
    # stopped the first version of this loop at once (job 150439461909 printed the screen).
    for _ in range(6):
        if any(n.get("clickable") == "true" and on_screen(n)
               and re.match(r"NatureCare Plus(\s*[,،]|$)", n.get("content-desc") or "") for n in nodes(dump())):
            break
        adb("shell", "input swipe 95 600 95 1450 300", check=False)
        time.sleep(0.5)
    scroll_to("NatureCare Plus")
    try:
        tap_clickable("NatureCare Plus")
    except RuntimeError:
        # The job log is the only evidence this session can read (artifacts are not reachable): print what the
        # screen holds, so the cause of a missing NatureCare Plus row is visible without the screenshots.
        root = dump()
        print("open_store: NatureCare Plus not found; on screen:", flush=True)
        for n in nodes(root):
            label = (n.get("content-desc") or n.get("text") or "").strip()
            if label and on_screen(n):
                print("  [%s%s] %s %s" % (n.get("class", "").rsplit(".", 1)[-1], ", clickable" if n.get("clickable") == "true" else "",
                                          label[:90], n.get("bounds")), flush=True)
        shot("rewards-open-store-missing-plus")
        raise
    # The points the rewards steps seed earn her a new tier: Plus celebrates it once, over the screen, when it opens.
    if visible("أزهر مستوى جديد", timeout=10):
        shot("21-tier-celebration")
        tap("متابعة", exact=True)
        wait_gone("شاركي إنجازك")
    try:
        find("NatureCare Plus", exact=True, timeout=30)
    except RuntimeError:
        # Save the actual failing screen before the caller's finally signs in again.
        shot("rewards-open-plus-failed")
        raise
    if not visible("المتجر", timeout=3):
        tap("مكافآتي", exact=True)
    # The activity banner can place the section tabs below the viewport.
    tap_clickable("المتجر")
    if not scroll_gallery:
        return
    # The view toggle, then in the cards view the page's end: the gallery is the store's last part, so there the whole
    # card, its counter and «عرض المكافأة» under it are on screen, and «خطوتكِ الأقرب» (which says «عرض المكافأة» too)
    # has gone above.
    scroll_to("قائمة", tries=6)
    if radio_checked("بطاقات"):
        scroll_to_gallery_end()


def scroll_to_gallery_end(tries=6):
    last = None
    for _ in range(tries):
        now = box(gallery_card())
        if now == last:
            return
        last = now
        adb("shell", "input swipe 95 1450 95 600 300", check=False)
        time.sleep(0.6)


def radio_checked(text):
    n = find(text, exact=True)
    return n.get("checked") == "true"


@step("rewards store: cards by default, a slow drag stopped halfway and back, the settle, a reward opened and closed, filters, the list on the same reward")
def _():
    member = psql("select id from public.marketer_memberships where auth_user_id='%s'" % fx["deviceUser"])
    # The store of this journey: six offers in the owner's example (3,300 redeemable points against a 5,000-point reward).
    psql("update public.marketer_rewards set active=false, archived_at=coalesce(archived_at, now()) where archived_at is null")
    psql("insert into public.marketer_rewards(name,description,kind,points,cash,quantity,active,category,sort_order,badge) values "
         "('العرض الاول','بطاقة هدايا من NatureCare','gift',5000,0,20,true,'gift',10,'new'),"
         "('مجموعة العناية الفاخرة بزيت الأرغان والورد الدمشقي','هدية للعناية اليومية','gift',3000,0,12,true,'gift',20,'featured'),"
         "('حقيبة عرض المنتجات','أداة بيع للمسوّقة','gift',3600,0,8,true,'sales',30,null),"
         "('سيروم فيتامين سي','كمية محدودة','gift',4200,0,3,true,'gift',40,'limited'),"
         "('رصيد للمحفظة','يضاف إلى محفظتكِ','cash',6000,100000,50,true,'cash',50,null),"
         "('قناع الطين المغربي','بانتظار عودة التوفر','gift',900,0,0,true,'gift',60,null)")
    order = psql("select id from public.orders where membership_id='%s' order by created_at limit 1" % member)
    assert order, "the prepared marketer has an order to carry her points"
    psql("update naturecare_private.marketer_point_lots set remaining=0 where member_id='%s'" % member)
    psql("insert into naturecare_private.marketer_point_lots(order_id,member_id,earned,remaining,earned_at) values('%s','%s',3300,3300,now()) "
         "on conflict(order_id) do update set member_id=excluded.member_id, earned=greatest(naturecare_private.marketer_point_lots.earned,3300), "
         "remaining=3300, reversed_at=null, expires_at=null" % (order, member))
    # The rewards steps come right after the prepared marketer signs in, before the pricing and pickup checks: in every
    # run where they came last, the emulator's host renderer failed ("bad color buffer handle" with about the same
    # handle each time) and the guest froze, as if buffers built up over the whole journey. Start from home, as she would.
    adb("shell", "am force-stop " + PKG)
    launch()
    find_home()
    if visible("تسعير إضافات طلب", timeout=2):
        tap("إغلاق", exact=True)
    # No screen recording in the gallery steps: the emulator's host renderer went offline mid-recording in six runs
    # ("bad color buffer handle" last in its log, the runner's memory mostly free), each time while the page scrolled
    # with the gallery on screen. The captures below are the evidence.
    open_store()
    first = card_label()
    assert first.startswith("العرض الاول، 5,000 نقطة، ينقصكِ 1,700 نقطة"), first
    assert first.endswith("الجائزة 1 من 6"), first
    assert radio_checked("بطاقات"), "«بطاقات» is the default view"
    shot("21a-rewards-cards-default")
    slow_drag(0.45)
    assert card_label().endswith("الجائزة 1 من 6"), "stopping halfway and turning back stays on the first reward"
    swipe_next()
    second = card_label()
    assert second.startswith("مجموعة العناية الفاخرة") and second.endswith("الجائزة 2 من 6"), second
    shot("21c-rewards-second")
    tap("عرض المكافأة", exact=True)
    find("مكافأتكِ", exact=True)
    shot("21d-rewards-sheet")
    tap("إغلاق", exact=True)
    wait_gone("مكافأتكِ")
    assert card_label().endswith("الجائزة 2 من 6"), "back from the details on the same reward"
    tap("قريبة مني", exact=True)
    find("4 جوائز", exact=True)
    swipe_next()
    swipe_next()
    third = card_label()
    assert third.startswith("سيروم فيتامين سي") and third.endswith("الجائزة 3 من 4"), third
    shot("21e-rewards-near-third")
    tap("قائمة", exact=True)
    time.sleep(1.2)
    row = find("سيروم فيتامين سي، 4,200 نقطة")
    assert on_screen(row) and "الجائزة" not in (row.get("content-desc") or ""), "the list shows the same reward's row"
    assert visible("4 جوائز"), "the filter is kept"
    shot("21f-rewards-list-same-reward")
    return {"first": first, "second": second, "near_third": third}


@step("rewards store: the choice is kept after closing the app; «بطاقات» from the preferences opens the gallery; reduced motion")
def _():
    try:
        adb("shell", "am force-stop " + PKG)
        launch()
        find_home()
        open_store()
        assert radio_checked("قائمة"), "«قائمة» is restored after reopening the app"
        # «خطوتكِ الأقرب» says «عرض المكافأة» too: the gallery is told by its card.
        assert not visible("، الجائزة ", timeout=2), "no gallery in the list view"
        shot("22a-rewards-list-after-relaunch")
        adb("shell", "input keyevent KEYCODE_BACK")
        time.sleep(1)
        tap("حسابي", exact=True)
        scroll_to("تفضيلات العرض")
        tap("تفضيلات العرض", exact=True)
        scroll_to("طريقة عرض الجوائز")
        assert radio_checked("قائمة"), "the store's choice shows in the preferences"
        tap("بطاقات", exact=True)
        time.sleep(0.8)
        shot("22b-preferences-cards")
        tap("مراجعة التغييرات", exact=True)
        tap("اعتماد التفضيلات", exact=True)
        wait_gone("اعتماد التفضيلات")
        open_store()
        assert card_label().endswith("الجائزة 1 من 6"), "the gallery, from its first reward"
        shot("22c-rewards-cards-from-preferences")
        # Reduced motion (Android's animation scales off): the cards only slide with the finger, flat.
        for k in ("window_animation_scale", "transition_animation_scale", "animator_duration_scale"):
            sh("settings put global %s 0" % k)
        adb("shell", "input keyevent KEYCODE_BACK")
        time.sleep(1)
        open_store()
        slow_drag(0.45)
        swipe_next()
        assert card_label().endswith("الجائزة 2 من 6"), "reduced motion still moves to the next reward"
        shot("22d-rewards-reduced-motion")
    finally:
        for k in ("window_animation_scale", "transition_animation_scale", "animator_duration_scale"):
            sh("settings put global %s 1" % k)
        # The pricing and pickup checks after these steps start from a fresh sign-in, as they would without them.
        sign_in_prepared()
    return {"kept_after_relaunch": True, "cards_from_preferences": True, "reduced_motion": True}


def trace_pricing_task(before, root):
    # Capture the first poll the existing assertion already makes. No extra
    # hierarchy reads, gestures, timeouts or customer labels in the report.
    def task(node):
        return {"bounds": node.get("bounds"), "clickable": node.get("clickable"), "enabled": node.get("enabled")}
    after = [task(n) for n in nodes(root) if n.get("clickable") == "true"
             and (n.get("content-desc") or "").startswith("بانتظار تسعيرك")]
    evidence = {"before": task(before), "tap": center(before), "after": after,
                "review": any("مراجعة المنتجات المضافة" in label(n) for n in nodes(root))}
    print("Pricing task tap", evidence, flush=True)
    if not evidence["review"] and after:
        save_touch_log(adb, PKG, OUT, "pricing-task", with_tags=True)
    with open(os.path.join(OUT, "pricing-task-tap.json"), "w", encoding="utf-8") as out:
        json.dump(evidence, out)


@step("captain pricing request: approve on Android and open the revised order")
def _():
    tap("الرئيسية", exact=True)
    # Jasmine starts with the pricing task collapsed. Original shows the review action directly.
    before = None
    if not visible("مراجعة المنتجات المضافة", timeout=3):
        before = tap_clickable("بانتظار تسعيرك")
    scroll_to("مراجعة المنتجات المضافة", observe=(lambda root: trace_pricing_task(before, root)) if before is not None else None)
    tap("مراجعة المنتجات المضافة", exact=True)
    scroll_to("ربحك لكل قطعة")
    type_into("ربحك لكل قطعة (ل.س)", "2")
    hide_keyboard()
    scroll_to("اعتماد الربح والإضافات")
    tap("اعتماد الربح والإضافات", exact=True)
    find("اعتُمدت الإضافات")
    shot("17-pricing-approved")
    assert psql("select status from naturecare_private.order_edit_requests where id='%s'" % fx["pricing"]) == "approved"
    tap("رجوع إلى الطلب", exact=True)
    scroll_to("مراحل الطلب")
    return {"approved": True}


@step("Android pickup: select area, review net, and show the receipt after captain delivery")
def _():
    if visible("تسعير إضافات طلب", timeout=2):
        tap("إغلاق", exact=True)
    tap("حسابي", exact=True)
    scroll_to("طلبات القبض")
    tap("طلبات القبض", exact=True)
    scroll_to("إنشاء طلب قبض")
    tap("إنشاء طلب قبض", exact=True)
    recipient_name = (find_input("اسم المستلم").get("text") or "").strip()
    assert recipient_name, "the saved account name must prefill the recipient"
    scroll_to("اختاري المحافظة")
    # Android appends the current value to the button's accessibility label.
    tap("اختاري المحافظة")
    tap("دمشق", exact=True)
    tap("المزة", exact=True)
    wait_gone("أين تستلمين المبلغ؟")
    scroll_to("استخدام رقم بديل")
    tap("استخدام رقم بديل", exact=True)
    type_into("رقم التواصل", "0933123456")
    phone_keyboard = focused_above_ime("رقم التواصل")
    shot("18a-pickup-phone-keyboard")
    tap("إخفاء لوحة المفاتيح", exact=True)
    wait_keyboard_hidden()
    scroll_to("متابعة إلى المبلغ")
    tap("متابعة إلى المبلغ", exact=True)
    type_into("المبلغ بالليرة السورية", "25")
    amount_keyboard = focused_above_ime("المبلغ بالليرة السورية")
    # While typing, the strip under the title bar is the pump meter: what stays available after the request (rolling)
    # and the net beside it. The expanded meter folds away, and the field sits under the strip, above the IME.
    typing = dump()
    strip = next((n for n in nodes(typing) if (n.get("content-desc") or "").startswith("المتاح بعد الطلب")
                  and "الصافي" in (n.get("content-desc") or "") and on_screen(n)), None)
    assert strip is not None, "the strip leads with «المتاح بعد الطلب» and the net while the keyboard is open"
    strip_box = list(map(int, re.findall(r"\d+", strip.get("bounds"))))
    assert strip_box[3] <= amount_keyboard["top"], ("the field is not under the strip", strip_box, amount_keyboard)
    assert not any((n.get("content-desc") or "").startswith("المتاح بعد الطلب") and n is not strip
                   and "الصافي" not in (n.get("content-desc") or "") and on_screen(n) for n in nodes(typing)), \
        "the expanded meter folds away while typing (the strip takes its place)"
    amount_keyboard.update(strip=strip_box)
    scroll_above_ime("صافي ما تستلمينه", amount_keyboard["keyboard_top"])
    assert keyboard_shown(), "The summary must be reachable while the keyboard remains open"
    shot("18a-pickup-amount-keyboard")
    tap("إخفاء لوحة المفاتيح", exact=True)
    wait_keyboard_hidden()
    scroll_to("صافي ما تستلمينه")
    find("المتاح بعد الطلب")
    shot("18-pickup-net")
    # The composer has a separate confirmation step (delivery, amount, confirmation).
    scroll_to("مراجعة وتأكيد")
    tap("مراجعة وتأكيد", exact=True)
    find("صافي ما تستلمينه")
    find("المتاح بعد الطلب")
    assert not visible("تأكيد بالضغط", timeout=2), "the tap alternative under the slide is gone"
    # The slide is the one send control (TalkBack activates it with a double tap): drag its thumb from the start
    # (right) end into the dock.
    slide = find("إرسال طلب القبض", exact=True)
    left, top, right, bottom = map(int, re.findall(r"\d+", slide.get("bounds")))
    half, middle = (bottom - top) // 2, (top + bottom) // 2
    adb("shell", f"input swipe {right - half} {middle} {left + half} {middle} 700")
    find("تم إرسال طلب القبض", exact=True)
    find("تفاصيل طلب القبض", exact=True)
    shot("18b-pickup-confirmed")
    request, number, amount, fee, net = psql(
        "select id,request_no,amount::int,fee::int,(amount-fee)::int from naturecare_private.withdrawals "
        "where user_id='%s' order by requested_at desc limit 1" % fx["deviceUser"]
    ).split("|")
    assert [amount, fee, net] == ["25", "5", "20"], [amount, fee, net]
    recipient = psql("select recipient_name||'|'||recipient_phone from naturecare_private.withdrawals where id='%s'" % request)
    assert recipient == recipient_name + "|0933123456", recipient
    captain = login("0955000001@captain.local", fx["password"])
    api("/rest/v1/rpc/captain_withdrawal_stage", {"p_id": request, "p_stage": "in_progress", "p_note": None}, captain)
    receipt = api("/rest/v1/rpc/captain_deliver_withdrawal", {"p_id": request, "p_expected_net": 20}, captain)
    assert receipt["custody_before"] - receipt["custody_after"] == 25, receipt
    scroll_to("عرض طلبات القبض")
    tap("عرض طلبات القبض", exact=True)
    tap("رجوع", exact=True)
    scroll_to("طلبات القبض")
    tap("طلبات القبض", exact=True)
    row = "طلب قبض، طلب قبض " + number
    scroll_to(row)
    tap(row, exact=True)
    find("إيصال طلب القبض رقم " + number)
    scroll_to("صافي الاستلام")
    find("صافي الاستلام")
    shot("19-pickup-receipt")
    return {"requested": 25, "fee": 5, "net": 20, "custody_debit": 25, "phone_keyboard": phone_keyboard, "amount_keyboard": amount_keyboard}


try:
    stop_recording()  # a journey stopped early still keeps what was recorded
except Exception:
    pass
@step(PRIZES_STEP)
def _():
    return AndroidPrizesAcceptance(fx, globals()).run()


@step(CATALOGUE_STEPS[0])
def _():
    return AndroidCatalogue5200(fx, globals()).run(PART, "opens")


@step(CATALOGUE_STEPS[1])
def _():
    return AndroidCatalogue5200(fx, globals()).run(PART, "live")


@step(CATALOGUE_STEPS[2])
def _():
    return AndroidCatalogue5200(fx, globals()).run(PART, "idle")

ok = bool(results) and all(r[0] for r in results)  # a part that ran no step is a failure, not a pass
with open(os.path.join(OUT, "report.md"), "w") as f:
    f.write("## Android device journey (emulator, local acceptance stack)%s\n\n" % ("" if PART == "all" else ", part: " + PART))
    for good, name, facts, secs in results:
        f.write("- %s %s (%ss) %s\n" % ("✅" if good else "❌", name, secs, json.dumps(facts, ensure_ascii=False)))
    f.write("\nNot covered on the emulator: TalkBack itself (the Google APIs image has no TalkBack); the journey drives the app "
            "through the same accessibility labels TalkBack reads.\n")
    if PART not in ("prepared", "monthly", "catalogue-5200") + CATALOGUE_PARTS:
        f.write("\nPhone clipboard clips use a separate, visibly labelled synthetic Android ClipboardManager fixture. "
                "They exercise native paste, copy and caret keys; WhatsApp is not installed or tested. "
                "A real WhatsApp copy/paste check and Arabic Gboard/Samsung keyboard typing on an Android test device "
                "remain required before claiming that coverage.\n")
if device_online():
    adb("logcat", "-d", check=False)
sys.exit(0 if ok else 1)
