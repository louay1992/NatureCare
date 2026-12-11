import ast
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock


class KeyboardDismissalTest(unittest.TestCase):
    def harness(self, visibility):
        path = Path(__file__).with_name("android_journey.py")
        function = next(node for node in ast.parse(path.read_text()).body
                        if isinstance(node, ast.FunctionDef) and node.name == "hide_keyboard")
        clock = SimpleNamespace(now=0)
        def sleep(seconds):
            clock.now += seconds
        namespace = {"keyboard_shown": visibility, "adb": Mock(),
                     "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep)}
        exec(compile(ast.Module(body=[function], type_ignores=[]), str(path), "exec"), namespace)
        return namespace

    def test_hidden_keyboard_never_sends_back_to_the_screen(self):
        ui = self.harness(Mock(return_value=False))
        ui["hide_keyboard"]()
        ui["adb"].assert_not_called()

    def test_one_back_is_enough_when_the_ime_closes(self):
        ui = self.harness(Mock(side_effect=[True, False]))
        ui["hide_keyboard"]()
        self.assertEqual(ui["adb"].call_count, 1)

    def test_selection_toolbar_back_is_followed_by_ime_back_only_while_visible(self):
        ui = self.harness(lambda: ui["adb"].call_count < 2)
        ui["hide_keyboard"]()
        self.assertEqual(ui["adb"].call_count, 2)

    def test_failed_dismissal_is_bounded_and_left_to_the_strict_visibility_check(self):
        ui = self.harness(Mock(return_value=True))
        ui["hide_keyboard"]()
        self.assertEqual(ui["adb"].call_count, 2)


if __name__ == "__main__":
    unittest.main()
