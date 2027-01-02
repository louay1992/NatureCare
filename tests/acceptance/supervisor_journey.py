#!/usr/bin/env python3
"""Device journey of «مشرفة NatureCare» (the supervisor acceptance APK) on an Android emulator, against the local
acceptance stack prepared by tests/acceptance/journey.mjs (its supervisor, team ACCEPT26, its marketer and
orders). Synthetic data only. Each part records short videos with screenrecord (kept with the report as .mp4), takes
screenshots and checks the server's state after each decision.

  python3 tests/acceptance/supervisor_journey.py <apk> <fixture.json> <out-dir>     (JOURNEY_PART: team | sale | register | review | inbox | pricing | invitation)
"""
import json, os, re, subprocess, sys, time, traceback
from decimal import Decimal
import xml.etree.ElementTree as ET
from touch_evidence import save_touch_log
from ui_hierarchy import close_emulator_dialog, parse_hierarchy, type_in_focus, typed_arrives

APK, FIXTURE, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(OUT, exist_ok=True)
PKG = "net.naturecare.supervisor"
DB_URL = os.environ["DB_URL"]
PART = os.environ.get("JOURNEY_PART", "team")
fx = json.load(open(FIXTURE))
SUPERVISOR = fx["supervisorPhone"]
results = []
RECORDING = {"process": None, "name": None}


def adb(*args, check=True):
    r = subprocess.run(["adb", *args], capture_output=True, text=True, timeout=120)
    if check and r.returncode != 0:
        raise RuntimeError("adb " + " ".join(args) + ": " + (r.stderr or r.stdout))
    return r.stdout


def psql(q):
    r = subprocess.run(["psql", DB_URL, "-tAc", q], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError("Isolated SQL failed: " + r.stderr.strip())
    return r.stdout.strip()


def dump():
    for _ in range(3):
        adb("shell", "rm -f /sdcard/ui.xml", check=False)
        adb("shell", "uiautomator dump /sdcard/ui.xml", check=False)
        xml = adb("exec-out", "cat /sdcard/ui.xml", check=False)
        root = parse_hierarchy(xml)
        if root is not None and not close_emulator_dialog(root, adb):
            return root
        time.sleep(1)
    return ET.fromstring(b"<hierarchy/>")


def bounds(n):
    return list(map(int, re.findall(r"\d+", n.get("bounds"))))


def center(n):
    l, t, r, b = bounds(n)
    return (l + r) // 2, (t + b) // 2


def on_screen(n):
    l, t, r, b = bounds(n)
    return b - t >= 24 and r - l >= 24


def page_swipe(y1, y2, ms=300, *, root=None):
    """Scroll the page with a vertical swipe at x 540 that starts outside every input.

    NC355-127: on Android 11 a swipe from 1500 began on a product's quantity box, and React Native's text input kept the
    touch, so the page never moved and the profit field stayed under the action bar (run 49142217580, sale on API 30).
    The start moves up or down past any input; the swipe keeps its length and direction. Callers that just inspected
    the screen can pass that same dump to protect the inputs without another round trip to Android."""
    if root is None:
        root = dump()
    boxes = [bounds(n) for n in root.iter("node") if n.get("class") == "android.widget.EditText"]
    for shift in (0, -160, 160, -320, 320, -480):
        y = y1 + shift
        if 200 < y < 2200 and not any(l <= 540 <= r and t <= y <= b for l, t, r, b in boxes):
            adb("shell", "input swipe 540 %d 540 %d %d" % (y, y + y2 - y1, ms), check=False)
            return
    adb("shell", "input swipe 540 %d 540 %d %d" % (y1, y2, ms), check=False)


def find(text, exact=False, timeout=25, scroll=True, back=False, whole=False, forward=(1500, 900), *, frames=None):
    # back: the text sits above where the screen stands, as a success banner at the top of a record after a slide lower
    # down (run 49069571760, «حُفظت النسبة 30%»), so the screen scrolls toward earlier content. back="both": the text
    # can be on either side (NC355-47: «وصل تذكيركِ» shows after the inbox list): a few swipes toward later content, then
    # back past the top, then down again, and so on.
    plan = [False] * 4 + [True] * 10 + [False] * 10 if back == "both" else None
    # Digits match whatever their script: the supervisor labels moved from Arabic-Indic to Latin digits («٣٠ يوماً» →
    # «30 يوماً»), and a step written with either finds the screen's text (Persian digits too).
    latin = str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789")
    text = text.translate(latin)
    def box(node):  # "[l,t][r,b]" as numbers, here so the lookup stands alone
        return [int(x) for x in node.get("bounds").replace("][", ",").strip("[]").split(",")]

    moves = nudges = 0
    end = time.time() + timeout
    while time.time() < end:
        clipped = nudged = False
        root = dump()
        if frames is not None and len(root):
            # Reuse the existing poll. No additional UIAutomator round trips or waits.
            if len(frames) < 2:
                frames.append(root)
            else:
                frames[1] = root
        # The vertical scroll views only: a chip fills the height of a horizontal row of chips without being clipped.
        views = [b for b in (box(v) for v in root.iter("node") if v.get("scrollable") == "true") if b[3] - b[1] >= 600]
        for n in root.iter("node"):
            d, t = (n.get("content-desc") or "").translate(latin), (n.get("text") or "").translate(latin)
            if (exact and text in (d, t)) or (not exact and (text in d or text in t)):
                if on_screen(n):
                    # NC355-47 (run 49090591983, screenshot 08b): Android clips a node to its scroll view, so a banner
                    # under the fixed header shows as a strip on the view's edge. Bring it wholly into view, a short
                    # swipe at a time, so the message itself is read and recorded (three tries: one flush with an end
                    # of a list that cannot scroll further is taken as it is).
                    l, top, r, bottom = box(n)
                    edge = next((("top" if top <= vt + 1 else "bottom") for vl, vt, vr, vb in views
                                 if vl <= (l + r) // 2 <= vr and vt - 1 <= top and bottom <= vb + 1
                                 and (top <= vt + 1 or bottom >= vb - 1)), None)
                    if edge is not None and scroll and nudges >= 3 and whole:
                        # A message the step must read (whole=True) fails rather than pass on an unreadable strip.
                        raise RuntimeError("%s stays clipped at %s after three swipes" % (text, n.get("bounds")))
                    if edge is None or not scroll or nudges >= 3:
                        return n
                    nudges += 1
                    nudged = True
                    page_swipe(1000, 1400, root=root) if edge == "top" else page_swipe(1400, 1000, root=root)
                    break
                clipped = True
        if nudged:
            time.sleep(1)
            continue
        if clipped or scroll:
            way = plan[moves % len(plan)] if plan else back
            moves += 1
            page_swipe(900, 1500, root=root) if way else page_swipe(*forward, root=root)
        time.sleep(1)
    raise RuntimeError("not found on screen: " + text)


def visible(text, timeout=4):
    try:
        find(text, timeout=timeout, scroll=False)
        return True
    except RuntimeError:
        return False


def slide_to_send(label, timeout=20):
    """Drag a slide's thumb from its start (the right end; it travels right to left) into the dock at the other end.

    Android reports the slide as one button over the whole track, but only the thumb takes a touch: a tap on the
    track's centre lands on the label and does nothing (run 49062272348, «طلب جديد»). As in the marketer journey.
    A slide that waits for its preview is disabled and ignores the drag (run 49065829736, «تأكيد نسبة 30%»): it is
    dragged once Android reports it enabled, after its short introduction."""
    end = time.time() + timeout
    # The performance report can leave the entire confirmation below the viewport, even
    # when the preview directly above it is visible. Reveal the track before dragging.
    node = find(label, timeout=timeout, forward=(1450, 1100))
    while node.get("enabled") == "false" and time.time() < end:
        time.sleep(0.5)
        node = find(label, timeout=max(1, end - time.time()), scroll=False)
    assert node.get("enabled") != "false", "the slide «%s» stayed disabled" % label
    # NC355-47: under a preview the slide can show only its top edge above the system navigation; the screen is scrolled
    # until the whole track (thumb height, over 100 px) shows, and its bounds read again.
    for _ in range(4):
        l, t, r, b = bounds(node)
        if b - t >= 100:
            break
        page_swipe(1700, 1100, 400)
        time.sleep(0.8)
        node = find(label, timeout=max(1, end - time.time()), scroll=False)
    time.sleep(1.2)
    l, t, r, b = bounds(node)
    assert b - t >= 100, "the slide «%s» is not fully on screen: %s" % (label, (l, t, r, b))
    half, middle = (b - t) // 2, (t + b) // 2
    adb("shell", "input swipe %d %d %d %d 700" % (r - half, middle, l + half, middle))


def tap(text, exact=False, timeout=25, scroll=True, *, trace=None):
    node = find(text, exact, timeout, scroll)
    point = center(node)
    adb("shell", "input tap %d %d" % point)
    if trace is not None:
        trace.update(resource=node.get("resource-id"), bounds=bounds(node), tap=point)
        print("Plus tap", trace, flush=True)
    time.sleep(0.9)


def save_plus_miss(trace, frames):
    # Synthetic acceptance device only. Keep layout and test IDs, never field contents or account labels.
    stem = os.path.join(OUT, "plus-miss-%d" % trace["attempt"])
    with open(stem + ".json", "w", encoding="utf-8") as out:
        json.dump(trace, out, ensure_ascii=False)
    for label, root in zip(("first", "last"), frames):
        for node in root.iter():
            node.attrib = {key: value for key, value in node.attrib.items()
                           if key in ("bounds", "class", "resource-id", "clickable", "enabled", "selected", "scrollable")}
        ET.ElementTree(root).write(stem + "-" + label + ".xml", encoding="utf-8")


def open_form(label, opened, timeout=40):
    """Tap a money card's opener until its form shows: the opener waits, disabled, while her file reloads (NC355-94)."""
    end = time.time() + timeout
    while True:
        tap(label, exact=True, timeout=20)
        shown = time.time() + 8  # the form slides in; give it a moment before tapping again
        while time.time() < shown:
            if opened():
                return
            time.sleep(1)
        if time.time() > end:
            raise RuntimeError("%s never opened its form" % label)


def focused_input(field_label):
    # The keys go to the focused field only: type nothing until the labelled field holds the focus.
    for n in dump().iter("node"):
        if n.get("class") == "android.widget.EditText" and n.get("focused") == "true":
            return field_label in ((n.get("content-desc") or ""), (n.get("hint") or ""))
    return False


def type_into(field_label, value):
    # The open keyboard covers the lower fields while uiautomator still reports their bounds: a tap there lands on the
    # keyboard, the previous field keeps the focus and loses its text (run 49053934136). Close it first.
    hide_keyboard()
    end = time.time() + 25
    while time.time() < end:
        for n in dump().iter("node"):
            if n.get("class") == "android.widget.EditText" and field_label in ((n.get("content-desc") or ""), (n.get("hint") or "")) and on_screen(n):
                adb("shell", "input tap %d %d" % center(n))
                time.sleep(0.5)
                if not focused_input(field_label):
                    hide_keyboard()
                    break
                return type_in_focus(value, adb=adb, dump=dump, sleep=time.sleep, label=field_label, clear=30)
        page_swipe(1500, 1000)
        time.sleep(0.5)
    raise RuntimeError("no input labelled " + field_label)


def input_by_id(prefix, *, root=None):
    # An input found by the start of its testID (resource-id), whatever its label says (NC355-23: the profit field's
    # label carries the product's ceiling, so a label match never found it).
    if root is None:
        root = dump()
    for n in root.iter("node"):
        rid = (n.get("resource-id") or "").split(":id/")[-1]
        if n.get("class") == "android.widget.EditText" and rid.startswith(prefix) and on_screen(n):
            return n
    return None



def find_id(prefix, timeout=25, exact=False):
    # Any element by the start of its testID, scrolled into view vertically if needed. The team screen is ready when its
    # search field shows: the filter chips sit in a horizontal strip and «الأنشط» can be off screen (NC355-32).
    # Android lists only what shows: a target below the fold is absent or clipped above the navigation bar (NC355-47).
    # An absent target is read twice more in case the screen is still loading, then the screen scrolls toward later
    # content until a swipe changes nothing (its end: four new notices put «leader-entry» more than six swipes down in
    # run 49071709427), and only then back toward earlier content; a clipped one scrolls toward the side it shows on.
    # One unchanged frame is not the end (NC355-47: a swipe lost while the list settles turned the search back for good):
    # the swipe is retried from another start point, and only a second unchanged frame in a row is taken as the end.
    end = time.time() + timeout
    misses = 0
    at_end = False
    stalls = 0
    forward_from = None
    while time.time() < end:
        root = dump()
        seen = tuple((n.get("bounds"), n.get("text"), n.get("resource-id")) for n in root.iter("node"))
        if forward_from is not None:
            stalls = stalls + 1 if seen == forward_from else 0
            at_end = at_end or stalls >= 2
        forward_from = None
        back = None
        for n in root.iter("node"):
            rid = (n.get("resource-id") or "").split(":id/")[-1]
            if rid == prefix or (not exact and rid.startswith(prefix)):
                if on_screen(n):
                    # Android lists the rail link even underneath the floating Plus button.
                    # Run 49169792567 opened rewards instead of the full catalogue. The
                    # portal can move, so check the same frame and scroll the link clear.
                    if rid == "see-all":
                        x, y = center(n)
                        overlays = (bounds(v) for v in root.iter("node")
                                    if (v.get("resource-id") or "").split(":id/")[-1] in ("portal-logo", "portal-capsule", "supervisor-team-entry")
                                    or v.get("content-desc") == "NatureCare Plus — المكافآت والنمو")
                        if any(l - 32 <= x <= r + 32 and t - 60 <= y <= b + 32 for l, t, r, b in overlays):
                            back = y < 1000
                            break
                    return n
                back = bounds(n)[1] < 1000
        if back is None:
            misses += 1
            back = None if misses <= 2 else at_end
        # Reuse the frame that decided the direction. On a busy API 30
        # emulator a second UI dump per swipe used most of the timeout.
        if back is True:
            page_swipe(900, 1500, root=root)
        elif back is False:
            # Run 50546658444: on API 30 the main link sits below several full
            # rails. Cover more of the viewport while looking, then nudge normally
            # once found, so a floating Plus button can still be moved out of the way.
            if prefix == "see-all" and exact and not stalls and not any(
                    (v.get("resource-id") or "").split(":id/")[-1] == prefix and on_screen(v)
                    for v in root.iter("node")):
                page_swipe(1750, 700, 440, root=root)
            elif stalls:
                page_swipe(1700, 1100, root=root)
            else:
                page_swipe(1500, 900, root=root)
            forward_from = seen
        time.sleep(1)
    raise RuntimeError("no element with id " + prefix)


def tap_id(prefix, timeout=25, exact=False):
    # find_id returns what Android lists, and the tab bar (with «طلب جديد» in its middle) covers the bottom 400 px: a tap
    # there opened a new order instead of saving the join code (run 49075977855). Scroll the target clear first.
    n = find_id(prefix, timeout, exact)
    for _ in range(3):
        if center(n)[1] < 2000:
            break
        page_swipe(1500, 1000)
        time.sleep(0.8)
        n = find_id(prefix, timeout, exact)
    if center(n)[1] >= 2000:  # the screen ends before the bar clears: a tap would press the bar, so stop (NC355-47)
        raise RuntimeError("%s stays behind the tab bar at %s after three swipes" % (prefix, n.get("bounds")))
    adb("shell", "input tap %d %d" % center(n))


def type_into_id(prefix, value):
    # Tap the input, check it holds the focus, clear it, type, then read the text back: no step goes on with a field
    # that did not take the value.
    hide_keyboard()
    retried_code = False
    end = time.time() + 25
    while time.time() < end:
        n = input_by_id(prefix)
        # A field whose centre sits in the bottom 400 px lies under the screen's sticky action bar: Android lists it, but
        # a tap there presses the bar's button (run 49069571760 moved her sale on to the customer step). Scroll it clear.
        if n is None or center(n)[1] >= 2000:
            page_swipe(1500, 1000)
            time.sleep(0.5)
            continue
        adb("shell", "input tap %d %d" % center(n))
        time.sleep(0.5)
        n = input_by_id(prefix)
        if n is None or n.get("focused") != "true":
            hide_keyboard()
            continue
        adb("shell", "input keyevent KEYCODE_MOVE_END", check=False)
        for _ in range(30):
            adb("shell", "input keyevent KEYCODE_DEL", check=False)
        adb("shell", "input text '" + value.replace(" ", "%s") + "'")
        typed_arrives(dump, value, time.sleep)
        after = input_by_id(prefix)
        typed = after.get("text") if after is not None else None
        if typed == value:
            return
        # Run 50541613666: Android 11 dropped the final key. Refill only a truncated
        # assignment code once, then require both an exact readback and the holder banner.
        if prefix == "register-assignment-code" and not retried_code and typed and value.startswith(typed):
            retried_code = True
            end = time.time() + 25
            hide_keyboard()
            continue
        raise RuntimeError("input %s holds %r after typing %r" % (prefix, typed, value))
    raise RuntimeError("no input with id " + prefix)


def search_team(value, name, timeout=30):
    # NC355-72: «فريقي» filters only when its search is submitted or blurred, and Back hides the keyboard without the
    # blur, so the list kept the previous rows. Submit the search explicitly and wait until every row shown is hers.
    # The search now scrolls with the list. A visit after paging to the very last member must return upward first.
    until = time.time() + 120
    while True:
        root = dump()
        if input_by_id("team-search", root=root) is not None:
            break
        if time.time() >= until:
            raise RuntimeError("could not return to the team search after paging")
        page_swipe(700, 1900, 250, root=root)
        time.sleep(0.8)
    type_into_id("team-search", value)
    adb("shell", "input keyevent KEYCODE_ENTER", check=False)
    # Enter also closes the keyboard, but its window lingers in the dump for a moment; a Back sent then lands after it
    # has gone and leaves «فريقي» for the home tab (run 49075977855). Give it time to go, and press Back only if it stays.
    settle = time.time() + 3
    while time.time() < settle and keyboard_shown():
        time.sleep(0.3)
    hide_keyboard()
    end = time.time() + timeout
    rows = []
    while time.time() < end:
        rows = [n for n in dump().iter("node") if (n.get("content-desc") or "").startswith("ملف ")]
        if rows and all(n.get("content-desc") == "ملف " + name for n in rows):
            return rows[0]
        time.sleep(1)
    raise RuntimeError("the search for %s still lists %s" % (name, [n.get("content-desc") for n in rows][:5]))


def keyboard_shown():
    # input_method keeps a true flag after the keyboard closes on Android 15: read the visible IME window instead,
    # with the same geometry as the marketer journey (keyboard_geometry.py).
    from keyboard_geometry import keyboard_content_top
    try:
        keyboard_content_top(adb("shell", "dumpsys window windows", check=False))
        return True
    except ValueError:
        return False


def hide_keyboard():
    # At most two Back presses, and none once the keyboard is hidden (a Back then would leave the screen).
    for _ in range(2):
        if not keyboard_shown():
            return
        adb("shell", "input keyevent KEYCODE_BACK", check=False)
        end = time.time() + 2
        while time.time() < end and keyboard_shown():
            time.sleep(0.2)
    time.sleep(0.4)


def shot(name):
    with open(os.path.join(OUT, name + ".png"), "wb") as f:
        f.write(subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=60).stdout)


