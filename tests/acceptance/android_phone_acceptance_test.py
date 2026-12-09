import ast
from pathlib import Path
import re
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch
import xml.etree.ElementTree as ET

from android_phone_acceptance import AndroidPhoneAcceptance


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
        checker.ui = SimpleNamespace(hide_keyboard=Mock(), dump=Mock(side_effect=screens),
                                     nodes=lambda root: root.iter("node"), on_screen=on_screen,
                                     center=center, adb=Mock(), find=Mock(),
                                     scroll_to=Mock(side_effect=AssertionError("Generic substring search must not find the submit action")))
        checker.focus = Mock()
        return checker

    @patch("android_phone_acceptance.time.sleep")
    def test_scrolls_past_help_text_and_clipped_button_then_taps_the_exact_action(self, _sleep):
        # These inverted bounds match the observed Android hierarchy when the real button is below the fold.
        checker = self.harness([screen("[108,1757][972,1645]"), screen("[108,1512][972,1664]")])
        checker.blocked(SUBMIT, ERROR, FIELD)
        self.assertEqual(checker.ui.dump.call_count, 2)
        self.assertEqual(checker.ui.adb.call_args_list[0].args, ("shell", "input swipe 95 1450 95 600 300"))
        self.assertEqual(checker.ui.adb.call_args_list[1].args, ("shell", "input tap 540 1588"))
        checker.ui.find.assert_called_once_with(ERROR, timeout=8)
        checker.focus.assert_called_once_with(FIELD)
        checker.ui.scroll_to.assert_not_called()

    def test_only_help_text_and_a_clipped_button_fail_after_bounded_scrolling(self):
        checker = self.harness([screen("[108,1757][972,1645]") for _ in range(9)])
        with self.assertRaisesRegex(AssertionError, "No submit button found"):
            checker.blocked(SUBMIT, ERROR, FIELD)
        self.assertEqual(checker.ui.dump.call_count, 9)
        self.assertEqual(checker.ui.adb.call_count, 8)
        self.assertTrue(all("input swipe" in call.args[1] for call in checker.ui.adb.call_args_list))
        checker.ui.find.assert_not_called()
        checker.focus.assert_not_called()

    def test_disabled_button_still_requires_the_error_and_the_same_form(self):
        checker = self.harness([screen("[108,1512][972,1664]", enabled=False, clickable=False)])
        checker.blocked(SUBMIT, ERROR, FIELD)
        checker.ui.adb.assert_not_called()
        checker.ui.find.assert_called_once_with(ERROR, timeout=8)
        checker.focus.assert_called_once_with(FIELD)

    @patch("android_phone_acceptance.time.sleep")
    def test_missing_error_is_not_hidden_after_tapping_the_button(self, _sleep):
        checker = self.harness([screen("[108,1512][972,1664]")])
        checker.ui.find.side_effect = RuntimeError("expected phone error missing")
        with self.assertRaisesRegex(RuntimeError, "expected phone error missing"):
            checker.blocked(SUBMIT, ERROR, FIELD)
        checker.focus.assert_not_called()

    @patch("android_phone_acceptance.time.sleep")
    def test_leaving_the_form_is_not_counted_as_success(self, _sleep):
        checker = self.harness([screen("[108,1512][972,1664]")])
        checker.focus.side_effect = AssertionError("phone form disappeared")
        with self.assertRaisesRegex(AssertionError, "phone form disappeared"):
            checker.blocked(SUBMIT, ERROR, FIELD)


class AndroidPhonePartitionTest(unittest.TestCase):
    def setUp(self):
        # Loading the executable journey would install an APK and contact its isolated server. Compile only its
        # pure selection rule and constant step names, then use the actual decorators as the coverage inventory.
        path = Path(__file__).with_name("android_journey.py")
        self.tree = ast.parse(path.read_text())
        constants = {"INSTALL_STEP", "PHONE_STEP", "PREPARED_STEPS"}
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
        parts = {part: {name for name in self.names if selected(name, part)}
                 for part in ("all", "account", "phone", "prepared")}
        install, phone = self.policy["INSTALL_STEP"], self.policy["PHONE_STEP"]
        self.assertEqual(len(self.names), len(set(self.names)), "Every acceptance step has a unique identity")
        self.assertEqual(parts["all"], set(self.names))
        self.assertEqual(parts["phone"], {install, phone})
        self.assertEqual(parts["prepared"], set(self.policy["PREPARED_STEPS"]))
        self.assertEqual(parts["account"], parts["all"] - parts["prepared"] - {phone})
        self.assertEqual(parts["account"] & parts["phone"], {install}, "Only launch is shared between the two fresh emulators")
        self.assertEqual(parts["account"] | parts["phone"] | parts["prepared"], parts["all"])
        checkout = next(node for node in self.tree.body if isinstance(node, ast.FunctionDef)
                        and any(isinstance(call, ast.Call) and isinstance(call.func, ast.Attribute)
                                and isinstance(call.func.value, ast.Name) and call.func.value.id == "PHONE_CHECKS"
                                and call.func.attr == "checkout" for call in ast.walk(node)))
        checkout_name = eval(compile(ast.Expression(checkout.decorator_list[0].args[0]), "<checkout>", "eval"), self.policy)
        self.assertIn(checkout_name, parts["account"], "The order flow still executes its original native phone validation")

    def test_workflow_schedules_each_part_and_keeps_its_shared_apk_and_timeout(self):
        workflow = Path(__file__).resolve().parents[2] / ".github/workflows/marketer-acceptance.yml"
        text = workflow.read_text()
        actual = [part.strip() for part in re.search(r"part: \[([^]]+)\]", text).group(1).split(",")]
        self.assertEqual(actual, ["account", "phone", "prepared", "diagnostics"])
        device = text.split("\n  acceptance:\n", 1)[1]
        self.assertIn("needs: [changes, apk]", device)
        self.assertIn("timeout-minutes: 45", device)
        self.assertIn("fail-fast: false", device)
        self.assertIn("JOURNEY_PART: ${{ matrix.part }}", device)
        self.assertIn("name: marketer-acceptance-${{ matrix.part }}", device)


if __name__ == "__main__":
    unittest.main()
