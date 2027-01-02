import ast
import os
from types import SimpleNamespace
import unittest
import xml.etree.ElementTree as ET

from ui_hierarchy import close_emulator_dialog, holds_typed, parse_hierarchy, resumed_activity, typed_arrives, type_in_focus

WHOLE = "<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation=\"0\"><node text=\"كل المنتجات\" bounds=\"[0,0][10,10]\" /></hierarchy>"
JOURNEYS = ("android_journey.py", "supervisor_journey.py")


def dialog(title):
    """Android's own dialog as uiautomator wrote it over the sign-in screen (run 51572579646, API 33): the whole dump."""
    return ("<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation=\"0\">"
            "<node package=\"android\" class=\"android.widget.FrameLayout\" bounds=\"[28,975][1052,1489]\">"
            "<node package=\"android\" resource-id=\"android:id/alertTitle\" text=\"%s\" bounds=\"[133,1064][947,1135]\" />"
            "<node package=\"android\" resource-id=\"android:id/aerr_close\" text=\"Close app\" clickable=\"true\" bounds=\"[70,1174][1010,1300]\" />"
            "<node package=\"android\" resource-id=\"android:id/aerr_wait\" text=\"Wait\" clickable=\"true\" bounds=\"[70,1300][1010,1426]\" />"
            "</node></hierarchy>") % title


def journey_dump(name, screens):
    """The journey's own dump() on an emulator that shows these screens one after the other, and the taps it sent."""
    path = os.path.join(os.path.dirname(__file__), name)
    with open(path, encoding="utf-8") as f:
        body = [n for n in ast.parse(f.read()).body if isinstance(n, ast.FunctionDef) and n.name == "dump"]
    left, taps = list(screens), []

    def adb(*args, check=True):
        if "uiautomator dump" in args[-1]:
            return "UI hierchary dumped to: /sdcard/ui.xml"
        if args[-1].startswith("cat "):
            return left.pop(0) if len(left) > 1 else left[0]
        if args[-1].startswith("input tap"):
            taps.append(args[-1])
        return ""

    scope = {"adb": adb, "time": SimpleNamespace(sleep=lambda seconds: None), "ET": ET, "parse_hierarchy": parse_hierarchy,
             "close_emulator_dialog": close_emulator_dialog}
    exec(compile(ast.Module(body=body, type_ignores=[]), path, "exec"), scope)
    return scope["dump"], taps


class HierarchyTest(unittest.TestCase):
    def test_a_whole_dump_is_read(self):
        self.assertEqual([n.get("text") for n in parse_hierarchy(WHOLE + "\n").iter("node")], ["كل المنتجات"])

    def test_a_dump_cut_short_anywhere_or_missing_is_taken_again(self):
        for end in range(len(WHOLE)):
            self.assertIsNone(parse_hierarchy(WHOLE[:end]))
        self.assertIsNone(parse_hierarchy(None))
        self.assertIsNone(parse_hierarchy("cat: /sdcard/ui.xml: No such file or directory"))

    def test_both_journeys_read_the_screen_through_it(self):
        for name in JOURNEYS:
            with open(os.path.join(os.path.dirname(__file__), name), encoding="utf-8") as f:
                body = f.read().split("def dump():", 1)[1].split("\ndef ", 1)[0]
            self.assertIn("root = parse_hierarchy(xml)", body, name)
            self.assertNotIn("ET.fromstring(xml", body, name)

    def test_the_emulators_own_dialog_is_closed_and_the_screen_behind_it_is_read(self):
        for name in JOURNEYS:
            for title in ("System UI isn't responding", "Pixel Launcher isn't responding"):
                with self.subTest(name, title=title):
                    dump, taps = journey_dump(name, [dialog(title), WHOLE])
                    self.assertEqual([n.get("text") for n in dump().iter("node")], ["كل المنتجات"])
                    self.assertEqual(taps, ["input tap 540 1363"])  # «Wait», never «Close app»

    def test_an_app_of_ours_that_stops_responding_is_left_for_the_journey_to_report(self):
        for name in JOURNEYS:
            for title in ("مشرفة NatureCare (قبول) isn't responding", "Process net.naturecare.marketer isn't responding", ""):
                with self.subTest(name, title=title):
                    dump, taps = journey_dump(name, [dialog(title), WHOLE])
                    self.assertIn("android:id/aerr_wait", [n.get("resource-id") for n in dump().iter("node")])
                    self.assertEqual(taps, [])

    def test_a_dialog_that_never_closes_ends_the_read_without_a_screen(self):
        for name in JOURNEYS:
            with self.subTest(name):
                dump, taps = journey_dump(name, [dialog("System UI isn't responding")])
                self.assertEqual(list(dump().iter("node")), [])
                self.assertEqual(len(taps), 3)


