import ast
from contextlib import contextmanager
from pathlib import Path
import re
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, call, patch
import xml.etree.ElementTree as ET

from android_phone_acceptance import AndroidPhoneAcceptance, FORMS


SUBMIT = "إنشاء الحساب"
ERROR = "بادئة الموبايل غير معتمدة حاليًا"
FIELD = "رقم الموبايل"


def screen(button_bounds=None, *, enabled=True, clickable=True):
    # The real registration help text contains the action's label. A same-label caption is not a button either.
    root = ET.fromstring('''<hierarchy>
      <node class="android.widget.TextView" content-desc="نؤكد رقم الموبايل قبل إنشاء الحساب" bounds="[108,500][972,600]" />
      <node class="android.widget.TextView" content-desc="إنشاء الحساب" bounds="[108,620][972,700]" />
    </hierarchy>''')
    if button_bounds:
        ET.SubElement(root, "node", {"class": "android.widget.Button", "content-desc": SUBMIT,
                                    "bounds": button_bounds, "enabled": str(enabled).lower(),
                                    "clickable": str(clickable).lower()})
    return root


def on_screen(node):
    left, top, right, bottom = map(int, re.findall(r"-?\d+", node.get("bounds")))
    return right - left >= 24 and bottom - top >= 24


def center(node):
    left, top, right, bottom = map(int, re.findall(r"-?\d+", node.get("bounds")))
    return (left + right) // 2, (top + bottom) // 2


class AndroidPhoneSubmitTest(unittest.TestCase):
    def harness(self, screens):
        checker = AndroidPhoneAcceptance("/synthetic/app.apk", "/synthetic/evidence", {})
        checker.ui = SimpleNamespace(hide_keyboard=Mock(), wait_keyboard_hidden=Mock(), dump=Mock(side_effect=screens),
                                     nodes=lambda root: root.iter("node"), on_screen=on_screen,
                                     center=center, adb=Mock(), find=Mock(),
                                     scroll_to=Mock(side_effect=AssertionError("Generic substring search must not find the submit action")))
        checker.focus = Mock()
        checker.error_on_screen = Mock()
        return checker

    @patch("android_phone_acceptance.time.sleep")
    def test_scrolls_past_help_text_and_clipped_button_then_taps_the_exact_action(self, _sleep):
        # These inverted bounds match the observed Android hierarchy when the real button is below the fold.
        checker = self.harness([screen("[108,1757][972,1645]"), screen("[108,1512][972,1664]")])
        checker.blocked(SUBMIT, ERROR, FIELD)
        self.assertEqual(checker.ui.dump.call_count, 2)
        self.assertEqual(checker.ui.adb.call_args_list[0].args, ("shell", "input swipe 95 1450 95 600 300"))
        self.assertEqual(checker.ui.adb.call_args_list[1].args, ("shell", "input tap 540 1588"))
        checker.error_on_screen.assert_called_once_with(ERROR, FIELD)
        checker.focus.assert_called_once_with(FIELD)
        checker.ui.scroll_to.assert_not_called()

    def test_only_help_text_and_a_clipped_button_fail_after_bounded_scrolling(self):
        checker = self.harness([screen("[108,1757][972,1645]") for _ in range(9)])
        with self.assertRaisesRegex(AssertionError, "No submit button found"):
            checker.blocked(SUBMIT, ERROR, FIELD)
        self.assertEqual(checker.ui.dump.call_count, 9)
        self.assertEqual(checker.ui.adb.call_count, 8)
        self.assertTrue(all("input swipe" in call.args[1] for call in checker.ui.adb.call_args_list))
        checker.error_on_screen.assert_not_called()
        checker.focus.assert_not_called()

    def test_disabled_button_still_requires_the_error_and_the_same_form(self):
        checker = self.harness([screen("[108,1512][972,1664]", enabled=False, clickable=False)])
        checker.blocked(SUBMIT, ERROR, FIELD)
        checker.ui.adb.assert_not_called()
        checker.error_on_screen.assert_called_once_with(ERROR, FIELD)
        checker.focus.assert_called_once_with(FIELD)

    @patch("android_phone_acceptance.time.sleep")
    def test_missing_error_is_not_hidden_after_tapping_the_button(self, _sleep):
        checker = self.harness([screen("[108,1512][972,1664]")])
        checker.error_on_screen.side_effect = RuntimeError("expected phone error missing")
        with self.assertRaisesRegex(RuntimeError, "expected phone error missing"):
            checker.blocked(SUBMIT, ERROR, FIELD)
        checker.focus.assert_not_called()

    @patch("android_phone_acceptance.time.sleep")
    def test_leaving_the_form_is_not_counted_as_success(self, _sleep):
        checker = self.harness([screen("[108,1512][972,1664]")])
        checker.focus.side_effect = AssertionError("phone form disappeared")
        with self.assertRaisesRegex(AssertionError, "phone form disappeared"):
            checker.blocked(SUBMIT, ERROR, FIELD)