def start_recording(name):
    stop_recording()
    adb("shell", "rm -f /sdcard/%s.mp4" % name, check=False)
    RECORDING.update(name=name, process=subprocess.Popen(["adb", "shell", "screenrecord", "--bit-rate", "4000000", "--time-limit", "175",
                                                          "/sdcard/%s.mp4" % name], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
    time.sleep(1)


def stop_recording():
    process, name = RECORDING["process"], RECORDING["name"]
    if process is None:
        return
    RECORDING["process"] = None
    adb("shell", "pkill -2 screenrecord", check=False)
    try:
        process.wait(timeout=15)
    except subprocess.TimeoutExpired:
        process.terminate()
    time.sleep(1)
    subprocess.run(["adb", "pull", "/sdcard/%s.mp4" % name, os.path.join(OUT, name + ".mp4")], capture_output=True, timeout=90)


def screen_ids(root):
    return {n.get("resource-id").split(":id/")[-1]: n for n in root.iter("node") if n.get("resource-id") and on_screen(n)}


def confirm_code(done, action):
    """Types the one-time code, reads the confirmation `done`, then presses the code card's one action `action`.

    PR #517 (run 50850431855, register on API 30): the card fits on screen, so the wait never scrolls. A page swipe
    from y 1500 while the code solved started on «إنشاء الحساب» as it appeared ([108,1447][972,1599] on API 30), the
    stalled swipe was taken as a press, and the app moved on before the title was read. The action is then pressed by
    its id once it is enabled, carries `action` and stands still (its FadeInUp moves it 25 dp)."""
    field = find("رمز التحقق المكوّن من 6 أرقام", timeout=40)
    adb("shell", "input tap %d %d" % center(field))
    adb("shell", "input text 123456")
    find(done, timeout=30, scroll=False)
    hide_keyboard()
    continue_after_otp(label=action)


def continue_after_otp(timeout=25, label="متابعة إلى التطبيق"):
    # On API 31 the success card can still be moving after the IME is gone.
    # Wait for the actual enabled button to settle before the single tap.
    previous = None
    end = time.time() + timeout
    while time.time() < end:
        node = screen_ids(dump()).get("otp-continue")
        current = None
        if (node is not None and node.get("enabled") == "true" and node.get("clickable") == "true"
                and node.get("content-desc") == label):
            current = bounds(node)
            if current == previous:
                adb("shell", "input tap %d %d" % center(node))
                return
        previous = current
        time.sleep(0.3)
    raise RuntimeError("The verified login button did not settle")


def wait_storefront(timeout=40):
    """The five shared controls and the supervisor entry must coexist on the same live home screen."""
    controls = {"الرئيسية", "المنتجات", "إنشاء طلب جديد", "طلباتي", "حسابي"}
    end = time.time() + timeout
    while time.time() < end:
        root = dump()
        ids = screen_ids(root)
        labels = {n.get("content-desc") for n in root.iter("node")
                  if n.get("clickable") == "true" and n.get("enabled") != "false" and on_screen(n)}
        selected = any(n.get("content-desc") == "الرئيسية" and n.get("selected") == "true" and on_screen(n)
                       for n in root.iter("node"))
        if selected and controls <= labels and "supervisor-team-entry" in ids and "tab-team" not in ids:
            return
        time.sleep(0.5)
    raise RuntimeError("shared home did not become ready; missing controls %r, selected %s, team entry %s" %
                       (sorted(controls - labels), selected, "supervisor-team-entry" in ids))


def tap_fixed(test_id, timeout=25):
    """Tab and sheet actions can sit at the bottom. Match the exact ID without swiping the page."""
    end = time.time() + timeout
    while time.time() < end:
        node = screen_ids(dump()).get(test_id)
        if node is not None and node.get("enabled") != "false":
            adb("shell", "input tap %d %d" % center(node))
            time.sleep(0.9)
            return
        time.sleep(0.5)
    raise RuntimeError("missing fixed control " + test_id)


def open_team(entry="supervisor-team-entry"):
    tap_fixed(entry)
    requirements = {"supervisor-app", "supervisor-team-close", "tab-home", "tab-orders", "tab-team", "tab-account"}
    end = time.time() + 30
    while time.time() < end:
        ids = screen_ids(dump())
        if requirements <= ids.keys() and ids["tab-home"].get("selected") == "true":
            return
        time.sleep(0.5)
    raise RuntimeError("missing team controls %r" % sorted(requirements - ids.keys()))


def back_to_tabs(limit=5):
    """Recover the team controls after a failure without mistaking the storefront tabs for them."""
    hide_keyboard()

    def ready(timeout):
        end = time.time() + timeout
        while time.time() < end:
            ids = screen_ids(dump())
            if "tab-account" in ids:
                return True
            for entry in ("supervisor-team-entry", "cart-team-entry"):
                if entry in ids:
                    open_team(entry)
                    return True
            time.sleep(0.5)
        return False

    for _ in range(limit):
        if ready(2):
            return True
        adb("shell", "input keyevent KEYCODE_BACK", check=False)
        time.sleep(0.8)
    if ready(2):
        return True
    adb("shell", "am start -W -n %s/.MainActivity" % PKG, check=False)
    return ready(15)


def noted(problems, what, check):
    """Run one check and keep its failure in problems, so the later checks of the same step still run (NC355-47)."""
    try:
        return check()
    except Exception as e:
        problems.append((what, str(e)[:300]))


class StepProblems(AssertionError):
    """A step's failed checks: the report names each of them, while the detail stays bounded (NC355-47)."""

    def __init__(self, problems):
        super().__init__(problems)
        self.checks = [what for what, _ in problems]


def report(problems):
    """End a step that collected its checks: fail with every one that did not pass."""
    if problems:
        raise StepProblems(problems)


def sent(problems, what, action):
    """Run an action the step cannot go on without; when it fails, report it with what the step already found (NC355-47)."""
    try:
        return action()
    except Exception as e:
        raise StepProblems(problems + [(what, repr(e)[:300])]) from e


def step(name, parts):
    def wrap(fn):
        if PART not in parts:
            return fn
        start = time.time()
        try:
            facts = fn() or {}
            results.append((True, name, facts, round(time.time() - start, 1)))
            print("✓", name, facts, flush=True)
        except Exception as e:  # keep going so one failure does not hide the rest of the report
            stop_recording()
            shot("FAILED-" + re.sub(r"\W+", "-", name)[:40])
            if PART == "inbox":
                save_touch_log(adb, PKG, OUT, "inbox-failure-%d" % len(results), with_tags=True)
            facts = {"error": repr(e)[:300]}
            if getattr(e, "checks", None):
                facts["failed"] = e.checks
            results.append((False, name, facts, round(time.time() - start, 1)))
            print("✗", name, repr(e), traceback.format_exc(), flush=True)
            try:
                back_to_tabs()
            except Exception as again:  # the report already holds this step's failure
                print("! could not return to the tabs:", repr(again), flush=True)
        return fn
    return wrap


adb("shell", "input keyevent KEYCODE_WAKEUP")
adb("shell", "wm dismiss-keyguard")
for k in ("window_animation_scale", "transition_animation_scale", "animator_duration_scale"):
    adb("shell", "settings put global %s 1" % k)
adb("install", "-r", APK)
member_phone = fx["phone"]
member_name = psql("select name from public.marketer_memberships where phone='%s'" % member_phone)


def tap_clickable(desc, timeout=25):
    # A choice field reads as its label and then its value ("المحافظة, اختاري المحافظة"): tap the control itself.
    end = time.time() + timeout
    while time.time() < end:
        for n in dump().iter("node"):
            label = n.get("content-desc") or ""
            if n.get("clickable") == "true" and (label == desc or re.match(re.escape(desc) + r"\s*[,،]", label)) and on_screen(n):
                adb("shell", "input tap %d %d" % center(n))
                time.sleep(0.6)
                return n
        page_swipe(1500, 1000)
        time.sleep(0.5)
    raise RuntimeError("no control labelled " + desc)


def choose(field, value, tries=3):
    """Open a choice field and pick a value. Run 49096304337: the first tap on «المحافظة» came while the keyboard was
    still closing and the list never opened, so the field is opened again until the value can be tapped. Run
    49098454712: the value is the first row of the sheet, flush with the top of its list, and a swipe to bring it
    «into view» closed the sheet, so the value is tapped where the sheet shows it (scroll=False)."""
    hide_keyboard()
    for attempt in range(tries):
        tap_clickable(field, timeout=40)
        try:
            return tap(value, exact=True, timeout=10, scroll=False)
        except RuntimeError:
            if attempt == tries - 1:
                raise


NEW_SUPERVISOR = "0933000777"


@step("a new supervisor registers in the app with the assignment code and her first team, then waits for the administration", ("register",))
def _():
    # Synthetic assignment code on the isolated stack: whose code it is shows before she sends the form.
    psql("insert into naturecare_private.leader_assignments(code, manager_auth_id, holder) select 'NCACC001', "
         "coalesce((select user_id from naturecare_private.staff_accounts where role = 'manager' limit 1), "
         "(select supervisor_auth_id from public.sales_teams where supervisor_auth_id is not null limit 1)), 'manager' "
         "on conflict (code) do nothing")
    start_recording("supervisor-6-register")
    adb("shell", "am start -W -n %s/.MainActivity" % PKG)
    find("تطبيق مشرفات الفرق", timeout=60)
    tap("مشرفة جديدة؟ أنشئي حسابًا", timeout=20)
    find("إنشاء حساب مشرفة", timeout=20)
    type_into("الاسم الكامل", "Device Supervisor")
    type_into("رقم الموبايل", NEW_SUPERVISOR)
    choose("المحافظة", "دمشق")
    type_into("كلمة مرور NatureCare", fx["password"])
    type_into("تأكيد كلمة المرور", fx["password"])
    type_into_id("register-assignment-code", "ncacc001")
    hide_keyboard()
    find("مديرة المبيعات:", timeout=30, back="both")
    shot("19-register-holder")
    type_into("اسم فريقكِ الأول", "Team Nova")
    type_into("كود انضمام الفريق", "048291")
    hide_keyboard()
    shot("20-register-filled")
    tap("إنشاء الحساب", exact=True, timeout=20)
    confirm_code("تم تأكيد رقمكِ", "إنشاء الحساب")
    find("طلبكِ عند الإدارة", timeout=60, scroll=False)
    time.sleep(1.5)
    shot("21-register-waiting")
    stop_recording()
    row = psql("select a.status || ':' || a.team_code || ':' || a.team_name from naturecare_private.supervisor_applications a "
               "where a.phone = '%s'" % NEW_SUPERVISOR)
    assert row == "pending:048291:Team Nova", row
    return {"application": row}


@step("install, sign in with the one-time code and open the shared marketer home", ("team", "sale", "review", "inbox", "pricing", "invitation"))
def _():
    if PART == "invitation":
        # Before the first session read. The existing active team stays primary.
        fx["emptyTeam"] = psql(
            "select naturecare_private.create_led_team(t.supervisor_auth_id,'فريق الياسمين للعضوات الجديدات',"
            "naturecare_private.free_team_code(),t.default_margin,jsonb_build_object('manager_auth_id',t.manager_id,"
            "'deputy_auth_id',t.deputy_id,'assignment_id',t.leader_assignment_id,'holder','manager'),false) "
            "from public.sales_teams t where t.id='%s'" % fx["team"])
        assert fx["emptyTeam"] and fx["emptyTeam"] != fx["team"]
        sdk = int(adb("shell", "getprop ro.build.version.sdk").strip())
        if sdk == 34:
            adb("shell", "settings put system font_scale 1.30")
            assert float(adb("shell", "settings get system font_scale")) == 1.30
        if sdk == 33:
            adb("shell", "settings put global animator_duration_scale 0")
            assert float(adb("shell", "settings get global animator_duration_scale")) == 0
    start_recording("supervisor-1-sign-in-home")
    adb("shell", "am start -W -n %s/.MainActivity" % PKG)
    find("تطبيق مشرفات الفرق", timeout=60)
    assert not visible("مسوّقة جديدة؟ أنشئي حسابًا", timeout=2), "the supervisor app offers no marketer sign-up"
    shot("01-sign-in")
    type_into("رقم الموبايل", SUPERVISOR)
    type_into("كلمة المرور", fx["password"])
    hide_keyboard()
    # The heading and the action share a title: tap the button itself.
    tap_clickable("تسجيل الدخول")
    confirm_code("تم التحقق", "متابعة إلى التطبيق")
    wait_storefront(timeout=60)
    shot("02-home")
    if PART in ("team", "invitation"):
        # The same hold and dismissal on API 30–35, including larger fonts and reduced motion.
        # The Plus greeting can expire between locating the target and pressing it on a slow emulator.
        # Keep the original coordinates and verify the target does not jump away from the finger.
        end = time.time() + 22
        initial = None
        while time.time() < end:
            nodes = screen_ids(dump())
            if "supervisor-team-entry" in nodes:
                here = center(nodes["supervisor-team-entry"])
                if initial is None:
                    initial = here
                if "portal-intro" not in nodes:
                    assert abs(here[0] - initial[0]) <= 2 and abs(here[1] - initial[1]) <= 2, (initial, here)
                    break
            time.sleep(0.5)
        else:
            raise AssertionError("team entry not available after the Plus introduction")
        x, y = initial
        adb("shell", "input swipe %d %d %d %d 850" % (x, y, x, y))
        end = time.time() + 14
        while time.time() < end:
            nodes = screen_ids(dump())
            if {"orbit-requests", "orbit-members", "orbit-finance"} <= nodes.keys():
                break
            time.sleep(0.5)
        else:
            raise AssertionError("holding the team orbit did not reveal all three shortcuts")
        shot("02a-team-orbit")
        tap_fixed("supervisor-team-entry")
        wait_storefront()
    if PART not in ("sale", "invitation"):
        open_team()
        find_id("figure-created", timeout=30)
        find("طلبات الفريق", timeout=20, scroll=False)
        shot("02b-team-dashboard")
    return {"storefront_controls": 5, "team_entry": True}


def invitation_actions(root, code):
    """Both the complete new team's code and its share action must be in the same frame."""
    nodes = screen_ids(root)
    if "team-empty" in nodes:
        raise AssertionError("an empty team displayed a filter message instead of the first invitation")
    value = nodes.get("team-invitation-code-value")
    share = nodes.get("team-invitation-code-copy")
    if value is None or share is None:
        return False
    shown = (value.get("text") or "").replace(" ", "").replace("-", "")
    assert shown == code, "the invitation must use the selected team's confirmed code"
    assert share.get("clickable") == "true" and share.get("enabled") == "true"
    assert "مشاركة" in (share.get("content-desc") or "")
    return all(220 < center(n)[1] < 1980 for n in (value, share))


@step("switch to a new team, verify its own first invitation and return to the shared shop", ("invitation",))
def _():
    start_recording("supervisor-first-invitation")
    empty = fx["emptyTeam"]
    code = psql("select join_code from public.sales_teams t where id='%s' and not exists "
                "(select 1 from public.marketer_memberships m where m.team_id=t.id)" % empty)
    assert re.fullmatch(r"[0-9]{6}", code)
    open_team()
    tap_fixed("team-switch")
    find_id("team-switch-" + empty, exact=True)
    shot("03-team-picker")
    tap_fixed("team-switch-" + empty)
    end = time.time() + 30
    while time.time() < end:
        current = screen_ids(dump()).get("team-switch")
        if current is not None and "فريق الياسمين" in (current.get("content-desc") or ""):
            break
        time.sleep(0.5)
    else:
        raise AssertionError("the new team was not selected")
    tap_fixed("tab-team")
    find_id("team-invitation-code-value", timeout=45, exact=True)
    for _ in range(5):
        root = dump()
        if invitation_actions(root, code):
            break
        page_swipe(1450, 1110, root=root)
        time.sleep(0.7)
    else:
        raise AssertionError("invitation stayed behind the tab bar")
    shot("04-first-invitation")
    tap_fixed("supervisor-team-close")
    wait_storefront()
    shot("05-back-to-shop")
    stop_recording()
    return {"selected_team_code_matches": True, "share_available": True, "shop_restored": True}


@step("a figure opens its list on the matching filter, and Back returns to the same home", ("team",))
def _():
    tap_id("figure-open", timeout=20)
    find("مفتوحة", exact=True, timeout=20, scroll=False)
    assert find_id("orders-state-open").get("selected") == "true", "open orders must be selected"
    assert "orders-period" not in screen_ids(dump()), "open orders span all periods"
    time.sleep(1.5)
    shot("03-orders-open")
    tap_fixed("tab-home")
    find("حصّتي من الإشراف", timeout=20, back=True)
    stop_recording()
    return {}


@step("stop and restart from her file, each with the supervisor's reason (NC355-03)", ("team",))
def _():
    start_recording("supervisor-2a-stop-restart")
    tap_fixed("tab-team")
    find_id("team-search", timeout=20)
    tap("ملف " + member_name, timeout=30)
    find("طلباتها الأخيرة", timeout=30)
    tap_id("member-management", timeout=20)
    tap("إيقافها مؤقتاً", exact=True, timeout=20)
    type_into("السبب", "Device stop check")
    hide_keyboard()
    tap("تأكيد الإيقاف", exact=True, timeout=20)
    find("أُوقفت", timeout=30, back=True)
    shot("05a-member-stopped")
    tap("إعادة تفعيلها", exact=True, timeout=20)
    find("سبب إعادة التفعيل", timeout=20)
    shot("05b-restart-reason")
    type_into("السبب", "Back after leave")
    hide_keyboard()
    tap("تأكيد إعادة التفعيل", exact=True, timeout=20)
    find("إلى العمل", timeout=30, back=True)
    shot("05c-member-restarted")
    events = psql("select string_agg(e.kind || ':' || e.source || ':' || coalesce(e.reason, ''), '|' order by e.id) "
                  "from naturecare_private.membership_events e join public.marketer_memberships m on m.id = e.member_id "
                  "where m.phone = '%s' and e.kind in ('suspended', 'reactivated')" % member_phone)
    assert events.endswith("suspended:supervisor:Device stop check|reactivated:supervisor:Back after leave"), events
    status = psql("select status from public.marketer_memberships where phone = '%s'" % member_phone)
    assert status == "approved", status
    adb("shell", "input keyevent KEYCODE_BACK")
    find_id("team-search", timeout=20)
    stop_recording()
    return {"events": events.split("|")[-2:]}


@step("her team: filters with counts, a marketer's file, then promoting her as team deputy", ("team",))
def _():
    start_recording("supervisor-2-team-deputy")
    tap_fixed("tab-team")
    find_id("team-search", timeout=20)
    shot("04-team")
    tap("ملف " + member_name, timeout=30)
    find("طلباتها الأخيرة", timeout=30)
    shot("05-member")
    tap_id("member-management", timeout=20)
    tap("ترقيتها نائبةً للفريق", timeout=20)
    tap("20%", exact=True, timeout=20)
    find("من كل ١٠٠٠ من حصتكِ", timeout=30)
    shot("06-deputy-preview")
    slide_to_send("تأكيد ترقية النائبة")
    find("حُفظت الترقية", timeout=30, back=True)
    time.sleep(2)
    shot("07-deputy-saved")
    stored = psql("select kind || ':' || rate::int from naturecare_private.team_deputy_terms t join public.marketer_memberships m on m.id = t.member_id "
                  "where m.phone = '%s' and t.cancelled_at is null and t.ended_at is null" % member_phone)
    assert stored == "promote:20", stored
    hours = float(psql("select round(extract(epoch from effective_at - created_at) / 3600) from naturecare_private.team_deputy_terms t "
                       "join public.marketer_memberships m on m.id = t.member_id where m.phone = '%s' and t.cancelled_at is null" % member_phone))
    assert hours == 24, hours
    tap("إلغاء الترقية قبل سريانها", timeout=20)
    find("أُلغيت الترقية قبل سريانها", timeout=30, back=True)
    shot("08-deputy-cancelled")
    # NC355-10: promote again (a new operation id after the cancelled one), let it take effect on the isolated server,
    # then change the rate from her file: the new rate waits 24 hours and the current one stays until then.
    tap("ترقيتها نائبةً للفريق", timeout=20)
    tap("20%", exact=True, timeout=20)
    find("من كل ١٠٠٠ من حصتكِ", timeout=30)
    slide_to_send("تأكيد ترقية النائبة")
    find("حُفظت الترقية", timeout=30, back=True)
    psql("update naturecare_private.team_deputy_terms t set effective_at = clock_timestamp() - interval '1 second' from public.marketer_memberships m "
         "where m.id = t.member_id and m.phone = '%s' and t.cancelled_at is null and t.ended_at is null and t.kind = 'promote'" % member_phone)
    adb("shell", "input keyevent KEYCODE_BACK")
    tap("ملف " + member_name, timeout=30)
    find("نائبة الفريق", timeout=30)
    tap("تغيير النسبة", exact=True, timeout=20)
    tap("30%", exact=True, timeout=20)
    find("من كل ١٠٠٠ من حصتكِ", timeout=30)
    shot("08a-deputy-rate-preview")
    slide_to_send("تأكيد نسبة 30%")
    # NC355-47: every visual failure of this part is reported together at the end of the step, and each read-only check of
    # an action already sent runs whatever the screen showed.
    problems = []
    noted(problems, "the saved rate message shows whole", lambda: find("حُفظت النسبة 30%", timeout=30, back=True, whole=True))
    shot("08b0-deputy-rate-saved-message")  # NC355-47: the whole message, in view before the next step moves on
    noted(problems, "the pending rate card shows", lambda: find("تغيير نسبة ينتظر السريان", timeout=30))
    shot("08b-deputy-rate-saved")
    terms = noted(problems, "the stored terms are read", lambda: psql(
        "select string_agg(t.kind || ':' || t.rate::int || ':' || case when t.effective_at > clock_timestamp() then 'pending' else 'active' end "
        "|| ':' || round(extract(epoch from t.effective_at - t.created_at) / 3600)::int, '|' order by t.created_at) "
        "from naturecare_private.team_deputy_terms t join public.marketer_memberships m on m.id = t.member_id "
        "where m.phone = '%s' and t.cancelled_at is null and t.ended_at is null" % member_phone)) or ""
    if not (terms.endswith("|rate:30:pending:24") and "promote:20:active" in terms):
        problems.append(("the stored terms keep the active 20% under the 30% pending for 24 hours", terms))

    # End the post while the rate change waits (brief §6): both close at once and keep her reason; the team is left without
    # a deputy for the parts that follow.
    def end_post():
        tap("إنهاء النيابة الآن", exact=True, timeout=20)
        type_into_id("member-reason", "Team change")
        hide_keyboard()
        tap("تأكيد إنهاء النيابة", exact=True, timeout=20)
    sent(problems, "ending the post", end_post)
    # Run 49072730670: the post ended, but «انتهت النيابة.» sits at the top of her file while the screen stayed where the
    # confirm button was, above the viewport (as with the rate banner).
    noted(problems, "the ended post message shows", lambda: find("انتهت النيابة", timeout=30, back=True))
    shot("08c-deputy-ended-while-waiting")
    closed = noted(problems, "the closed terms are read", lambda: psql(
        "select string_agg(t.kind || ':' || case when t.cancelled_at is not null then 'cancelled' else 'ended' end || ':' "
        "|| coalesce(t.close_note, ''), '|' order by t.created_at) from naturecare_private.team_deputy_terms t "
        "join public.marketer_memberships m on m.id = t.member_id where m.phone = '%s' and t.close_reason = 'removed'" % member_phone)) or ""
    if closed != "promote:ended:Team change|rate:cancelled:Team change":
        problems.append(("the post and the waiting rate close together with her reason", closed))
    notices = noted(problems, "the supervisor's notice is read", lambda: psql(
        "select count(*) from naturecare_private.leader_notices n join public.sales_teams s on s.supervisor_auth_id = n.user_id "
        "join public.marketer_memberships m on m.team_id = s.id where m.phone = '%s' and n.title = 'انتهاء منصب نائبة المشرفة' "
        "and n.body like '%%السبب: Team change%%'" % member_phone)) or ""
    if notices != "1":
        problems.append(("one notice tells the supervisor the post ended, with the reason", notices))
    adb("shell", "input keyevent KEYCODE_BACK")
    find_id("team-search", timeout=20)
    stop_recording()
    report(problems)
    return {"deputy": "promoted at 20% after 24h and cancelled; promoted again, rate 30% pending 24h over the active 20%, "
            "then the post ended while the change waited", "terms": terms, "closed": closed}


@step("a cash reward from her file: the preview, the slide, the receipt and the marketer's notice", ("team",))
def _():
    # Synthetic balance for the isolated stack only: the supervisor rewards from what she has available.
    sup = psql("select t.supervisor_auth_id from public.sales_teams t join public.marketer_memberships m on m.team_id = t.id "
               "where m.phone = '%s'" % member_phone)
    psql("select naturecare_private.ledger_add('%s'::uuid, 'supervisor', 'admin_reward', 50, null, gen_random_uuid(), "
         "'acceptance balance', '%s'::uuid, 'acceptance:reward-seed')" % (sup, sup))
    start_recording("supervisor-5-cash-reward")
    tap_fixed("tab-team")
    tap("ملف " + member_name, timeout=30)
    find("طلباتها الأخيرة", timeout=30)
    tap_id("member-rewards", timeout=20)
    open_form("مكافأة نقدية", lambda: visible("مكافأة نقدية إلى", timeout=1))
    type_into("المبلغ", "15")
    # The label carries a counter («رسالة لها (اختيارية، 0/150)»): type by its id and read it back (NC355-33).
    type_into_id("reward-message", "Great week")
    hide_keyboard()
    find("بعد المكافأة", timeout=30)
    shot("17-reward-preview")
    slide_to_send("إرسال مكافأة")
    find("وصلت المكافأة إلى", timeout=30, scroll=False)
    time.sleep(1.5)
    shot("18-reward-receipt")
    row = psql("select amount::int || ':' || coalesce(message, '') || ':' || (balance_before - balance_after)::int "
               "from naturecare_private.team_reward_receipts r join public.marketer_memberships m on m.id = r.member_id "
               "where m.phone = '%s' order by r.created_at desc limit 1" % member_phone)
    assert row == "15:Great week:15", row
    reason = psql("select e.reason from naturecare_private.ledger_entries e join naturecare_private.team_reward_receipts r "
                  "on e.dedupe_key = 'teamreward:' || r.id || ':in' order by e.id desc limit 1")
    assert reason == "مكافأة من مشرفتكِ", reason
    notices = int(psql("select count(*) from naturecare_private.marketer_notices n join public.marketer_memberships m on m.id = n.member_id "
                       "where m.phone = '%s' and n.title = 'مكافأة من مشرفتكِ' and n.body like '%%Great week%%'" % member_phone))
    assert notices == 1, notices
    tap("تم", exact=True, timeout=10, scroll=False)
    find("مكافأة نقدية", exact=True, timeout=20)
    adb("shell", "input keyevent KEYCODE_BACK")
    find_id("team-search", timeout=20)
    stop_recording()
    return {"reward": "15 from an available 50, one receipt, the fixed reason and one notice to the marketer"}


@step("«إدارة»: earnings from the team, its code (shown in full, then changed), notices and the leader sections", ("team",))
def _():
    start_recording("supervisor-3-account")
    tap_fixed("tab-account")
    tap_fixed("manage-finance")
    find("أرباحي من الفريق", timeout=30, scroll=False)
    shot("09-account")
    tap_fixed("manage-team")
    find("كود الانضمام", timeout=20)
    # Run 49071709427: the join code sat in a row with no width, so its text collapsed to nothing in a tall empty box and
    # only «مشاركة» showed. The code must read in full, on one line.
    code = find_id("team-code-share-value", timeout=20)
    join = psql("select join_code from public.sales_teams where id = '%s'" % fx["team"])
    l, t, r, b = bounds(code)
    assert (code.get("text") or "").replace(" ", "").replace("-", "") == join.replace(" ", "").replace("-", ""), (code.get("text"), join)
    assert r - l >= 120 and b - t <= 120, ("the code is squeezed", code.get("bounds"))
    # NC355-18: change the code on the phone. The code shown and shared is the one the server returned, and the old one
    # is retired. (A delayed or failed session refresh is covered by tests/supervisor-join-code.test.ts.)
    new = psql("select naturecare_private.free_team_code()")
    assert len(new) == 6 and new != join, (new, join)
    tap_id("edit-code")
    type_into_id("team-code", new)
    hide_keyboard()
    tap_fixed("team-code-save", timeout=20)
    find("تغيّر كود الانضمام", timeout=30, back=True)
    assert psql("select join_code from public.sales_teams where id = '%s'" % fx["team"]) == new, "the server kept the old code"
    shown = find_id("team-code-share-value", timeout=20)
    assert (shown.get("text") or "").replace(" ", "").replace("-", "") == new, ("the old code still shows", shown.get("text"), new)
    find_id("team-pricing-open", timeout=30)
    find_id("team-request-open", timeout=30)
    shot("10-account-team")
    assert "leader-entry" not in screen_ids(dump())
    tap_fixed("manage-finance")
    find_id("statement-open", timeout=30, exact=True)
    assert "reward-recipient" not in screen_ids(dump())
    tap_fixed("tab-team")
    tap_fixed("members-rewards")
    find_id("team-new-reward", timeout=30, exact=True)
    find_id("reward-search", timeout=30)
    shot("10b-member-rewards")
    tap_fixed("members-directory")
    tap_fixed("tab-account")
    tap_fixed("manage-team")
    time.sleep(1)
    stop_recording()
    return {"code": "shown in full, changed on the phone to a free code, the new one shown and the old one retired"}


def due_today(flag):
    # PostgreSQL writes a boolean as `true`/`false` in a concatenation (NC355-79: the check compared it with `t`).
    if flag not in ("true", "false"):
        raise RuntimeError("unexpected due-today value %r" % (flag,))
    return flag == "true"


def check_today_badge(expected):
    # «تابعي اليوم: N» sits on the row of the heading «بانتظار المتابعة»: bring the heading on screen first (it can be on either
    # side), then read that row, so a badge off screen is never taken for a missing one.
    # It heads the home, above the card just used: go back to the top first. The search alone swiped down to the end of the
    # list first and spent its 40 s one swipe short of the heading (job 157216838079, API 30).
    for _ in range(4):
        page_swipe(900, 1500)
    find("بانتظار المتابعة", exact=True, timeout=40, back="both")
    badges = [n for n in dump().iter("node") if (n.get("resource-id") or "").endswith("inbox-today")]
    if expected:
        assert badges, "«تابعي اليوم» is missing for a follow-up due before midnight in Damascus"
        text = (badges[0].get("text") or "").translate(str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789"))
        # The whole count, not a digit inside it (ChatGPT at 3e03bde5: 10, ١١, ٢١ and ١٢٣ passed a substring check).
        count = re.fullmatch(r"\s*تابعي اليوم:\s*(\d+)\s*", text)
        assert count and int(count.group(1)) == 1, ("«تابعي اليوم» counts exactly one follow-up", text)
    else:
        assert not badges, "«تابعي اليوم» shows for a follow-up due after midnight in Damascus"


@step("her inbox on a late order: remind the marketer, follow up in an hour, and escalate to the administration", ("inbox",))
def _():
    # The home inbox actions (decision 25 and the reminders): a marketer order of her team made 3 days old, so the home
    # lists it as late. Each action is checked on the card and in the server.
    start_recording("supervisor-5-inbox")
    order = psql("select o.id from public.orders o where o.origin_team_id = '%s' and o.seller_role = 'marketer' "
                 "and o.status in ('new', 'assigned', 'no_answer') order by o.created_at limit 1" % fx["team"])
    if not order:
        raise RuntimeError("blocked: the fixture left no open marketer order in her team to make late")
    psql("update public.orders set created_at = now() - interval '3 days' where id = '%s'" % order)
    tap_fixed("tab-home")
    for attempt in range(4):
        # Back to the top of home, pull to refresh, then look down the screen for the card.
        for _ in range(4):
            page_swipe(900, 1500)
        page_swipe(700, 1700, 400)
        time.sleep(3)
        try:
            # Android 15 can spend the first ten seconds reading two frames before the first scroll.
            # Keep the card and all server assertions mandatory and give the full list time to scroll.
            find_id("inbox-late_order", timeout=40)
            break
        except RuntimeError:
            if attempt == 3:
                raise
    shot("40-inbox-late")

    tap_id("inbox-remind-late_order", timeout=20)
    find("وصل تذكيركِ", timeout=40, back="both")
    find_id("inbox-reminded", timeout=20)
    reminders = psql("select count(*) from naturecare_private.supervisor_reminders where kind = 'late_order' and order_id = '%s'" % order)
    assert reminders == "1", ("one reminder in the server", reminders)
    # The reminder waits two hours before it can be sent again: a second tap sends nothing.
    tap_id("inbox-remind-late_order", timeout=20)
    time.sleep(2)
    again = psql("select count(*) from naturecare_private.supervisor_reminders where kind = 'late_order' and order_id = '%s'" % order)
    assert again == "1", ("a second reminder within two hours", again)
    shot("41-inbox-reminded")

    tap_id("inbox-follow-late_order", timeout=20)
    find_id("inbox-follow-form", timeout=20)
    tap_id("inbox-follow-1h", timeout=20)
    find_id("inbox-follow-waiting", timeout=30)
    # «تابعي اليوم» counts follow-ups due before midnight in Damascus (UTC+3, as the app reckons it): from 23:00 there a
    # follow-up in an hour is due tomorrow and the count, zero, does not show (NC355-79).
    due = psql("select round(extract(epoch from due_at - now()) / 60) || ':' || ((due_at at time zone 'UTC') < date_trunc('day', "
               "(now() at time zone 'UTC') + interval '3 hours') + interval '21 hours') from naturecare_private.supervisor_follow_ups "
               "where kind = 'late_order' and order_id = '%s' and cancelled_at is null" % order)
    minutes, flag = due.split(":") if due else ("", "")
    assert minutes and 50 <= int(float(minutes)) <= 61, ("a follow-up due in an hour", due)
    check_today_badge(due_today(flag))
    shot("42-inbox-follow")

    # check_today_badge scrolls to the header. On a slow API 35 emulator the first
    # few UI dumps can take 20s before the button clears the tab bar (49373454983).
    # Tap only the exact late-order control and still verify the note in the database.
    tap_id("inbox-escalate-late_order", timeout=60, exact=True)
    type_into_id("inbox-escalate-note", "Three days without a captain")
    hide_keyboard()
    tap_id("inbox-escalate-send", timeout=20)
    find_id("inbox-escalation-open", timeout=30)
    note = psql("select note from naturecare_private.supervisor_escalations where kind = 'late_order' and order_id = '%s' "
                "and closed_at is null" % order)
    assert note == "Three days without a captain", ("one open escalation with her note", note)
    shot("43-inbox-escalated")
    time.sleep(1)
    stop_recording()
    return {"inbox": "late order: one reminder (then held), a follow-up due in an hour (counted in «تابعي اليوم» when due before midnight in Damascus), one open escalation with her note"}


def pricing_fixture(team):
    """Give the isolated device fixture another category, a second team and a personal profit on the same product."""
    data = json.loads(psql("""
        with hair as (
            insert into public.product_categories(name,position) values('العناية بالشعر',100) returning id
        ), shampoo as (
            update public.products set category_id=(select id from hair)
            where name='شامبو أهلية' and price=50 returning id
        )
        select json_build_object('team',t.id,'cream',c.id,'serum',s.id,'category',s.category_id,'shampoo',h.id,
            'other',naturecare_private.create_led_team(t.supervisor_auth_id,'فريق المقارنة',
                naturecare_private.free_team_code(),8,jsonb_build_object('manager_auth_id',t.manager_id,
                'deputy_auth_id',t.deputy_id,'assignment_id',t.leader_assignment_id,'holder','manager'),false))
        from public.sales_teams t, public.products c, public.products s, shampoo h
        where t.id='%s' and c.name='كريم مرطّب' and c.price=100 and s.name='سيروم' and s.price=200
          and s.category_id=c.category_id
    """ % team))
    psql("insert into naturecare_private.supervisor_saved_profits(user_id, product_id, amount) "
         "select supervisor_auth_id, '%(serum)s', 4 from public.sales_teams where id='%(team)s'" % data)
    return data


def verify_pricing(data, margin, cream, serum, pinned=False, shampoo_rate=None):
    """Read the actual rates used for new sales, the product pins and her separate saved sale profits."""
    actual = json.loads(psql("""
        select json_build_object(
            'margin',t.default_margin,'other_margin',b.default_margin,
            'prices',json_agg(naturecare_private.supervisor_unit_price(p.price,naturecare_private.team_margin(t.id,p.id)) order by v.n),
            'other_prices',json_agg(naturecare_private.supervisor_unit_price(p.price,naturecare_private.team_margin(b.id,p.id)) order by v.n),
            'pins',coalesce((select json_agg(json_build_array(team_id,product_id,mode,amount,rate))
                             from naturecare_private.supervisor_pricing_products
                             where team_id in (t.id,b.id)), '[]'),
            'personal',(select json_object_agg(product_id,amount) from naturecare_private.supervisor_saved_profits
                        where user_id=t.supervisor_auth_id))
        from public.sales_teams t cross join public.sales_teams b
        cross join (values (1,'%(cream)s'::uuid),(2,'%(serum)s'::uuid),(3,'%(shampoo)s'::uuid)) v(n,id)
        join public.products p on p.id=v.id
        where t.id='%(team)s' and b.id='%(other)s' group by t.id,b.id
    """ % data), parse_float=Decimal)
    # 50 × 1.11 = 55.50. The shown unit must be 56, including after pricing a different category.
    shampoo = (50 + Decimal(margin if shampoo_rate is None else shampoo_rate) / 2).quantize(1, rounding="ROUND_HALF_UP")
    expected = {"margin": margin, "other_margin": 8, "prices": [cream, serum, shampoo],
                "other_prices": [108, 216, 54], "pins": [[data["team"], data["serum"], "rate", None, Decimal("13.5")]] if pinned else [],
                "personal": {data["serum"]: 4}}
    assert actual == expected, ("saved team prices, locks or personal profits", actual, expected)


def wait_pricing(data, *expected, timeout=40, **pins):
    """The rates of new sales once the server has them. The screen closes by itself only after its answer."""
    end = time.time() + timeout
    while True:
        try:
            return verify_pricing(data, *expected, **pins)
        except AssertionError:
            if time.time() > end:
                raise
            time.sleep(1)


@step("team pricing: rates by price, a saved template, a pin, and unchanged historical prices", ("pricing",))
def _():
    history = ("select to_jsonb(s) from public.order_price_snapshots s where s.team_id = '%s' order by s.item_id" % fx["team"])
    old = psql(history)
    assert old, "expected historical prices for the acceptance team"
    data = pricing_fixture(fx["team"])
    serum = data["serum"]

    def set_rate(tier, value):
        type_into_id("pricing-rate-%d" % tier, value)
        hide_keyboard()

    def keep_pin(before):
        # A plan and a saved template both wait for an explicit decision.
        find_id("pin-keep", exact=True, timeout=35)
        verify_pricing(data, 10, before, 227, pinned=True, shampoo_rate="10.5")
        assert psql(history) == old, "opening a pin review must never reprice an order"
        tap_fixed("pin-keep")
        tap_fixed("pin-done", timeout=40)

    def apply(*expected, **pins):
        tap_fixed("pricing-apply")
        if pins.get("pinned"):
            keep_pin(114)
        wait_pricing(data, *expected, **pins)
        assert psql(history) == old, "a historical order price snapshot changed"
        # The gallery comes back in its own place, with the tools under the banner.
        find_id("prices-help", timeout=35)

    start_recording("supervisor-5b-pricing")
    back_to_tabs()
    tap_fixed("tab-account")
    verify_pricing(data, 10, 110, 220)
    tap_id("team-pricing-open", timeout=40)
    find_id("category-" + data["category"], timeout=35)
    shot("44a-price-gallery")
    # Every product in one screen. 100 at 10.5% gives 110.50 -> 111, 200 gives 221, 50 gives 55.25 -> 55.
    tap_id("prices-help", exact=True)
    find_id("pricing-plan-balanced", timeout=35)
    set_rate(0, "10.5")
    shot("44-team-prices")
    verify_pricing(data, 10, 110, 220)
    apply(10, 111, 221, shampoo_rate="10.5")

    # One category, kept as a template while it is applied: 13.5% gives the cream 114 and the serum 227.
    start_recording("supervisor-5b-category")
    tap_id("category-" + data["category"], timeout=35)
    scope = find_id("prices-scope", timeout=30)
    assert scope.get("text") == "العناية بالبشرة", scope.get("text")
    tap_id("prices-help", timeout=35, exact=True)
    find_id("pricing-plan-balanced", timeout=35)
    set_rate(0, "13.5")
    tap_id("pricing-save", timeout=30, exact=True)
    type_into_id("pricing-name", "Skin rates")
    hide_keyboard()
    shot("44b-save-template")
    apply(10, 114, 227, shampoo_rate="10.5")

    # The product's page shows its price and no way to type one; the pin is made there.
    start_recording("supervisor-5b-product")
    tap_clickable("سيروم", timeout=40)
    find_id("product-name")
    find("سيروم", exact=True, scroll=False)
    assert "profit-input" not in screen_ids(dump()), "a product's page must not price it"
    tap_id("prices-product-lock")
    rate = find_id("prices-pin-mode-rate", timeout=30)
    assert rate.get("checked") == "true", "pinning must default to a fixed rate"
    shot("44d-price-pin")
    # This confirmation scrolls with the explanation on a small phone. It has no bottom tab bar.
    pin = find_id("prices-pin-confirm", timeout=35)
    assert pin.get("enabled") != "false", "the chosen rate is inside the current administration limits"
    adb("shell", "input tap %d %d" % center(pin))
    time.sleep(0.9)
    find("فكّ التثبيت", exact=True, timeout=35, back="both")
    verify_pricing(data, 10, 114, 227, pinned=True, shampoo_rate="10.5")
    tap_fixed("prices-back")

    # The gallery keeps its category. 12% moves the cream to 112 and leaves the pinned serum at 227.
    start_recording("supervisor-5b-templates")
    tap_id("prices-help", timeout=35, exact=True)
    find_id("pricing-plan-balanced", timeout=35)
    set_rate(0, "12")
    apply(10, 112, 227, pinned=True, shampoo_rate="10.5")
    # The template is one tap from «قوالبي», in its own category.
    template = psql("select id from naturecare_private.supervisor_pricing_templates where team_id='%s' and name='Skin rates'" % fx["team"])
    assert template, "the template was saved with the prices"
    tap_id("prices-templates", timeout=35, exact=True)
    find("Skin rates", exact=True, timeout=30)
    shot("44e-templates")
    tap_id("pricing-use-" + template, timeout=30, exact=True)
    keep_pin(112)
    wait_pricing(data, 10, 114, 227, pinned=True, shampoo_rate="10.5")
    find_id("prices-help", timeout=35)
    assert psql(history) == old, "a historical order price snapshot changed"
    tap_fixed("prices-back")  # clear category
    tap_fixed("prices-back")  # close pricing
    stop_recording()
    return {"marketer_price": [110, 114], "pinned_price": 227, "template_price": 114, "rounded_prices": [111, 55],
            "other_team_and_personal_profits_unchanged": True, "historical_prices_unchanged": True}


@step("request an additional team: review, receipt and inactive code until approval", ("inbox",))
def _():
    start_recording("supervisor-5c-extra-team")
    back_to_tabs()
    tap_fixed("tab-account")
    tap_id("team-request-open", timeout=40)
    code = psql("select naturecare_private.free_team_code()")
    assert re.fullmatch(r"[0-9]{6}", code), code
    find_id("team-request-name")
    for key, value in (("name", "Team Mobile"), ("code", code), ("rate", "10")):
        type_into_id("team-request-" + key, value)
        hide_keyboard()
    tap_fixed("team-request-review")
    find("مراجعة طلب الفريق", scroll=False)
    find(code, exact=True)
    shot("45-team-request")
    tap_fixed("team-request-submit")
    find("وصل طلبكِ إلى الإدارة", timeout=30)
    saved = psql("select q.status from naturecare_private.team_requests q join public.sales_teams t "
                 "on q.base_team_id = t.id and q.supervisor_auth_id = t.supervisor_auth_id where t.id = '%s' "
                 "and q.name = 'Team Mobile' and q.join_code = '%s' and q.default_margin = 10" % (fx["team"], code))
    assert saved == "pending", saved
    assert psql("select count(*) from public.sales_teams where join_code = '%s'" % code) == "0"
    shot("46-team-request-receipt")
    tap_fixed("team-request-done")
    stop_recording()
    return {"request": saved, "live": False}


@step("the marketer's account settings and NatureCare Plus are available outside the team dashboard", ("inbox",))
def _():
    start_recording("supervisor-5d-shared-account")
    back_to_tabs()
    tap_fixed("supervisor-team-close")
    wait_storefront()
    find("NatureCare Plus — المكافآت والنمو", exact=True, scroll=False)
    tap("حسابي", exact=True, scroll=False)
    find("الملف الشخصي")
    find("الأمان", exact=True)
    find("الإعدادات", exact=True)
    find("مظهر التطبيق")
    find("تفضيلات العرض")
    shot("47-shared-account")
    tap("الرئيسية", exact=True, scroll=False)
    wait_storefront()
    # Run 51293129677 (API 35): the floating Plus flower can hop off its corner, by design, between the dump and the
    # tap, which then opens the product card under it, or lands beside it and opens nothing (run 52207989103, API 30: the
    # home page stayed, and the recording shows it hopping). Only these two are aimed again, and the report says how often; a Plus that does not
    # open in three tries still fails.
    for attempt in range(3):
        trace, frames = {"attempt": attempt + 1}, []
        tap("NatureCare Plus — المكافآت والنمو", exact=True, scroll=False, trace=trace)
        try:
            find("مكافآتي", timeout=30, scroll=False, frames=frames)
            break
        except RuntimeError as missing:
            save_touch_log(adb, PKG, OUT, "plus-miss-%d" % (attempt + 1), with_tags=True)
            save_plus_miss(trace, frames)
            if attempt == 2:
                raise
            try:
                # The product page's own title, exactly: a storefront card's hint contains the same words.
                find("تفاصيل المنتج", exact=True, timeout=4, scroll=False)
                adb("shell", "input keyevent KEYCODE_BACK")
            except RuntimeError:
                try:
                    find("NatureCare Plus — المكافآت والنمو", exact=True, timeout=10, scroll=False)
                except RuntimeError:
                    raise missing
            wait_storefront()
    shot("48-shared-plus")
    stop_recording()
    return {"plus_missed_in_the_air": attempt}


def find_in_all_products(name):
    # A storefront section can open the full list filtered to «اختيارات الإدارة».
    # That collection contains the cream alone in run 49169792567 (Android 11).
    # Clear it if present on entry or return, then still require the exact fixture.
    find("كل المنتجات", exact=True, timeout=30, scroll=False)
    if visible("مسح الفلاتر"):
        tap("مسح الفلاتر", exact=True, scroll=False)
        # On the API 35 emulator the collection can still be on screen for several dumps
        # after returning from the cart. Wait for the reset before searching or swiping.
        end = time.time() + 35
        while visible("مسح الفلاتر", timeout=1):
            if time.time() >= end:
                raise RuntimeError("the catalogue filters did not clear")
            time.sleep(0.5)
    find(name, back="both", timeout=45)


def add_from_catalogue(name, profit, total):
    find_in_all_products(name)
    if profit:
        shot("11-sale-products")
    tap_clickable(name)
    find_id("product-name")
    find(name, exact=True, scroll=False)
    type_into_id("profit-input", str(profit))
    hide_keyboard()
    find("إجمالي المنتجات للزبون %d ل.س، قبل أجرة التوصيل" % total, exact=True, scroll=False)
    if profit:
        shot("12-sale-quantity")
    tap("أضيفي إلى السلة", exact=True, scroll=False)
    find("أُضيف إلى السلة", scroll=False)
    tap("عرض السلة", exact=True, scroll=False)
    if profit or visible("الخروج دون حفظ", timeout=2):
        tap("الخروج دون حفظ", exact=True, scroll=False)
    find("إتمام الطلب", exact=True, scroll=False)


def check_cart(hidden):
    # The cart, its single line, quantity and profit must survive both trips to «فريقي».
    state = find_id("cart-state")
    assert state.get("content-desc") == "السلة، 1 قطعة", state.get("content-desc")
    find("إزالة كريم مرطّب من السلة", exact=True)
    label = "تعديل ربحك للقطعة، الحالي "
    find(label + ("مخفي" if hidden else "3 ل.س"), exact=True)
    if hidden:
        assert not visible(label + "3 ل.س", timeout=2), "profit exposed in the hidden cart"


def verify_sale(before, stocked_id):
    """Check the order, every saved line and its price snapshot against the isolated fixture."""
    after = int(psql("select count(*) from public.orders where seller_role = 'supervisor'"))
    assert after == before + 1, (before, after)
    saved = psql("""
        select json_build_object(
            'number', o.order_no::text, 'role', o.seller_role, 'membership', o.membership_id,
            'own', o.seller_auth_id = t.supervisor_auth_id, 'team', o.origin_team_id,
            'customer', o.customer_name, 'items_total', o.items_total, 'delivery', o.delivery_fee, 'total', o.total,
            'lines', (select json_agg(json_build_object(
                'product', i.product_id, 'qty', i.qty, 'unit', i.unit_price, 'admin', s.admin_price,
                'same_price', s.marketer_price = s.admin_price, 'profit', s.marketer_profit,
                'own', s.seller_auth_id = o.seller_auth_id, 'role', s.seller_role, 'membership', s.membership_id,
                'supervisor', s.supervisor_auth_id, 'supervision', coalesce(s.supervisor_net_share, 0),
                'deputy', s.team_deputy_auth_id, 'deputy_share', s.team_deputy_share))
              from public.order_items i left join public.order_price_snapshots s on s.item_id = i.id where i.order_id = o.id))
        from public.orders o join public.sales_teams t on t.id = o.origin_team_id
        where o.seller_role = 'supervisor' order by o.created_at desc limit 1
    """)
    assert saved, "no supervisor order linked to a team"
    order = json.loads(saved, parse_float=Decimal)
    number = order.pop("number")
    assert number and number.isdigit(), number
    expected = {"role": "supervisor", "membership": None, "own": True, "team": fx["team"],
                "customer": "Sara Device", "items_total": 103, "delivery": 7, "total": 110,
                "lines": [{"product": stocked_id, "qty": 1, "unit": 103, "admin": 100, "same_price": True,
                           "profit": 3, "own": True, "role": "supervisor", "membership": None, "supervisor": None,
                           "supervision": 0, "deputy": None, "deputy_share": 0}]}
    assert order == expected, (order, expected)
    return number


@step("her own sale in the shared catalogue, cart, availability check, checkout, receipt and both order lists", ("sale",))
def _():
    before = int(psql("select count(*) from public.orders where seller_role = 'supervisor'"))
    # journey.mjs leaves the serum's only piece held by an in-delivery order. The shampoo also in the catalogue
    # must never accidentally replace the cream in this price assertion, even if it has more stock.
    product = ("select p.id from public.products p where p.active and p.app_published and p.archived_at is null "
               "and p.marketer_profit_cap = 20 and naturecare_private.availability_line(p.id, 1, '%s', '%s') ->> 'state' = "
               % (fx["province"], fx["area"]))
    stocked = psql(product + "'immediate' and p.name = 'كريم مرطّب' and p.price = 100")
    held = psql(product + "'unavailable' and p.name = 'سيروم' and p.price = 200")
    assert stocked and held, "the fixture needs both the available cream and the fully reserved serum"
    start_recording("supervisor-4a-catalogue")
    tap("إنشاء طلب جديد", exact=True, scroll=False)
    find_id("products-search")
    # The offers and popular rails each have their own «عرض الكل» with a prefixed testID.
    tap_id("see-all", timeout=95, exact=True)
    add_from_catalogue("كريم مرطّب", 3, 103)
    check_cart(hidden=False)
    shot("12a-cart")

    start_recording("supervisor-4b-cart-team")
    for hide, leave in ((True, "supervisor-team-close"), (False, "team-store")):
        open_team("cart-team-entry")
        tap_fixed("tab-account")
        find("إخفاء المبالغ" if hide else "إظهار المبالغ", exact=True, scroll=False)
        tap_id("toggle-amounts")
        find("إظهار المبالغ" if hide else "إخفاء المبالغ", exact=True, scroll=False)
        tap_fixed(leave)
        if leave == "team-store":
            # In Jasmine the centre action goes home. Reopen the same cart from its header.
            wait_storefront()
            tap("السلة، 1 قطعة", exact=True, scroll=False)
        check_cart(hidden=hide)
        shot("12b-cart-hidden" if hide else "12c-cart-restored")

    start_recording("supervisor-4c-availability")
    tap("المنتجات", exact=True, scroll=False)
    add_from_catalogue("سيروم", 0, 200)
    find("السلة، 2 قطعة", exact=True, scroll=False)
    tap("إتمام الطلب", exact=True, scroll=False)
    type_into("اسم الزبون", "Sara Device")
    type_into("رقم موبايل الزبون", "0944555666")
    hide_keyboard()
    shot("13-sale-customer")
    tap("التالي", exact=True)
    tap("اختاري المحافظة")
    tap("دمشق", exact=True, scroll=False)
    tap("المزة", exact=True, scroll=False)
    # The marketer checkout resolves the blocked line on the place step before asking for the final quotation.
    find_id("availability-line-" + held, timeout=30)
    find_id("line-remove")
    shot("14a-sale-availability")
    tap_id("line-remove")
    find("كل منتجات السلة متاحة للطلب", timeout=30, back="both")
    type_into("العنوان التفصيلي", "Mazza street 5")
    hide_keyboard()
    tap("مراجعة السعر وأجرة التوصيل")
    find("المطلوب من الزبون", timeout=40)
    find("110 ل.س", exact=True, back="both")
    find("ربحك المتوقع", back="both")
    find("3 ل.س", exact=True, back="both")
    shot("14-sale-review")

    start_recording("supervisor-4d-receipt")
    tap("تأكيد وإرسال الطلب", exact=True)
    find("استلم النظام طلبك", timeout=65)
    number = verify_sale(before, stocked)
    shot("15-sale-done")
    tap("فتح تفاصيل الطلب", exact=True)
    find("طلب " + number, exact=True, timeout=30, scroll=False)
    find("Sara Device")
    shot("15a-sale-detail")
    tap("طلباتي", exact=True, scroll=False)
    find("طلب " + number + "، Sara Device", timeout=30)
    shot("15b-shared-orders")
    tap("الرئيسية", exact=True, scroll=False)
    wait_storefront()
    open_team()
    tap_fixed("tab-orders")
    tap("مبيعاتي", exact=True, scroll=False)
    card = find_id("order-" + number)
    assert card.get("resource-id").split(":id/")[-1] == "order-" + number
    find("Sara Device", exact=True)
    shot("16-my-sales")
    stop_recording()
    return {"orders": 1, "number": number, "seller": "supervisor, no membership", "profit": 3, "total": 110}


# ───────── review: the owner's findings on the first review (13 December 2026) and the voucher, on the device ─────────
LATIN = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")


def ids_on_screen(prefix):
    # testIDs (resource-ids) that start with prefix, collected while scrolling down until no new one appears.
    seen, still = set(), 0
    while still < 2:
        found = {(n.get("resource-id") or "").split(":id/")[-1] for n in dump().iter("node")}
        new = {x for x in found if x.startswith(prefix)} - seen
        seen |= new
        still = 0 if new else still + 1
        page_swipe(1500, 900)
        time.sleep(0.8)
    return seen


def figure(test_id):
    # A home figure speaks «label: value، note»; its value is the count it opens.
    node = find_id(test_id, timeout=20)
    m = re.search(r":\s*([\d٠-٩]+)", (node.get("content-desc") or "").translate(LATIN))
    assert m, node.get("content-desc")
    return int(m.group(1)), node


@step("her team pages past 30 to its last marketer, and the capacity bar counts active marketers only (findings 3 and 4)", ("review",))
def _():
    # Synthetic records on the isolated stack: 45 more active marketers and 3 waiting ones in ACCEPT26.
    team, province = fx["team"], fx["province"]
    psql("insert into public.marketer_memberships(team_id, name, phone, province_id, status) select '%s', "
         "'مسوّقة صفحة ' || lpad(g::text, 2, '0'), '0944000' || lpad(g::text, 3, '0'), '%s', 'approved' "
         "from generate_series(1, 45) g" % (team, province))
    psql("insert into public.marketer_memberships(team_id, name, phone, province_id, status) select '%s', "
         "'منتظرة ' || g, '0944100' || lpad(g::text, 3, '0'), '%s', 'pending' from generate_series(1, 3) g" % (team, province))
    active = int(psql("select count(*) from public.marketer_memberships where team_id = '%s' and status = 'approved'" % team))
    pending = int(psql("select count(*) from public.marketer_memberships where team_id = '%s' and status = 'pending'" % team))
    assert active > 45 and pending >= 3, (active, pending)
    # The last row of «الكل» as the server orders it: by last order (none last), then name, then id.
    last = psql("select m.name from public.marketer_memberships m left join public.orders o on o.membership_id = m.id "
                "and o.origin_team_id = m.team_id where m.team_id = '%s' and m.status = 'approved' group by m.id "
                "order by max(o.created_at) asc nulls first, m.name desc, m.id desc limit 1" % team)
    start_recording("supervisor-6-team-pages-capacity")
    tap_fixed("tab-team")
    find_id("team-search", timeout=20)
    # The members were added after she signed in: opening «فريقي» reads the team-wide totals again (NC355-54). Wait for
    # that read rather than the snapshot. A wrong bar is kept and reported after the paging is tried, so neither check
    # hides the other (NC355-55).
    end, label, note = time.time() + 30, "", ""
    while time.time() < end:
        try:
            label = (find_id("team-capacity-count", timeout=20).get("text") or "").translate(LATIN)
        except Exception as missing:
            label = "missing: %s" % missing
        if label == "%d / 100" % active:
            break
        time.sleep(1)
    problems = []
    if label != "%d / 100" % active:
        problems.append(("the bar counts active marketers only, read again on opening the tab", label, active))
    try:
        note = (find_id("team-pending-shortcut", timeout=10).get("content-desc") or "").translate(LATIN)
    except Exception as missing:  # a missing note is reported with the bar, after the paging
        note = "missing: %s" % missing
    if note.strip() != "مراجعة طلبات الانضمام · %d" % pending:
        problems.append(("the note counts the waiting marketers", note, pending))
    shot("19-team-capacity")
    last_label = "ملف " + last
    # Run 49161983965 on Android 15 reached page two but only row 34 in 150 s. The last row cannot be
    # overshot, so cross most of the viewport per gesture. Still require the exact row, fully in view.
    find(last_label, exact=True, timeout=150, whole=True, forward=(1850, 550))
    time.sleep(1)
    shot("20-team-last-member")
    stop_recording()
    assert not problems, problems
    return {"capacity": label, "pending": pending, "reached": last, "rows": active}


@step("a move to her second team, sent with her reason (finding 1)", ("review",))
def _():
    sup = psql("select supervisor_auth_id from public.sales_teams where id = '%s'" % fx["team"])
    second = psql("select naturecare_private.create_led_team('%s'::uuid, 'فريق النقل', '426153', t.default_margin, "
                  "jsonb_build_object('manager_auth_id', t.manager_id, 'deputy_auth_id', t.deputy_id, 'assignment_id', "
                  "t.leader_assignment_id, 'holder', 'manager'), false) from public.sales_teams t where t.id = '%s'"
                  % (sup, fx["team"]))
    assert second, "no second team"
    start_recording("supervisor-7-move")
    back_to_tabs()
    tap_fixed("tab-team")
    adb("shell", "input tap %d %d" % center(search_team("0944000001", "مسوّقة صفحة 01")))
    find("طلباتها الأخيرة", timeout=30)
    tap_id("member-management", timeout=20)
    tap("نقلها إلى فريق آخر", exact=True, timeout=20)
    tap_id("move-فريق النقل", timeout=20)
    find("المفعّلات في الفريق الهدف", timeout=30)
    type_into_id("move-reason", "Closer to her area")
    hide_keyboard()
    shot("21-move-reason")
    tap("نقلها الآن", exact=True, timeout=20)
    find("فريقها الجديد", timeout=30, back=True)
    shot("22-moved")
    row = psql("select (m.team_id = '%s')::text || ':' || x.reason || ':' || x.source from public.marketer_memberships m "
               "join naturecare_private.membership_transfers x on x.member_id = m.id where m.phone = '0944000001'" % second)
    assert row == "true:Closer to her area:supervisor", row
    back_to_tabs()
    stop_recording()
    return {"moved": "مسوّقة صفحة 01", "transfer": row}


@step("a home figure opens its list with the period it counts (finding 5)", ("review",))
def _():
    # One team order moved 20 days back: «٧ أيام» leaves it out, «٣٠ يوماً» counts it, and each list shows what its figure counts.
    old = psql("set session_replication_role = replica; with u as (update public.orders set created_at = now() - interval '20 days' "
               "where id = (select id from public.orders where origin_team_id = '%s' and seller_role = 'marketer' and status <> 'cancelled' "
               "order by created_at limit 1) returning order_no) select order_no from u" % fx["team"]).splitlines()[-1].strip()
    assert old.isdigit(), old
    start_recording("supervisor-8-figure-period")
    back_to_tabs()
    tap_fixed("tab-home")
    found = {}
    for period in ("٧ أيام", "٣٠ يوماً"):
        find_id("supervisor-period", timeout=30)
        tap(period, exact=True, scroll=False)
        time.sleep(2)
        count, _ = figure("figure-created")
        tap_id("figure-created", timeout=20)
        find_id("orders-period", timeout=40)
        find_id("orders-rule", timeout=20)
        # NC355-85: the rule counts its days as the period chip does («7 أيام», not «7 يوماً»).
        find("أُنشئت في آخر %s، دون الملغاة" % period, exact=True, timeout=5, scroll=False)
        # Header filters render while the list still waits for the server.
        find_id("order-" if count else "orders-empty", timeout=30)
        rows = ids_on_screen("order-")
        found[period] = (count, len(rows), ("order-" + old) in rows)
        shot("23-orders-%s" % ("7" if period.startswith("٧") else "30"))
        assert len(rows) == count, (period, count, sorted(rows))
        tap_fixed("tab-home")
        find_id("figure-created", timeout=20)
    assert found["٧ أيام"][2] is False and found["٣٠ يوماً"][2] is True, found
    assert found["٣٠ يوماً"][0] == found["٧ أيام"][0] + 1, found
    stop_recording()
    return {"figure:list": found}


@step("a voucher from her file: the preview, the slide, the receipt and the marketer's notice", ("review",))
def _():
    sup = psql("select t.supervisor_auth_id from public.sales_teams t join public.marketer_memberships m on m.team_id = t.id "
               "where m.phone = '%s'" % member_phone)
    psql("select naturecare_private.ledger_add('%s'::uuid, 'supervisor', 'admin_reward', 50, null, gen_random_uuid(), "
         "'acceptance balance', '%s'::uuid, 'acceptance:voucher-seed')" % (sup, sup))
    start_recording("supervisor-9-voucher")
    back_to_tabs()
    tap_fixed("tab-team")
    adb("shell", "input tap %d %d" % center(search_team(member_phone, member_name, timeout=60)))
    find("طلباتها الأخيرة", timeout=30)
    tap_id("member-rewards", timeout=20)
    open_form("قسيمة شراء", lambda: visible("قسيمة شراء إلى", timeout=1))
    type_into_id("voucher-amount", "12")
    type_into_id("voucher-message", "For your next order")
    hide_keyboard()
    find("بعد حجز القسيمة", timeout=30)
    shot("24-voucher-preview")
    slide_to_send("إرسال قسيمة")
    find("وصلت القسيمة إلى", timeout=30, scroll=False)
    time.sleep(1.5)
    shot("25-voucher-receipt")
    row = psql("select v.amount::int || ':' || v.remaining::int || ':' || (v.balance_before - v.balance_after)::int || ':' || "
               "coalesce(v.message, '') from naturecare_private.supervisor_vouchers v join public.marketer_memberships m "
               "on m.id = v.member_id where m.phone = '%s' order by v.created_at desc limit 1" % member_phone)
    assert row == "12:12:12:For your next order", row
    notices = int(psql("select count(*) from naturecare_private.marketer_notices n join public.marketer_memberships m "
                       "on m.id = n.member_id where m.phone = '%s' and n.title = 'قسيمة من مشرفتكِ'" % member_phone))
    assert notices >= 1, notices
    tap("تم", exact=True, timeout=10, scroll=False)
    back_to_tabs()
    stop_recording()
    return {"voucher": row, "notices": notices}



def shift_values(desc):
    # NC355-64: a balance shift speaks «…: قبل X، بعد Y». Each side is read on its own, as one decimal, so a missing or
    # wrong «after» can never be made up from the digits of «before» («41.29» is one value, never [41, 29]).
    text = (desc or "").translate(LATIN).replace("٫", ".").replace("٬", "")
    text = re.sub("[\u200e\u200f\u2066-\u2069]", "", text)
    sides = re.search(r"قبل\s*(.*?)،\s*بعد\s*(.*)$", text)
    assert sides, "no before and after in %r" % desc
    values = []
    for side in sides.groups():
        number = re.search(r"-?\d[\d,]*(?:\.\d+)?", side)
        assert number, "no amount in %r" % desc
        values.append(Decimal(number.group(0).replace(",", "")))
    return tuple(values)


def amounts(desc):
    # The figures a row speaks, as integers: «1,234 ل.س» → 1234, Arabic digits read too.
    return [int(x.replace(",", "").replace("٬", "")) for x in re.findall(r"\d[\d,٬]*", (desc or "").translate(LATIN))]


@step("«أرباحي من الفريق» and «كشفي»: the split matches the server, and the voucher shows with her balance before and after", ("review",))
def _():
    sup = psql("select t.supervisor_auth_id from public.sales_teams t where t.id = '%s'" % fx["team"])
    want = [int(x) for x in psql("select coalesce(sum(net_expected), 0)::int || ':' || coalesce(sum(net_credited), 0)::int || ':' "
                                 "|| coalesce(sum(net_reversed), 0)::int from naturecare_private.supervision_orders('%s'::uuid, "
                                 "array['%s'::uuid], now() - interval '30 days')" % (sup, fx["team"])).split(":")]
    start_recording("supervisor-10-earnings-statement")
    back_to_tabs()
    tap_fixed("tab-account")
    tap_fixed("manage-finance")
    tap_id("earnings-open", timeout=30)
    row = find_id("earnings-totals-net", timeout=30)
    got = amounts(row.get("content-desc"))
    assert got == want, (row.get("content-desc"), want)
    shot("26-earnings")
    adb("shell", "input keyevent KEYCODE_BACK")
    tap_id("statement-open", timeout=30)
    # NC355-64: the voucher's own hold, never the newest entry (the setup credit when the voucher step failed, or an order
    # credited after it), compared with the voucher's own balance before and after.
    hold = psql("select e.id || ':' || v.balance_before || ':' || v.balance_after from naturecare_private.ledger_entries e "
                "join naturecare_private.supervisor_vouchers v on v.id = e.ref_id join public.marketer_memberships m on m.id = v.member_id "
                "where e.user_id = '%s' and e.kind = 'supervisor_voucher_hold' and m.phone = '%s' and v.message = 'For your next order' "
                "order by e.id desc limit 1" % (sup, member_phone))
    if not hold:
        raise RuntimeError("blocked: no voucher was issued in the voucher step, so «كشفي» has no voucher to show "
                           "(earnings matched the server: %s)" % (want,))
    entry_id, before, after = hold.split(":")
    entry = find_id("statement-entry-" + entry_id, timeout=30)
    assert "قسيمة إلى" in (entry.get("content-desc") or ""), entry.get("content-desc")
    shift = find_id("statement-shift-" + entry_id, timeout=10)
    assert shift_values(shift.get("content-desc")) == (Decimal(before), Decimal(after)), (shift.get("content-desc"), before, after)
    balance = str(Decimal(after))
    latest = entry_id
    shot("27-statement")
    adb("shell", "input keyevent KEYCODE_BACK")
    back_to_tabs()
    stop_recording()
    return {"net expected:credited:reversed": want, "statement_latest": latest, "balance": balance}

stop_recording()
def write_report(path, results, videos):
    with open(path, "w") as f:
        f.write("## «مشرفة NatureCare» on Android %s (%s)\n\n" % (adb("shell", "getprop ro.build.version.release", check=False).strip() or "?", PART))
        for ok, name, facts, seconds in results:
            f.write("- %s %s (%ss)%s\n" % ("✅" if ok else "❌", name, seconds, "" if ok else "\n  `" + facts.get("error", "") + "`"))
            for check in facts.get("failed", []) if not ok else []:  # NC355-47: every failed check, whatever the cap above cut
                f.write("  - failed: %s\n" % check)
        f.write("\nVideos: %s\n" % (", ".join(videos) or "none"))


write_report(os.path.join(OUT, "report.md"), results, sorted(x for x in os.listdir(OUT) if x.endswith(".mp4")))
print(open(os.path.join(OUT, "report.md")).read())
sys.exit(0 if results and all(r[0] for r in results) else 1)
