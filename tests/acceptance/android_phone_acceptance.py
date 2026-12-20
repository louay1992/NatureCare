"""Native phone-field evidence using a real Android clipboard and key events.

Imported by android_journey.py; all data is synthetic and the server is the isolated acceptance stack.
The clipboard source is the visibly labelled test companion, NOT WhatsApp. A real WhatsApp copy/paste check
on the owner's Android device remains required before that particular acceptance claim can be made.
"""
import base64
from contextlib import contextmanager
from pathlib import Path
import re
import time
from types import SimpleNamespace
from uuid import uuid4


SOURCE = "Synthetic Android ClipboardManager fixture; WhatsApp was not installed or tested"
COMPONENT = "net.naturecare.acceptance.clipboard/.ClipboardActivity"
PHONE = "رقم الموبايل"
FORMS = (
    ("0941234567", "0941234567"),
    ("٠٩٤١٢٣٤٥٦٧", "0941234567"),
    ("+963 941-234-567", "+963941234567"),
    ("+٩٦٣ ٩٤١-٢٣٤-٥٦٧", "+963941234567"),
    ("٠9٤12٣٤5٦7", "0941234567"),
    ("\u200f\u2066+٩٦٣\u00a0٩٤١‑٢٣٤‑٥٦٧\u2069\u200e", "+963941234567"),
)
INVALID = (
    ("094123456", "ناقص"),
    ("09412345678", "أرقامًا زائدة"),
    ("+964941234567", "يبدأ بـ 09 أو +9639"),
    ("09412a34567", "أحرفًا أو رموزًا غير مسموحة"),
    ("7654321490", "راجعي ترتيب الرقم المنسوخ"),
    ("0941234567+", "علامة + في البداية"),
)
# The sign-in screen's blocks, in their original order. «registration» also holds the middle-caret edit on sign-in.
PHONE_BLOCKS = ("login", "validation-length", "validation-form", "registration")