def feedback_screen(error_bounds=None, *, phone_bounds="[144,1300][936,1438]"):
    root = ET.fromstring('<hierarchy><node class="android.widget.ScrollView" scrollable="true" bounds="[20,100][1060,1700]" /></hierarchy>')
    scroll = root[0]
    ET.SubElement(scroll, "node", {"class": "android.widget.EditText", "content-desc": FIELD, "bounds": phone_bounds})
    if error_bounds:
        ET.SubElement(scroll, "node", {"class": "android.widget.TextView", "text": ERROR, "bounds": error_bounds})
    return root


class AndroidPhoneFeedbackTest(unittest.TestCase):
    def harness(self, screens):
        checker = AndroidPhoneAcceptance("/synthetic/app.apk", "/synthetic/evidence", {})
        self.events = Mock()
        checker.ui = SimpleNamespace(hide_keyboard=self.events.hide_keyboard,
                                     wait_keyboard_hidden=self.events.wait_keyboard_hidden,
                                     dump=self.events.dump, adb=self.events.adb,
                                     nodes=lambda root: root.iter("node"), on_screen=on_screen,
                                     label=lambda node: node.get("text", "") + "|" + node.get("content-desc", ""))
        checker.ui.dump.side_effect = screens
        return checker

    def test_closes_and_confirms_ime_before_reading_the_inline_error(self):
        checker = self.harness([feedback_screen("[144,1460][936,1530]")])
        checker.error_on_screen(ERROR, FIELD)
        self.assertEqual(self.events.mock_calls[:3], [call.hide_keyboard(settle=3), call.wait_keyboard_hidden(late_open=True),
                                                         call.dump()])
        checker.ui.adb.assert_not_called()

    def test_ime_that_stays_open_is_a_failure_before_feedback_is_read(self):
        checker = self.harness([])
        checker.ui.wait_keyboard_hidden.side_effect = AssertionError("IME remained open")
        with self.assertRaisesRegex(AssertionError, "IME remained open"):
            checker.error_on_screen(ERROR, FIELD)
        checker.ui.dump.assert_not_called()

    @patch("android_phone_acceptance.time.sleep")
    def test_clipped_error_is_rechecked_after_the_last_bounded_content_swipe(self, _sleep):
        checker = self.harness([feedback_screen("[144,1740][936,1700]") for _ in range(3)]
                               + [feedback_screen("[144,1460][936,1530]")])
        checker.error_on_screen(ERROR, FIELD)
        self.assertEqual(checker.ui.dump.call_count, 4)
        self.assertEqual(checker.ui.adb.call_count, 3)
        for swipe in checker.ui.adb.call_args_list:
            self.assertEqual(swipe.args, ("shell", "input swipe 540 1620 540 1020 300"))

    @patch("android_phone_acceptance.time.sleep")
    def test_missing_error_still_fails_with_the_same_message(self, _sleep):
        checker = self.harness([feedback_screen() for _ in range(4)])
        with self.assertRaisesRegex(RuntimeError, "not found on screen: " + ERROR):
            checker.error_on_screen(ERROR, FIELD)
        checker.ui.adb.assert_not_called()

    @patch("android_phone_acceptance.time.sleep")
    def test_reveals_the_phone_when_its_error_is_visible_but_the_field_is_clipped_above(self, _sleep):
        checker = self.harness([feedback_screen("[144,130][936,200]", phone_bounds="[144,80][936,100]"),
                                feedback_screen("[144,1460][936,1530]")])
        checker.error_on_screen(ERROR, FIELD)
        checker.ui.adb.assert_called_once_with("shell", "input swipe 540 180 540 780 300", check=False)


