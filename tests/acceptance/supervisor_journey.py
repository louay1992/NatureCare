#!/usr/bin/env python3
"""Device journey of «مشرفة NatureCare» (the supervisor acceptance APK) on an Android emulator, against the local
acceptance stack prepared by tests/acceptance/journey.mjs (supervisor 0911000002, team ACCEPT26, its marketer and
orders). Synthetic data only. Each part records short videos with screenrecord (kept with the report as .mp4), takes
screenshots and checks the server's state after each decision.

  python3 tests/acceptance/supervisor_journey.py <apk> <fixture.json> <out-dir>     (JOURNEY_PART: team | sale | register | review | inbox)
"""
import json, os, re, subprocess, sys, time, traceback
from decimal import Decimal
import xml.etree.ElementTree as ET

APK, FIXTURE, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(OUT, exist_ok=True)
PKG = "net.naturecare.supervisor"
DB_URL = os.environ["DB_URL"]
PART = os.environ.get("JOURNEY_PART", "team")
SUPERVISOR = "0911000002"
fx = json.load(open(FIXTURE))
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
        if xml.strip().startswith("<?xml"):
            return ET.fromstring(xml.encode())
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


def page_swipe(y1, y2, ms=300):
    """Scroll the page with a vertical swipe at x 540 that starts outside every input.

    NC355-127: on Android 11 a swipe from 1500 began on a product's quantity box, and React Native's text input kept the
    touch, so the page never moved and the profit field stayed under the action bar (run 49142217580, sale on API 30).
    The start moves up or down past any input; the swipe keeps its length and direction."""
    boxes = [bounds(n) for n in dump().iter("node") if n.get("class") == "android.widget.EditText"]
    for shift in (0, -160, 160, -320, 320, -480):
        y = y1 + shift
        if 200 < y < 2200 and not any(l <= 540 <= r and t <= y <= b for l, t, r, b in boxes):
            adb("shell", "input swipe 540 %d 540 %d %d" % (y, y + y2 - y1, ms), check=False)
            return
    adb("shell", "input swipe 540 %d 540 %d %d" % (y1, y2, ms), check=False)


def find(text, exact=False, timeout=25, scroll=True, back=False, whole=False):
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
                    page_swipe(1000, 1400) if edge == "top" else page_swipe(1400, 1000)
                    break
                clipped = True
        if nudged:
            time.sleep(1)
            continue
        if clipped or scroll:
            way = plan[moves % len(plan)] if plan else back
            moves += 1
            page_swipe(900, 1500) if way else page_swipe(1500, 900)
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
    node = find(label, timeout=timeout, scroll=False)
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


def tap(text, exact=False, timeout=25, scroll=True):
    adb("shell", "input tap %d %d" % center(find(text, exact, timeout, scroll)))
    time.sleep(0.9)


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
                adb("shell", "input keyevent KEYCODE_MOVE_END", check=False)
                for _ in range(30):
                    adb("shell", "input keyevent KEYCODE_DEL", check=False)
                adb("shell", "input text '" + value.replace(" ", "%s") + "'")
                time.sleep(0.4)
                return
        page_swipe(1500, 1000)
        time.sleep(0.5)
    raise RuntimeError("no input labelled " + field_label)


def input_by_id(prefix):
    # An input found by the start of its testID (resource-id), whatever its label says (NC355-23: the profit field's
    # label carries the product's ceiling, so a label match never found it).
    for n in dump().iter("node"):
        rid = (n.get("resource-id") or "").split(":id/")[-1]
        if n.get("class") == "android.widget.EditText" and rid.startswith(prefix) and on_screen(n):
            return n
    return None



def find_id(prefix, timeout=25):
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
            if rid.startswith(prefix):
                if on_screen(n):
                    return n
                back = bounds(n)[1] < 1000
        if back is None:
            misses += 1
            back = None if misses <= 2 else at_end
        if back is True:
            page_swipe(900, 1500)
        elif back is False:
            page_swipe(1700, 1100) if stalls else page_swipe(1500, 900)
            forward_from = seen
        time.sleep(1)
    raise RuntimeError("no element with id " + prefix)


