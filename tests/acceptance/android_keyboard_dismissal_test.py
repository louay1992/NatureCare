import ast
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock
import xml.etree.ElementTree as ET


class KeyboardDismissalTest(unittest.TestCase):
    def harness(self, visibility):
        path = Path(__file__).with_name("android_journey.py")
        function = next(node for node in ast.parse(path.read_text()).body
                        if isinstance(node, ast.FunctionDef) and node.name == "hide_keyboard")
        clock = SimpleNamespace(now=0)
        def sleep(seconds):
            clock.now += seconds
        namespace = {"keyboard_shown": visibility, "adb": Mock(),
                     "dismiss_ime_control": Mock(),
                     "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep), "clock": clock}
        exec(compile(ast.Module(body=[function], type_ignores=[]), str(path), "exec"), namespace)
        return namespace

    def test_hidden_keyboard_never_sends_back_to_the_screen(self):
        ui = self.harness(Mock(return_value=False))
        ui["hide_keyboard"]()
        ui["adb"].assert_not_called()
        ui["dismiss_ime_control"].assert_not_called()

    def test_one_back_is_enough_when_the_ime_closes(self):
        ui = self.harness(lambda: ui["adb"].call_count == 0)
        ui["hide_keyboard"]()
        self.assertEqual(ui["adb"].call_count, 1)

    def test_validation_refocus_opens_the_ime_after_the_initial_hidden_read(self):
        ui = self.harness(lambda: ui["clock"].now >= 0.4 and ui["adb"].call_count == 0)
        ui["hide_keyboard"]()
        self.assertEqual(ui["adb"].call_count, 1)
        self.assertGreaterEqual(ui["clock"].now, 1.4)
        ui["dismiss_ime_control"].assert_not_called()

    def test_an_ime_that_reopens_during_settling_needs_another_visible_back(self):
        def visibility():
            return ui["adb"].call_count == 0 or (ui["clock"].now >= 0.6 and ui["adb"].call_count == 1)
        ui = self.harness(visibility)
        ui["hide_keyboard"]()
        self.assertEqual(ui["adb"].call_count, 2)
        self.assertGreaterEqual(ui["clock"].now, 3)

    def test_selection_toolbar_back_is_followed_by_ime_back_only_while_visible(self):
        ui = self.harness(lambda: ui["adb"].call_count < 2)
        ui["hide_keyboard"]()
        self.assertEqual(ui["adb"].call_count, 2)

    def test_failed_dismissal_is_bounded_and_left_to_the_strict_visibility_check(self):
        ui = self.harness(Mock(return_value=True))
        ui["hide_keyboard"]()
        self.assertEqual(ui["adb"].call_count, 2)
        ui["dismiss_ime_control"].assert_called_once_with()

    def test_longer_settle_catches_a_submit_ime_that_opens_after_two_seconds(self):
        # Sign-up submit: the validation's IME appeared 2.2-3.3 s after the tap (hide_keyboard starts 0.5 s after it).
        ui = self.harness(lambda: ui["clock"].now >= 2.7 and ui["adb"].call_count == 0)
        ui["hide_keyboard"](settle=3)
        self.assertEqual(ui["adb"].call_count, 1)
        ui["dismiss_ime_control"].assert_not_called()

    def test_default_settle_still_returns_without_back_before_a_late_ime(self):
        ui = self.harness(lambda: ui["clock"].now >= 2.7)
        ui["hide_keyboard"]()
        ui["adb"].assert_not_called()
        self.assertLess(ui["clock"].now, 2.7)

    def test_longer_settle_keeps_its_deadline_beyond_the_stable_window(self):
        ui = self.harness(Mock(return_value=False))
        ui["hide_keyboard"](settle=3)
        ui["adb"].assert_not_called()
        self.assertGreaterEqual(ui["clock"].now, 3)

    def wait_harness(self, visibility):
        path = Path(__file__).with_name("android_journey.py")
        function = next(node for node in ast.parse(path.read_text()).body
                        if isinstance(node, ast.FunctionDef) and node.name == "wait_keyboard_hidden")
        clock = SimpleNamespace(now=0)
        def sleep(seconds):
            clock.now += seconds
        namespace = {"keyboard_shown": visibility, "hide_keyboard": Mock(),
                     "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep), "clock": clock}
        exec(compile(ast.Module(body=[function], type_ignores=[]), str(path), "exec"), namespace)
        return namespace

    def test_strict_wait_never_dismisses_for_the_app_control(self):
        # After «إخفاء لوحة المفاتيح» the app itself must close the IME: no Back may stand in for its control.
        ui = self.wait_harness(Mock(return_value=True))
        with self.assertRaisesRegex(AssertionError, "remained open"):
            ui["wait_keyboard_hidden"]()
        ui["hide_keyboard"].assert_not_called()

    def test_strict_wait_accepts_an_ime_that_closes_by_itself(self):
        ui = self.wait_harness(lambda: ui["clock"].now < 1)
        ui["wait_keyboard_hidden"]()
        ui["hide_keyboard"].assert_not_called()

    def test_late_validation_ime_is_dismissed_once_through_hide_keyboard(self):
        ui = self.wait_harness(lambda: ui["hide_keyboard"].call_count == 0)
        ui["wait_keyboard_hidden"](late_open=True)
        ui["hide_keyboard"].assert_called_once_with()

    def test_late_open_ime_that_will_not_close_still_fails(self):
        ui = self.wait_harness(Mock(return_value=True))
        with self.assertRaisesRegex(AssertionError, "remained open"):
            ui["wait_keyboard_hidden"](late_open=True)
        ui["hide_keyboard"].assert_called_once_with()
        self.assertGreaterEqual(ui["clock"].now, 5)

    def test_late_open_hidden_keyboard_is_left_alone(self):
        ui = self.wait_harness(Mock(return_value=False))
        ui["wait_keyboard_hidden"](late_open=True)
        ui["hide_keyboard"].assert_not_called()

    def control_harness(self, shown=True, dumped=True):
        path = Path(__file__).with_name("android_journey.py")
        function = next(node for node in ast.parse(path.read_text()).body
                        if isinstance(node, ast.FunctionDef) and node.name == "dismiss_ime_control")
        xml = '<?xml version="1.0"?><displays><node package="com.android.systemui" resource-id="com.android.systemui:id/back" enabled="true" bounds="[50,2280][180,2390]" /></displays>'
        namespace = {"adb": Mock(side_effect=["", "UI hierchary dumped to: /sdcard/ime-ui.xml" if dumped else "ERROR: null root", xml, ""]),
                     "keyboard_shown": Mock(return_value=shown), "center": lambda node: (115, 2335), "ET": ET}
        exec(compile(ast.Module(body=[function], type_ignores=[]), str(path), "exec"), namespace)
        return namespace

    def test_dump_failure_does_not_reuse_an_old_keyboard_control(self):
        ui = self.control_harness(dumped=False)
        ui["dismiss_ime_control"]()
        self.assertEqual(ui["adb"].call_count, 2)

    def test_closed_ime_does_not_turn_the_system_control_into_app_navigation(self):
        ui = self.control_harness(shown=False)
        ui["dismiss_ime_control"]()
        self.assertEqual(ui["adb"].call_count, 3)

    def test_open_ime_uses_the_control_found_in_the_current_system_window(self):
        ui = self.control_harness()
        ui["dismiss_ime_control"]()
        ui["adb"].assert_called_with("shell", "input tap 115 2335")


if __name__ == "__main__":
    unittest.main()