class AndroidPhoneEvidenceTest(unittest.TestCase):
    def harness(self, *, fail_prefix=False, fail_capture=False):
        checker = AndroidPhoneAcceptance("/synthetic/app.apk", "/synthetic/evidence", {})
        self.events, self.clips, self.pastes = [], [], []
        self.current_clip = None

        @contextmanager
        def record(name):
            self.clips.append(name)
            self.current_clip = name
            try:
                yield
            finally:
                self.current_clip = None

        def check_error(error, field):
            if fail_prefix and error == ERROR:
                raise RuntimeError("not found on screen: " + ERROR)

        def shot(name):
            self.events.append(("shot", name))
            if fail_capture and name == "FAILED-phone-before-cleanup":
                raise OSError("capture unavailable")

        checker.record = record
        checker.install = Mock()
        checker.paste = lambda field, source, expected: self.pastes.append((self.current_clip, source, expected))
        checker.copy_and_paste_back = Mock()
        checker.focus = Mock()
        checker.clipboard = Mock()
        checker.value = Mock()
        checker.blocked = Mock()
        checker.error_on_screen = Mock(side_effect=check_error)
        checker.ui = SimpleNamespace(hide_keyboard=Mock(), wait_keyboard_hidden=Mock(), type_into=Mock(),
                                     launch=lambda: self.events.append(("launch", None)), adb=Mock(), tap=Mock(), find=Mock(),
                                     shot=shot, dump=lambda: self.events.append(("dump", None)) or ET.fromstring("<hierarchy/>"),
                                     nodes=lambda root: root.iter("node"), label=lambda node: node.get("text", ""))
        return checker

    def test_preserves_every_phone_case_and_records_prefixes_separately(self):
        checker = self.harness()
        result = checker.login_and_registration()
        self.assertEqual(self.clips, ["phone-login-clipboard", "phone-login-validation", "phone-login-validation-form",
                                      "phone-middle-edit", "phone-registration-clipboard", "phone-registration-prefixes"])
        self.assertEqual([(source, expected) for clip, source, expected in self.pastes if clip == "phone-login-clipboard"], list(FORMS))
        self.assertEqual([source for clip, source, _ in self.pastes if clip.startswith("phone-login-validation")],
                         ["094123456", "09412345678", "+964941234567", "09412a34567", "7654321490", "0941234567+"])
        self.assertEqual([(source, expected) for clip, source, expected in self.pastes if clip == "phone-registration-clipboard"], list(FORMS[:4]))
        self.assertEqual([(source, expected) for clip, source, expected in self.pastes if clip == "phone-registration-prefixes"],
                         [("0971234567", "0971234567"), ("٠٩٠١٢٣٤٥٦٧", "0901234567")])
        checker.value.assert_has_calls([call(FIELD, "0941834567"), call(FIELD, "09418934567")])
        self.assertEqual((result["login_forms"], result["registration_forms"], result["invalid_inputs"]), (6, 4, 6))
        checker.error_on_screen.assert_any_call(ERROR, FIELD)
        checker.blocked.assert_any_call(SUBMIT, ERROR, FIELD)

    def test_each_block_alone_runs_only_its_cases_and_returns_to_sign_in(self):
        expected = {
            ("login",): (["phone-login-clipboard"], 6, 0, 0),
            ("validation-length",): (["phone-login-validation"], 0, 3, 0),
            ("validation-form",): (["phone-login-validation-form"], 0, 3, 0),
            ("registration",): (["phone-middle-edit", "phone-registration-clipboard", "phone-registration-prefixes"], 0, 0, 4),
        }
        seen = []
        for blocks, (clips, login, invalid, registration) in expected.items():
            checker = self.harness()
            self.clips, self.pastes, self.events = [], [], []
            result = checker.login_and_registration(blocks)
            self.assertEqual(self.clips, clips, blocks)
            self.assertEqual((result["login_forms"], result["invalid_inputs"], result["registration_forms"]),
                             (login, invalid, registration), blocks)
            self.assertEqual(result["phone_blocks"], list(blocks))
            self.assertEqual(self.events[-1], ("launch", None), "Every block ends by returning to sign-in")
            checker.ui.find.assert_called_with("تسجيل الدخول")
            seen += self.pastes
        checker = self.harness()
        self.clips, self.pastes, self.events = [], [], []
        checker.login_and_registration()
        self.assertEqual(seen, self.pastes, "The four blocks together paste exactly what the whole journey pastes")

    def test_unknown_or_empty_block_is_refused_before_touching_the_device(self):
        for blocks in (("phone",), ()):
            checker = self.harness()
            with self.assertRaises(AssertionError):
                checker.login_and_registration(blocks)
            checker.install.assert_not_called()

    def test_failed_prefix_captures_fresh_screen_before_sign_in_cleanup(self):
        checker = self.harness(fail_prefix=True)
        with self.assertRaisesRegex(RuntimeError, "not found on screen: " + ERROR):
            checker.login_and_registration()
        self.assertEqual(self.events[-3:], [("dump", None), ("shot", "FAILED-phone-before-cleanup"), ("launch", None)])
        checker.ui.adb.assert_called_with("shell", "input keyevent KEYCODE_BACK")
        self.assertNotIn(("phone-registration-prefixes", "٠٩٠١٢٣٤٥٦٧", "0901234567"), self.pastes)

    def test_capture_failure_does_not_replace_the_original_phone_failure(self):
        checker = self.harness(fail_prefix=True, fail_capture=True)
        with self.assertRaisesRegex(RuntimeError, "not found on screen: " + ERROR) as failure:
            checker.login_and_registration()
        self.assertIn("Phone failure evidence capture failed: OSError", failure.exception.__notes__)