def tap_id(prefix, timeout=25):
    # find_id returns what Android lists, and the tab bar (with «طلب جديد» in its middle) covers the bottom 400 px: a tap
    # there opened a new order instead of saving the join code (run 49075977855). Scroll the target clear first.
    n = find_id(prefix, timeout)
    for _ in range(3):
        if center(n)[1] < 2000:
            break
        page_swipe(1500, 1000)
        time.sleep(0.8)
        n = find_id(prefix, timeout)
    if center(n)[1] >= 2000:  # the screen ends before the bar clears: a tap would press the bar, so stop (NC355-47)
        raise RuntimeError("%s stays behind the tab bar at %s after three swipes" % (prefix, n.get("bounds")))
    adb("shell", "input tap %d %d" % center(n))


def type_into_id(prefix, value):
    # Tap the input, check it holds the focus, clear it, type, then read the text back: no step goes on with a field
    # that did not take the value.
    hide_keyboard()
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
        time.sleep(0.6)
        after = input_by_id(prefix)
        typed = after.get("text") if after is not None else None
        if typed == value:
            return
        raise RuntimeError("input %s holds %r after typing %r" % (prefix, typed, value))
    raise RuntimeError("no input with id " + prefix)


def search_team(value, name, timeout=30):
    # NC355-72: «فريقي» filters only when its search is submitted or blurred, and Back hides the keyboard without the
    # blur, so the list kept the previous rows. Submit the search explicitly and wait until every row shown is hers.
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


def back_to_tabs(limit=5):
    """
    After a failed step, back to the tab bar where every step starts: a step that stopped inside a record or a sheet
    (the reward sheet with its keyboard, in run 49060005438) otherwise failed every later step on a hidden «حسابي».
    Back only while the tabs are not shown (Back on them would leave the app); too deep, open the app again.
    """
    hide_keyboard()
    for _ in range(limit):
        if visible("حسابي", timeout=2):
            return True
        adb("shell", "input keyevent KEYCODE_BACK", check=False)
        time.sleep(0.8)
    if visible("حسابي", timeout=2):
        return True
    adb("shell", "am start -W -n %s/.MainActivity" % PKG, check=False)
    return visible("حسابي", timeout=15)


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
    type_into("كود مديرة المبيعات", "ncacc001")
    hide_keyboard()
    find("مديرة المبيعات:", timeout=30)
    shot("19-register-holder")
    type_into("اسم فريقكِ الأول", "Team Nova")
    type_into("كود انضمام الفريق", "048291")
    hide_keyboard()
    shot("20-register-filled")
    tap("إنشاء الحساب", exact=True, timeout=20)
    field = find("رمز التحقق المكوّن من 6 أرقام", timeout=40)
    adb("shell", "input tap %d %d" % center(field))
    adb("shell", "input text 123456")
    find("تم تأكيد رقمكِ", timeout=30)
    hide_keyboard()
    tap("إنشاء الحساب", exact=True, timeout=20)
    find("طلبكِ عند الإدارة", timeout=60, scroll=False)
    time.sleep(1.5)
    shot("21-register-waiting")
    stop_recording()
    row = psql("select a.status || ':' || a.team_code || ':' || a.team_name from naturecare_private.supervisor_applications a "
               "where a.phone = '%s'" % NEW_SUPERVISOR)
    assert row == "pending:048291:Team Nova", row
    return {"application": row}


@step("install, sign in with the one-time code and open the supervisor's home", ("team", "sale", "review", "inbox"))
def _():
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
    field = find("رمز التحقق المكوّن من 6 أرقام", timeout=40)
    adb("shell", "input tap %d %d" % center(field))
    adb("shell", "input text 123456")
    find("تم التحقق", timeout=30)
    hide_keyboard()
    tap("متابعة إلى التطبيق", exact=True)
    find("أهلاً", timeout=60, scroll=False)
    find("طلبات الفريق", timeout=30, scroll=False)
    time.sleep(2)
    shot("02-home")
    for label in ("الرئيسية", "الطلبات", "طلب جديد", "فريقي", "حسابي"):
        find(label, exact=True, timeout=10, scroll=False)
    return {"tabs": 5}