class TypedTextTest(unittest.TestCase):
    def test_what_a_field_holds_is_compared_with_what_was_typed(self):
        def holds(value, text, password="false", focused="true"):
            root = ET.Element("hierarchy")
            ET.SubElement(root, "node", {"class": "android.widget.EditText", "focused": focused, "text": text, "password": password})
            return holds_typed(root, value)
        for value, text in (("0944555666", "0944 555 666"), ("0944555666", "944555666"), ("ab12", "AB12"), ("25000", "25,000"), ("", "a hint")):
            self.assertTrue(holds(value, text), (value, text))
        for value, text in (("0944555666", "094455566"), ("Team Nova", ""), ("25", "the hint")):
            self.assertFalse(holds(value, text), (value, text))
        self.assertTrue(holds("secret", "••••••", "true"))
        self.assertTrue(holds("secret", "", "true"))
        self.assertFalse(holds("secret", "•••••", "true"))
        self.assertTrue(holds("25", "", focused="false"))

    def test_a_text_that_still_arrives_is_waited_for_and_one_that_stands_still_is_lost(self):
        def arrives(value, texts):
            readings, reads = iter(texts), []
            def dump():
                reads.append(next(readings, texts[-1]))
                root = ET.Element("hierarchy")
                ET.SubElement(root, "node", {"class": "android.widget.EditText", "focused": "true", "text": reads[-1]})
                return root
            return typed_arrives(dump, value, lambda seconds: None), len(reads)
        name = "Device Supervisor"
        letters = ["", "", ""] + [name[:n] for n in range(1, len(name) + 1) for _ in range(3)]
        self.assertTrue(arrives(name, letters)[0], "letter by letter, three readings each")
        self.assertEqual(arrives(name, [name]), (True, 1))
        self.assertEqual(arrives(name, ["Device Super"]), (False, 7))
        self.assertFalse(arrives(name, ["a", "b"] * 60)[0], "a text that never settles ends too")


    def typing(self, value, loses, already=""):
        """A phone that takes only loses(try) letters of what is typed; returns what the field holds and the presses."""
        phone, tries, presses = {"text": already}, [], []
        def adb(_, command, check=True):
            presses.append(command)
            if command.endswith("KEYCODE_DEL"):
                phone["text"] = phone["text"][:-1]
            elif command.startswith("input text "):
                sent = command[len("input text '"):-1].replace("%s", " ")
                phone["text"] += sent[:loses(len(tries))]
                tries.append(sent)
        def dump():
            root = ET.Element("hierarchy")
            ET.SubElement(root, "node", {"class": "android.widget.EditText", "focused": "true", "text": phone["text"]})
            return root
        type_in_focus(value, adb=adb, dump=dump, sleep=lambda seconds: None, label="name", clear=30)
        return phone["text"], tries, sum(p.endswith("KEYCODE_DEL") for p in presses)

    def test_a_text_that_stopped_in_the_middle_is_carried_on_and_not_typed_again(self):
        self.assertEqual(self.typing("Device Supervisor", lambda n: 6, already="old"),
                         ("Device Supervisor", ["Device Supervisor", " Supervisor", "visor"], 30))

    def test_a_text_that_is_not_the_start_of_the_value_is_emptied_first(self):
        text, tries, deleted = self.typing("Team Nova", lambda n: 0 if n == 0 else 99)
        self.assertEqual((text, tries, deleted), ("Team Nova", ["Team Nova"] * 2, 60))

    def test_a_field_that_takes_nothing_ends_the_step(self):
        with self.assertRaises(RuntimeError):
            self.typing("Team Nova", lambda n: 0)


class TestResumedActivity(unittest.TestCase):
    app = "mResumedActivity: ActivityRecord{acd u0 net.naturecare.marketer/.MainActivity t1}"
    other = "topResumedActivity=ActivityRecord{e28b3f u0 net.naturecare.acceptance.clipboard/.ClipboardActivity t2}"

    def test_empty_transition_then_another_package(self):
        reads = iter(["", "topResumedActivity=null", self.other])
        self.assertEqual(resumed_activity(lambda: next(reads), lambda: 0, lambda _: None), self.other)

    def test_does_not_wait_for_our_package_to_disappear(self):
        reads = iter([self.app, self.other])
        top = resumed_activity(lambda: next(reads), lambda: 0, self.fail)
        self.assertIn("net.naturecare.marketer", top)
        self.assertEqual(next(reads), self.other)

    def test_no_evidence_never_passes(self):
        now = [0]
        with self.assertRaisesRegex(RuntimeError, "No resumed activity"):
            resumed_activity(lambda: "mResumedActivity: null", lambda: sum(now), now.append)
        self.assertEqual(sum(now), 4)

    def test_transport_error_is_not_a_transition(self):
        def failed():
            raise RuntimeError("adb disconnected")
        with self.assertRaisesRegex(RuntimeError, "adb disconnected"):
            resumed_activity(failed, lambda: 0, self.fail)


if __name__ == "__main__":
    unittest.main()
