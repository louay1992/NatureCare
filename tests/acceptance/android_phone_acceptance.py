"""Native phone-field evidence using a real Android clipboard and key events.

Imported by android_journey.py; all data is synthetic and the server is the isolated acceptance stack.
The clipboard source is the visibly labelled test companion, NOT WhatsApp. A real WhatsApp copy/paste check
on the owner's Android device remains required before that particular acceptance claim can be made.
"""
import base64
from contextlib import contextmanager
from pathlib import Path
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

    def blocked(self, label, error, field):
        self.ui.hide_keyboard()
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
        self.ui.find(error, timeout=8)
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

    def login_and_registration(self):
        self.install()
        registration_open = False
        try:
            with self.record("phone-login-clipboard"):
                for source, expected in FORMS:
                    self.paste(PHONE, source, expected)
                self.copy_and_paste_back(PHONE, "+963941234567")
                self.ui.shot("phone-login-clean-copy")

            with self.record("phone-login-validation"):
                # Supply the other required field so it cannot hide a missing phone validation guard.
                self.ui.type_into("كلمة المرور", "synthetic-not-submitted")
                invalid = (
                    ("094123456", "ناقص"),
                    ("09412345678", "أرقامًا زائدة"),
                    ("+964941234567", "يبدأ بـ 09 أو +9639"),
                    ("09412a34567", "أحرفًا أو رموزًا غير مسموحة"),
                    ("7654321490", "راجعي ترتيب الرقم المنسوخ"),
                    ("0941234567+", "علامة + في البداية"),
                )
                for source, error in invalid:
                    self.paste(PHONE, source, source)
                    self.focus("كلمة المرور")  # actual blur, rather than invoking a validation helper
                    self.ui.find(error, timeout=8)
                    self.blocked("تسجيل الدخول", error, PHONE)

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
                self.paste(PHONE, "0971234567", "0971234567")
                self.focus("الاسم الكامل")
                self.ui.find("بادئة الموبايل غير معتمدة حاليًا", timeout=8)
                self.blocked("إنشاء الحساب", "بادئة الموبايل غير معتمدة حاليًا", PHONE)
                self.paste(PHONE, "٠٩٠١٢٣٤٥٦٧", "0901234567")
                self.focus("الاسم الكامل")
                assert not any("بادئة الموبايل غير معتمدة حاليًا" in self.ui.label(node)
                               for node in self.ui.nodes(self.ui.dump())), "The current 090 allocation must be accepted"
                self.ui.shot("phone-registration-current-prefix")
        finally:
            # Keep the existing registration/order journey independent even when an assertion above fails.
            self.ui.launch()
            if registration_open:
                self.ui.hide_keyboard()
                self.ui.adb("shell", "input keyevent KEYCODE_BACK")
            self.ui.find("تسجيل الدخول")
            self.ui.hide_keyboard()
        return {"clipboard_source": SOURCE, "login_forms": len(FORMS), "registration_forms": 4,
                "invalid_inputs": 6, "native_copy_round_trip": True, "middle_arabic_paste_caret": True,
                "current_090_prefix": True, "new_097_prefix_rejected": True,
                "arabic_ime_typing": "not performed; Unicode paste is distinct from Gboard/Samsung keyboard composition",
                "whatsapp_device_check": "not performed; requires an actual WhatsApp source on a test device"}

    def checkout(self):
        """Called while the normal journey is already on checkout's customer step; leaves its field focused."""
        self.install()
        label = "رقم موبايل الزبون"
        with self.record("phone-checkout-clipboard"):
            self.paste(label, "٠٩٤٤٠٠٠٢٢", "094400022")
            self.focus("اسم الزبون")
            self.ui.find("رقم الموبايل ناقص", timeout=8)
            self.blocked("التالي", "رقم الموبايل ناقص", label)
            self.paste(label, "+٩٦٣ ٩٤٤-٠٠٠-٢٢٢", "+963944000222")
            self.copy_and_paste_back(label, "+963944000222")
            self.paste(label, "٠٩٤٤٠٠٠٢٢٢", "0944000222")
            self.ui.shot("phone-checkout-clean")
        return {"clipboard_source": SOURCE, "arabic_local_and_international": True,
                "incomplete_blocks_next": True, "native_copy_round_trip": True}