@step("a figure opens its list on the matching filter, and Back returns to the same home", ("team",))
def _():
    tap("مفتوحة الآن", timeout=20)
    find("مفتوحة", exact=True, timeout=20, scroll=False)
    time.sleep(1.5)
    shot("03-orders-open")
    tap("الرئيسية", exact=True, scroll=False)
    find("حصتي من الإشراف", timeout=20)
    stop_recording()
    return {}


@step("stop and restart from her file, each with the supervisor's reason (NC355-03)", ("team",))
def _():
    start_recording("supervisor-2a-stop-restart")
    tap("فريقي", exact=True, scroll=False)
    find_id("team-search", timeout=20)
    tap("ملف " + member_name, timeout=30)
    find("طلباتها الأخيرة", timeout=30)
    tap("إيقافها مؤقتاً", exact=True, timeout=20)
    type_into("السبب", "Device stop check")
    hide_keyboard()
    tap("تأكيد الإيقاف", exact=True, timeout=20)
    find("أُوقفت", timeout=30)
    shot("05a-member-stopped")
    tap("إعادة تفعيلها", exact=True, timeout=20)
    find("سبب إعادة التفعيل", timeout=20)
    shot("05b-restart-reason")
    type_into("السبب", "Back after leave")
    hide_keyboard()
    tap("تأكيد إعادة التفعيل", exact=True, timeout=20)
    find("إلى العمل", timeout=30)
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
    tap("فريقي", exact=True, scroll=False)
    find_id("team-search", timeout=20)
    shot("04-team")
    tap("ملف " + member_name, timeout=30)
    find("طلباتها الأخيرة", timeout=30)
    shot("05-member")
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
    find("أُلغيت الترقية قبل سريانها", timeout=30)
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
    tap("فريقي", exact=True, scroll=False)
    tap("ملف " + member_name, timeout=30)
    find("طلباتها الأخيرة", timeout=30)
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


@step("«حسابي»: earnings from the team, its code (shown in full, then changed), notices and the leader sections", ("team",))
def _():
    start_recording("supervisor-3-account")
    tap("حسابي", exact=True, scroll=False)
    find("أرباحي من الفريق", timeout=30, scroll=False)
    shot("09-account")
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
    type_into_id("team-code", new)
    hide_keyboard()
    tap_id("team-code-save", timeout=20)
    find("تغيّر كود الانضمام", timeout=30, back=True)
    assert psql("select join_code from public.sales_teams where id = '%s'" % fx["team"]) == new, "the server kept the old code"
    shown = find_id("team-code-share-value", timeout=20)
    assert (shown.get("text") or "").replace(" ", "").replace("-", "") == new, ("the old code still shows", shown.get("text"), new)
    find("إشعاراتي", timeout=20)
    shot("10-account-team")
    # Below her notices, however many the steps before left her (run 49065829736): found by its id, scrolled into view.
    find_id("leader-entry", timeout=45)
    time.sleep(1)
    stop_recording()
    return {"code": "shown in full, changed on the phone to a free code, the new one shown and the old one retired"}


def due_today(flag):
    # PostgreSQL writes a boolean as `true`/`false` in a concatenation (NC355-79: the check compared it with `t`).
    if flag not in ("true", "false"):
        raise RuntimeError("unexpected due-today value %r" % (flag,))
    return flag == "true"


def check_today_badge(expected):
    # «تابعي اليوم: N» sits on the row of the heading «ما ينتظر»: bring the heading on screen first (it can be on either
    # side), then read that row, so a badge off screen is never taken for a missing one.
    find("ما ينتظر", exact=True, timeout=40, back="both")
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
    tap("الرئيسية", exact=True, scroll=False)
    for attempt in range(4):
        # Back to the top of home, pull to refresh, then look down the screen for the card.
        for _ in range(4):
            page_swipe(900, 1500)
        page_swipe(700, 1700, 400)
        time.sleep(3)
        try:
            find_id("inbox-late_order", timeout=10)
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

    tap_id("inbox-escalate-late_order", timeout=20)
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