class AndroidPhoneAcceptance:
    def __init__(self, apk, output, ui):
        # Reuse the journey's observed accessibility labels, keyboard geometry and recorder.
        # Passing the functions explicitly through its namespace avoids importing the executable journey twice.
        self.ui = SimpleNamespace(**ui)
        self.output = Path(output)
        self.companion = Path(apk).with_name("NatureCare-Clipboard-Test.apk")
        self.installed = False

    def install(self):
        if self.installed:
            return
        assert self.ui.adb("shell", "getprop", "ro.kernel.qemu").strip() == "1", \
            "Phone clipboard acceptance is restricted to a disposable Android emulator"
        assert self.companion.is_file(), "The acceptance APK artifact must include the test-only clipboard companion"
        self.ui.adb("install", "-r", str(self.companion))
        self.installed = True

    @contextmanager
    def record(self, name):
        self.ui.start_recording(name)
        try:
            yield
        finally:
            self.ui.stop_recording()
        video = self.output / (name + ".mp4")
        assert video.is_file() and video.stat().st_size > 1024, "Missing native Android evidence: " + video.name

    def clipboard(self, mode, text=None):
        """Use a foreground Activity, required by Android clipboard access restrictions."""
        request = uuid4().hex
        prefix = "clipboard_result:" + request + ":"
        error_prefix = "clipboard_error:" + request + ":"
        command = ["shell", "am", "start", "-W", "-n", COMPONENT, "--es", "mode", mode,
                   "--es", "request", request]
        if text is not None:
            command += ["--es", "payload", base64.b64encode(text.encode("utf-8")).decode("ascii")]
        self.ui.adb(*command)
        deadline = time.time() + 10
        while time.time() < deadline:
            for node in self.ui.nodes(self.ui.dump()):
                description = node.get("content-desc") or ""
                if description.startswith(error_prefix):
                    raise AssertionError(description)
                if description.startswith(prefix):
                    # A resumed companion can still expose its previous frame before onNewIntent/focus runs.
                    # Only this request's result is evidence, particularly when reading a newly copied value.
                    actual = base64.b64decode(description[len(prefix):], validate=True).decode("utf-8")
                    if mode == "write":
                        assert actual == text, "The Android clipboard did not retain the exact synthetic source text"
                    return actual
            time.sleep(0.25)
        raise AssertionError("The foreground clipboard companion did not report a result")

    def focus(self, label):
        for _ in range(3):
            # Registration's action can be below the fold. Restore its upper fields after checking that action.
            visible = any(node.get("class") == "android.widget.EditText" and self.ui.on_screen(node)
                          and label in (node.get("content-desc"), node.get("hint"))
                          for node in self.ui.nodes(self.ui.dump()))
            if not visible:
                self.ui.hide_keyboard()
                self.ui.adb("shell", "input swipe 95 600 95 1500 350")
                self.ui.adb("shell", "input swipe 95 600 95 1500 350")
            target = self.ui.find_input(label)
            if self.ui.under_keyboard(target):
                self.ui.hide_keyboard()
                target = self.ui.find_input(label)
            self.ui.adb("shell", "input tap %d %d" % self.ui.center(target))
            time.sleep(0.25)
            focused = self.ui.find_input(label)
            if focused.get("focused") == "true":
                return
        raise AssertionError("Phone test did not focus the intended field: " + label)

    def select_all(self):
        # Android 15's native hardware shortcut: Ctrl+A. This exercises the real EditText selection.
        self.ui.adb("shell", "input keycombination 113 29")

    def value(self, label, expected):
        deadline = time.time() + 6
        while time.time() < deadline:
            actual = self.ui.find_input(label).get("text", "")
            if actual == expected:
                return
            time.sleep(0.2)
        raise AssertionError("Unexpected phone value: " + repr(actual) + "; expected " + repr(expected))

    def paste(self, label, source, expected):
        self.clipboard("write", source)
        self.ui.launch()
        self.focus(label)
        self.select_all()
        self.ui.adb("shell", "input keyevent KEYCODE_PASTE")
        self.value(label, expected)

    def error_on_screen(self, error, field):
        # Blur/submit can open a different IME and leave the phone's caption below it. Close the real window
        # before inspecting feedback; reveal clipped content inside its observed ScrollView, not the keyboard.
        # A submit's validation focuses the first invalid field asynchronously, and its IME appeared 2.2-3.3 s after
        # the tap on CI: wait 3 s of hidden reads, and dismiss a window that still opens after them (never while hidden).
        self.ui.hide_keyboard(settle=3)
        self.ui.wait_keyboard_hidden(late_open=True)
        for attempt in range(4):
            root = self.ui.dump()
            nodes = list(self.ui.nodes(root))
            phone = next((n for n in nodes if n.get("class") == "android.widget.EditText"
                          and field in (n.get("content-desc"), n.get("hint"))), None)
            message = next((n for n in nodes if error in self.ui.label(n)), None)
            parents = {child: parent for parent in root.iter() for child in parent}
            scroll = parents.get(phone) if phone is not None else None
            while scroll is not None and scroll.get("class") != "android.widget.ScrollView":
                scroll = parents.get(scroll)
            if phone is not None and message is not None and self.ui.on_screen(phone) and self.ui.on_screen(message):
                return
            if attempt < 3 and scroll is not None and scroll.get("scrollable") == "true":
                left, top, right, bottom = map(int, re.findall(r"-?\d+", scroll.get("bounds")))
                target = phone if not self.ui.on_screen(phone) else message if message is not None else phone
                _, target_top, _, target_bottom = map(int, re.findall(r"-?\d+", target.get("bounds")))
                if right - left > 40 and bottom - top > 40:
                    inset = min(80, max(8, (bottom - top) // 10))
                    x = (left + right) // 2
                    if target_top < top + 4:
                        start, end = top + inset, min(bottom - inset, top + inset + 600)
                    elif target_bottom > bottom - 120 or target_bottom <= target_top:
                        start, end = bottom - inset, max(top + inset, bottom - inset - 600)
                    else:
                        start = end = 0  # The field has room: a missing error must not count as success.
                    if start != end:
                        self.ui.adb("shell", f"input swipe {x} {start} {x} {end} 300", check=False)
            if attempt < 3:
                time.sleep(0.4)
        raise RuntimeError("not found on screen: " + error)

    def blocked(self, label, error, field):
        self.ui.hide_keyboard()
        self.ui.wait_keyboard_hidden()
        target = None
        # The registration help text also contains "إنشاء الحساب". Generic substring scrolling can stop at
        # that banner while the actual button is clipped below the fold. Look for the exact action at every
        # scroll position, including after the final bounded swipe; captions and off-screen controls do not count.
        for attempt in range(9):
            candidates = [node for node in self.ui.nodes(self.ui.dump())
                          if node.get("content-desc") == label and self.ui.on_screen(node)
                          and (node.get("class") == "android.widget.Button" or node.get("clickable") == "true")]
            if candidates:
                target = candidates[0]
                break
            if attempt < 8:
                self.ui.adb("shell", "input swipe 95 1450 95 600 300", check=False)
        assert target is not None, "No submit button found: " + label
        # Auth deliberately leaves its action usable so tapping reveals inline guidance. A handler-level guard
        # is valid too: tap it and require the same form plus its specific phone error, not a network/login error.
        if target.get("enabled") != "false":
            self.ui.adb("shell", "input tap %d %d" % self.ui.center(target))
            time.sleep(0.5)
        self.error_on_screen(error, field)
        self.focus(field)

    def copy_and_paste_back(self, label, expected):
        self.focus(label)
        self.select_all()
        self.ui.adb("shell", "input keyevent KEYCODE_COPY")
        actual = self.clipboard("read")
        assert actual == expected and actual.isascii(), "Native full copy must contain only the clean visible number"
        self.ui.launch()
        self.focus(label)
        self.select_all()
        self.ui.adb("shell", "input keyevent KEYCODE_DEL")
        self.ui.adb("shell", "input keyevent KEYCODE_PASTE")
        self.value(label, expected)

    def login_and_registration(self, blocks=PHONE_BLOCKS):
        """Runs the chosen phone blocks in their original order; each starts and ends on the sign-in screen.

        CI runs each block on its own emulator (owner's split-checks rule: about eight minutes a job); the whole
        phone journey took 29 minutes in one job on run 48789312432. Every case still runs in exactly one block.
        """
        unknown = set(blocks) - set(PHONE_BLOCKS)
        assert blocks and not unknown, "Unknown phone blocks: " + repr(sorted(unknown))
        self.install()
        registration_open = False
        invalid_run = 0
        try:
            if "login" in blocks:
                self.start_timer("login")
                with self.record("phone-login-clipboard"):
                    for source, expected in FORMS:
                        self.paste(PHONE, source, expected)
                    self.copy_and_paste_back(PHONE, "+963941234567")
                    self.ui.shot("phone-login-clean-copy")

            for block, clip, cases in (("validation-length", "phone-login-validation", INVALID[:3]),
                                       ("validation-form", "phone-login-validation-form", INVALID[3:])):
                if block not in blocks:
                    continue
                self.start_timer(block)
                with self.record(clip):
                    # Supply the other required field so it cannot hide a missing phone validation guard.
                    self.ui.type_into("كلمة المرور", "synthetic-not-submitted")
                    for source, error in cases:
                        self.paste(PHONE, source, source)
                        self.focus("كلمة المرور")  # actual blur, rather than invoking a validation helper
                        self.error_on_screen(error, PHONE)
                        self.blocked("تسجيل الدخول", error, PHONE)
                        invalid_run += 1

            if "registration" not in blocks:
                return self.facts(blocks, invalid_run)
            self.start_timer("registration")
            with self.record("phone-middle-edit"):
                self.paste(PHONE, "0941234567", "0941234567")
                # Put an Arabic digit in the real clipboard before moving the native caret into the middle.
                self.clipboard("write", "٨")
                self.ui.launch()
                self.focus(PHONE)
                self.ui.adb("shell", "input keyevent KEYCODE_MOVE_HOME")
                for _ in range(4):
                    self.ui.adb("shell", "input keyevent KEYCODE_DPAD_RIGHT")
                self.ui.adb("shell", "input keyevent KEYCODE_FORWARD_DEL")
                self.ui.adb("shell", "input keyevent KEYCODE_PASTE")
                self.value(PHONE, "0941834567")
                self.ui.adb("shell", "input text 9")
                self.value(PHONE, "09418934567")  # proves normalization did not move the caret to the end
                self.ui.shot("phone-middle-edit")
                self.paste(PHONE, "0941234567", "0941234567")

            self.ui.hide_keyboard()
            self.ui.tap("مسوّقة جديدة؟ أنشئي حسابًا")
            registration_open = True
            self.ui.find("إنشاء حساب مسوّقة")
            with self.record("phone-registration-clipboard"):
                for source, expected in FORMS[:4]:
                    self.paste(PHONE, source, expected)
            # The four clipboard forms can consume Android screenrecord's 175-second limit by themselves.
            # Keep both prefix assertions in their own real recording instead of losing the failure frame.
            with self.record("phone-registration-prefixes"):
                self.paste(PHONE, "0971234567", "0971234567")
                self.focus("الاسم الكامل")
                self.error_on_screen("بادئة الموبايل غير معتمدة حاليًا", PHONE)
                self.blocked("إنشاء الحساب", "بادئة الموبايل غير معتمدة حاليًا", PHONE)
                self.paste(PHONE, "٠٩٠١٢٣٤٥٦٧", "0901234567")
                self.focus("الاسم الكامل")
                self.ui.hide_keyboard()
                self.ui.wait_keyboard_hidden()
                assert not any("بادئة الموبايل غير معتمدة حاليًا" in self.ui.label(node)
                               for node in self.ui.nodes(self.ui.dump())), "The current 090 allocation must be accepted"
                self.ui.shot("phone-registration-current-prefix")
        except Exception as error:
            # The outer journey's FAILED shot is taken after this method's finally restores sign-in. Preserve
            # a fresh hierarchy and screenshot on the actual failing form before that cleanup changes it.
            try:
                self.ui.dump()
                self.ui.shot("FAILED-phone-before-cleanup")
            except Exception as capture_error:
                error.add_note("Phone failure evidence capture failed: " + type(capture_error).__name__)
            raise
        finally:
            # Keep the existing registration/order journey independent even when an assertion above fails.
            self.ui.launch()
            if registration_open:
                self.ui.hide_keyboard()
                self.ui.adb("shell", "input keyevent KEYCODE_BACK")
            self.ui.find("تسجيل الدخول")
            self.ui.hide_keyboard()
            self.stop_timer()
        return self.facts(blocks, invalid_run)

    def facts(self, blocks, invalid_run):
        login, registration = "login" in blocks, "registration" in blocks
        facts = {"clipboard_source": SOURCE, "phone_blocks": list(b for b in PHONE_BLOCKS if b in blocks),
                 "login_forms": len(FORMS) if login else 0, "registration_forms": 4 if registration else 0,
                 "invalid_inputs": invalid_run, "native_copy_round_trip": login,
                 "middle_arabic_paste_caret": registration, "current_090_prefix": registration,
                 "new_097_prefix_rejected": registration,
                 "arabic_ime_typing": "not performed; Unicode paste is distinct from Gboard/Samsung keyboard composition",
                 "whatsapp_device_check": "not performed; requires an actual WhatsApp source on a test device"}
        return facts

    def start_timer(self, block):
        # Each block's duration in the job log, so the next split is made from measurements, not guesses.
        self.stop_timer()
        self._timer = (block, time.time())

    def stop_timer(self):
        timer = getattr(self, "_timer", None)
        self._timer = None
        if timer:
            print("phone block %s: %.0f s" % (timer[0], time.time() - timer[1]), flush=True)

    def checkout(self):
        """Called while the normal journey is already on checkout's customer step; leaves its field focused."""
        self.install()
        label = "رقم موبايل الزبون"
        with self.record("phone-checkout-clipboard"):
            self.paste(label, "٠٩٤٤٠٠٠٢٢", "094400022")
            self.focus("اسم الزبون")
            self.error_on_screen("رقم الموبايل ناقص", label)
            self.blocked("التالي", "رقم الموبايل ناقص", label)
            self.paste(label, "+٩٦٣ ٩٤٤-٠٠٠-٢٢٢", "+963944000222")
            self.copy_and_paste_back(label, "+963944000222")
            self.paste(label, "٠٩٤٤٠٠٠٢٢٢", "0944000222")
            self.ui.shot("phone-checkout-clean")
        return {"clipboard_source": SOURCE, "arabic_local_and_international": True,
                "incomplete_blocks_next": True, "native_copy_round_trip": True}