class AndroidPhonePartitionTest(unittest.TestCase):
    def setUp(self):
        # Loading the executable journey would install an APK and contact its isolated server. Compile only its
        # pure selection rule and constant step names, then use the actual decorators as the coverage inventory.
        path = Path(__file__).with_name("android_journey.py")
        self.tree = ast.parse(path.read_text())
        constants = {"INSTALL_STEP", "PHONE_STEPS", "PHONE_PARTS", "PREPARED_STEPS", "WHEEL_STEP", "MONTHLY_STEP", "PRIZES_STEP",
                     "CATALOGUE_PARTS", "CATALOGUE_STEPS"}
        pure = [node for node in self.tree.body
                if isinstance(node, ast.Assign) and any(isinstance(t, ast.Name) and t.id in constants for t in node.targets)
                or isinstance(node, ast.FunctionDef) and node.name == "should_run_step"]
        self.policy = {}
        exec(compile(ast.Module(body=pure, type_ignores=[]), str(path), "exec"), self.policy)
        self.names = [eval(compile(ast.Expression(decorator.args[0]), str(path), "eval"), self.policy)
                      for node in self.tree.body if isinstance(node, ast.FunctionDef)
                      for decorator in node.decorator_list
                      if isinstance(decorator, ast.Call) and isinstance(decorator.func, ast.Name) and decorator.func.id == "step"]

    def test_phone_is_independent_without_dropping_or_repeating_account_scenarios(self):
        selected = self.policy["should_run_step"]
        phone_parts = self.policy["PHONE_PARTS"]
        catalogue_parts = self.policy["CATALOGUE_PARTS"]
        parts = {part: {name for name in self.names if selected(name, part)}
                 for part in ("all", "account", "phone", "prepared", "wheel", "monthly", "prizes", "prizes-products", "prizes-coupons", "catalogue-5200")
                 + phone_parts + catalogue_parts}
        install, phones = self.policy["INSTALL_STEP"], set(self.policy["PHONE_STEPS"])
        catalogue = set(self.policy["CATALOGUE_STEPS"])
        self.assertEqual(len(self.names), len(set(self.names)), "Every acceptance step has a unique identity")
        self.assertTrue(catalogue <= set(self.names), "Every catalogue step is a real journey step")
        # The catalogue steps need the 5,200-product seed and the call record the workflow adds for their parts only.
        self.assertEqual(parts["all"], set(self.names) - catalogue)
        self.assertEqual(parts["catalogue-5200"], {install} | catalogue)
        steps = self.policy["CATALOGUE_STEPS"]
        self.assertEqual(len(catalogue_parts), 2 * len(steps), "every catalogue step runs on the normal and the weak emulator")
        for index, part in enumerate(catalogue_parts):
            name = steps[index % len(steps)]
            self.assertEqual(parts[part], {install, name}, part + " runs launch and its own catalogue step only")
            self.assertEqual(part.endswith("-low"), index >= len(steps), part + ": the weak-phone parts come after the normal ones")
        self.assertTrue(phones <= set(self.names), "Every phone block is a real journey step")
        self.assertEqual(parts["phone"], {install} | phones)
        for part, name in zip(phone_parts, self.policy["PHONE_STEPS"]):
            self.assertEqual(parts[part], {install, name}, part + " runs launch and its own phone block only")
        self.assertEqual(set().union(*(parts[p] for p in phone_parts)), parts["phone"], "The phone parts together cover it")
        self.assertEqual(parts["prepared"], set(self.policy["PREPARED_STEPS"]))
        self.assertEqual(parts["account"], parts["all"] - parts["prepared"] - phones - {self.policy["WHEEL_STEP"], self.policy["MONTHLY_STEP"],self.policy["PRIZES_STEP"]})
        self.assertEqual(parts["wheel"], {install, self.policy["PREPARED_STEPS"][0], self.policy["WHEEL_STEP"]})
        self.assertEqual(parts["prizes-products"],parts["prizes"])
        self.assertEqual(parts["prizes-coupons"],parts["prizes"])
        self.assertEqual(parts["prizes"], {install,self.policy["PREPARED_STEPS"][0],self.policy["PRIZES_STEP"]})
        self.assertEqual(parts["monthly"], {install, self.policy["PREPARED_STEPS"][0], self.policy["MONTHLY_STEP"]})
        self.assertEqual(parts["account"] & parts["phone"], {install}, "Only launch is shared between the two fresh emulators")
        self.assertEqual(parts["account"] | parts["phone"] | parts["prepared"] | parts["wheel"] | parts["monthly"] | parts["prizes"], parts["all"])
        checkout = next(node for node in self.tree.body if isinstance(node, ast.FunctionDef)
                        and any(isinstance(call, ast.Call) and isinstance(call.func, ast.Attribute)
                                and isinstance(call.func.value, ast.Name) and call.func.value.id == "PHONE_CHECKS"
                                and call.func.attr == "checkout" for call in ast.walk(node)))
        checkout_name = eval(compile(ast.Expression(checkout.decorator_list[0].args[0]), "<checkout>", "eval"), self.policy)
        self.assertIn(checkout_name, parts["account"], "The order flow still executes its original native phone validation")

    def test_workflow_schedules_each_part_and_keeps_its_shared_apk_and_timeout(self):
        workflow = Path(__file__).resolve().parents[2] / ".github/workflows/marketer-acceptance.yml"
        text = workflow.read_text()
        jobs = re.split(r"\n  (?=[a-z-]+:\n)", text.split("\njobs:\n", 1)[1])
        job = lambda name: next(block for block in jobs if block.startswith(name + ":\n"))
        parts = lambda block: [part.strip() for part in re.search(r"part: \[([^]]+)\]", block).group(1).split(",")]
        device = job("acceptance")
        self.assertEqual(parts(device), ["account", *self.policy["PHONE_PARTS"], "prepared", "diagnostics", "wheel", "monthly", "prizes-products", "prizes-coupons"])
        # The catalogue parts are their own job, so the nightly run on main leaves them out (a matrix entry cannot carry
        # an if); they run on pull requests and manual runs with the same APK, emulator, timeout and artifacts.
        catalogue = job("catalogue")
        self.assertEqual(parts(catalogue), list(self.policy["CATALOGUE_PARTS"]))
        self.assertIn("github.event_name != 'schedule'", catalogue.split("\n    name:", 1)[0])
        self.assertNotIn("schedule", device.split("\n    name:", 1)[0], "the nightly run keeps every other device part")
        for block in (device, catalogue):
            self.assertIn("needs: [changes, apk]", block)
            self.assertIn("timeout-minutes: 45", block)
            self.assertIn("fail-fast: false", block)
            self.assertIn("JOURNEY_PART: ${{ matrix.part }}", block)
            self.assertIn("name: marketer-acceptance-${{ matrix.part }}", block)
        self.assertIn("catalogue_5200_seed.sql", catalogue)
        self.assertNotIn("catalogue_5200", device)


if __name__ == "__main__":
    unittest.main()