@step("«طلب جديد»: her own sale at the administration's price, reviewed by the server and sent with the slide", ("sale",))
def _():
    start_recording("supervisor-4-own-sale")
    before = int(psql("select count(*) from public.orders where seller_role = 'supervisor'"))
    # Two products: one with pieces in the area's warehouse, and one whose only piece the commerce journey's order holds
    # (device run 49065829736: the gate refused it at submit with nothing on her screen). The review must say so and let
    # her remove it before she slides.
    stocked = psql("select p.name from public.products p join public.stock s on s.product_id = p.id "
                   "join public.captains c on c.warehouse_id = s.warehouse_id join public.delivery_areas a on a.captain_id = c.id "
                   "where a.id = '%s' and p.active and p.app_published order by s.qty desc, p.name limit 1" % fx["area"])
    held = psql("select p.id || '|' || p.name from public.products p where p.active and p.app_published and p.name <> '%s' "
                "and naturecare_private.availability_line(p.id, 1, '%s', '%s') ->> 'state' <> 'immediate' order by p.name limit 1"
                % (stocked, fx["province"], fx["area"]))
    assert stocked, "a product with pieces in the area"
    tap("طلب جديد", exact=True, scroll=False)
    find("طلب جديد باسمكِ", timeout=30, scroll=False)
    shot("11-sale-products")
    tap("زيادة كمية %s" % stocked, exact=True, timeout=30)
    time.sleep(0.6)
    held_id, held_name = held.split("|", 1) if held else ("", "")
    if held_name:
        tap("زيادة كمية %s" % held_name, exact=True, timeout=30)
        time.sleep(0.6)
    # Her profit per piece, below the ceiling the field shows (adb types Latin digits; Arabic digits are covered by
    # apps/marketer/tests/supervisor-review-round1.test.ts).
    find("ربحي بالقطعة", timeout=20)
    field = input_by_id("sale-profit-%s" % stocked)
    assert field is not None, "the profit input (sale-profit-…) is on screen"
    label = (field.get("content-desc") or field.get("hint") or "").split("حتى")[-1]
    number = re.search(r"[0-9][0-9,]*(?:\.[0-9]+)?", label)
    ceiling = float(number.group(0).replace(",", "")) if number else 0.0
    profit_typed = 3 if ceiling >= 3 else ceiling
    type_into_id("sale-profit-%s" % stocked, ("%g" % profit_typed))
    hide_keyboard()
    shot("12-sale-quantity")
    tap("متابعة (%d)" % (2 if held_name else 1), timeout=20, scroll=False)
    province = psql("select name from public.delivery_provinces where id = '%s'" % fx["province"])
    area = psql("select name from public.delivery_areas where id = '%s'" % fx["area"])
    tap(province, exact=True, timeout=20)
    tap(area, exact=True, timeout=20)
    type_into("اسم الزبون", "Sara Device")
    type_into("رقم موبايل الزبون", "0944555666")
    type_into("العنوان", "Mazza street 5")
    hide_keyboard()
    shot("13-sale-customer")
    tap("مراجعة السعر", exact=True, timeout=20, scroll=False)
    find("يدفع الزبون", timeout=40)
    if held_name:
        # The quote says the held product cannot leave as it is: it is removed here, and the review is renewed.
        find_id("sale-availability-%s" % held_id, timeout=20)
        shot("14a-sale-availability")
        tap_id("sale-availability-remove-%s" % held_id, timeout=10)
        time.sleep(0.9)
        tap("مراجعة السعر", exact=True, timeout=20, scroll=False)
        find("يدفع الزبون", timeout=40)
    find("ربحي من هذا البيع", timeout=10)
    shot("14-sale-review")
    slide_to_send("إرسال الطلب باسمكِ")
    find("أُرسل طلبكِ", timeout=40, scroll=False)
    time.sleep(2.5)
    shot("15-sale-done")
    tap("إلى مبيعاتي", exact=True, timeout=20, scroll=False)
    find("مبيعاتي", exact=True, timeout=20, scroll=False)
    time.sleep(2)
    shot("16-my-sales")
    stop_recording()
    after = int(psql("select count(*) from public.orders where seller_role = 'supervisor'"))
    assert after == before + 1, (before, after)
    row = psql("select o.seller_role || ':' || coalesce(o.membership_id::text, 'none') from public.orders o "
               "where o.seller_role = 'supervisor' order by o.created_at desc limit 1")
    assert row == "supervisor:none", row
    # Every line of her sale: the administration's price, her profit as reviewed, no supervision and no team deputy share.
    lines = psql("select string_agg((s.marketer_price = s.admin_price)::text || ':' || (s.supervisor_auth_id is null)::text || ':' "
                 "|| coalesce(s.supervisor_net_share, 0)::numeric(12,2) || ':' || s.team_deputy_share::numeric(12,2) || ':' "
                 "|| coalesce(s.team_deputy_auth_id::text, 'none') || ':' || s.marketer_profit::numeric(12,2), '|') "
                 "from public.order_items i join public.order_price_snapshots s on s.item_id = i.id "
                 "where i.order_id = (select id from public.orders where seller_role = 'supervisor' order by created_at desc limit 1)")
    assert lines, "no line recorded"
    for line in lines.split("|"):
        same_price, no_supervisor, supervision, deputy, deputy_id, profit = line.split(":")
        assert (same_price, no_supervisor, supervision, deputy, deputy_id) == ("true", "true", "0.00", "0.00", "none"), line
        assert profit == "%.2f" % profit_typed, (line, profit_typed)
    return {"orders": after - before, "seller": "supervisor, no membership", "lines": lines}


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
    tap("فريقي", exact=True, scroll=False)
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
        note = (find_id("team-capacity-note", timeout=10).get("text") or "").translate(LATIN)
    except Exception as missing:  # a missing note is reported with the bar, after the paging
        note = "missing: %s" % missing
    if "%d بانتظار" % pending not in note:
        problems.append(("the note counts the waiting marketers", note, pending))
    shot("19-team-capacity")
    find(last, exact=True, timeout=150)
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
    tap("فريقي", exact=True, scroll=False)
    adb("shell", "input tap %d %d" % center(search_team("0944000001", "مسوّقة صفحة 01")))
    find("طلباتها الأخيرة", timeout=30)
    tap("نقلها إلى فريق آخر", exact=True, timeout=20)
    tap_id("move-فريق النقل", timeout=20)
    find("المفعّلات في الفريق الهدف", timeout=30)
    type_into_id("move-reason", "Closer to her area")
    hide_keyboard()
    shot("21-move-reason")
    tap("نقلها الآن", exact=True, timeout=20)
    find("فريقها الجديد", timeout=30)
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
    tap("الرئيسية", exact=True, scroll=False)
    found = {}
    for period in ("٧ أيام", "٣٠ يوماً"):
        tap(period, exact=True, scroll=False)
        time.sleep(2)
        count, node = figure("figure-created")
        adb("shell", "input tap %d %d" % center(node))
        find_id("orders-rule", timeout=20)
        # NC355-85: the rule counts its days as the period chip does («7 أيام», not «7 يوماً»).
        find("أُنشئت في آخر %s، دون الملغاة" % period, exact=True, timeout=5, scroll=False)
        time.sleep(1.5)
        rows = ids_on_screen("order-")
        found[period] = (count, len(rows), ("order-" + old) in rows)
        shot("23-orders-%s" % ("7" if period.startswith("٧") else "30"))
        assert len(rows) == count, (period, count, sorted(rows))
        tap("الرئيسية", exact=True, scroll=False)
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
    tap("فريقي", exact=True, scroll=False)
    adb("shell", "input tap %d %d" % center(search_team(member_phone, member_name, timeout=60)))
    find("طلباتها الأخيرة", timeout=30)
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
    tap("حسابي", exact=True, scroll=False)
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
