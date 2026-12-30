"""NC355-23: the supervisor journey types her profit per piece into the right field and reads it back.

The shared product page uses profit-input. Read the amount back from the actual field, even when the amount
preference removes its ceiling from the accessibility hint.
"""
import ast
from decimal import Decimal
import json
import re
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock
import xml.etree.ElementTree as ET
from ui_hierarchy import type_in_focus, typed_arrives

LABEL = "ربحك لكل قطعة (ل.س)"


def load(path, body, namespace):
    """Runs the chosen journey functions in namespace, with page_swipe (and bounds) when one of them swipes the page.

    NC355-128: since d3d0c295 the page swipes in find, type_into_id and the rest go through page_swipe, which reads the
    screen for inputs, so a harness that loads them also needs it, with the same dump and adb it already fakes."""
    tree = ast.parse(path.read_text()).body
    have = {n.name for n in body if isinstance(n, ast.FunctionDef)}
    swipes = any(isinstance(c, ast.Call) and getattr(c.func, "id", None) == "page_swipe" for n in body for c in ast.walk(n))
    if swipes and "page_swipe" not in have:
        body = body + [n for n in tree if isinstance(n, ast.FunctionDef) and n.name == "page_swipe"]
        if "bounds" not in have and "bounds" not in namespace:
            body = body + [n for n in tree if isinstance(n, ast.FunctionDef) and n.name == "bounds"]
        namespace.setdefault("re", re)
    namespace.setdefault("typed_arrives", typed_arrives)
    namespace.setdefault("type_in_focus", type_in_focus)
    exec(compile(ast.Module(body=body, type_ignores=[]), str(path), "exec"), namespace)


class Phone:
    """One EditText on screen; a tap focuses it, DEL clears it, `input text` types into it when focused."""

    def __init__(self, sticks=True, rid="profit-input", label=LABEL, text="25000"):
        self.focused = False
        self.text = text
        self.sticks = sticks
        self.rid = rid
        self.label = label

    def dump(self):
        root = ET.Element("hierarchy")
        ET.SubElement(root, "node", {
            "class": "android.widget.EditText", "resource-id": "com.naturecare.supervisor:id/" + self.rid,
            "content-desc": self.label, "text": self.text, "focused": "true" if self.focused else "false",
            "bounds": "[100,900][980,1000]"})
        return root

    def adb(self, *args, check=True):
        command = args[-1]
        if command.startswith("input tap"):
            self.focused = True
        elif command == "input keyevent KEYCODE_DEL" and self.focused:
            self.text = self.text[:-1]
        elif command.startswith("input text '") and self.focused and self.sticks:
            self.text += command[len("input text '"):-1].replace("%s", " ")  # adb types %s as a space


class ProfitInputTest(unittest.TestCase):
    def harness(self, phone):
        path = Path(__file__).with_name("supervisor_journey.py")
        wanted = {"focused_input", "type_into", "input_by_id", "type_into_id", "find", "find_id"}
        body = [node for node in ast.parse(path.read_text()).body if isinstance(node, ast.FunctionDef) and node.name in wanted]
        clock = SimpleNamespace(now=0)

        def sleep(seconds):
            clock.now += seconds
        namespace = {"dump": phone.dump, "adb": phone.adb, "hide_keyboard": Mock(), "on_screen": lambda n: True,
                     "center": lambda n: (540, 950), "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep)}
        load(path, body, namespace)
        return namespace

    def test_assignment_code_recovers_a_dropped_final_key_but_rejects_persistent_truncation(self):
        for persistent in (True, False):
            phone = Phone(rid="register-assignment-code", label="كود مديرة المبيعات", text="")
            original = phone.adb
            attempts = []
            def adb(*args, check=True):
                original(*args, check=check)
                if args[-1].startswith("input text "):
                    attempts.append(args[-1])
                    if persistent or len(attempts) == 1:
                        phone.text = phone.text[:-1]
            phone.adb = adb
            fill = self.harness(phone)["type_into_id"]
            if persistent:
                with self.assertRaises(RuntimeError):
                    fill(phone.rid, "ncacc001")
            else:
                fill(phone.rid, "ncacc001")
                self.assertEqual(phone.text, "ncacc001")
            self.assertEqual(len(attempts), 2)

    def test_a_label_helper_types_again_what_did_not_arrive(self):
        for lost in (1, 9):
            phone, sent = Phone(text=""), []

            def adb(*args, check=True, phone=phone, sent=sent, lost=lost, original=phone.adb):
                if args[-1].startswith("input text "):
                    sent.append(args[-1])
                    if len(sent) <= lost:
                        return
                original(*args, check=check)
            phone.adb = adb
            fill = self.harness(phone)["type_into"]
            if lost == 1:
                fill(LABEL, "25")
                self.assertEqual((phone.text, len(sent)), ("25", 2))
            else:
                with self.assertRaises(RuntimeError):
                    fill(LABEL, "25")
                self.assertEqual(len(sent), 5)

    def test_a_label_prefix_never_reaches_the_field(self):
        # The step before the fix: an exact label helper given only the start of the label.
        phone = Phone()
        with self.assertRaises(RuntimeError):
            self.harness(phone)["type_into"]("ربحك لكل قطعة", "3")
        self.assertEqual(phone.text, "25000", "nothing was typed")

    def test_the_field_is_found_by_its_id_and_holds_the_typed_profit(self):
        phone = Phone()
        self.harness(phone)["type_into_id"]("profit-input", "3")
        self.assertTrue(phone.focused)
        self.assertEqual(phone.text, "3")

    def test_a_value_that_did_not_stick_stops_the_journey(self):
        phone = Phone(sticks=False)
        with self.assertRaises(RuntimeError) as raised:
            self.harness(phone)["type_into_id"]("profit-input", "3")
        self.assertIn("holds", str(raised.exception))

    def test_the_reward_message_with_its_counter_is_typed_by_id(self):
        # NC355-33: «رسالة لها (اختيارية، 0/150)» never matched «رسالة لها»; the run stopped before the receipt.
        phone = Phone(rid="reward-message", label="رسالة لها (اختيارية، 0/150)", text="")
        ui = self.harness(phone)
        with self.assertRaises(RuntimeError):
            ui["type_into"]("رسالة لها", "Great week")
        self.assertEqual(phone.text, "", "the label helper typed nothing")
        ui["type_into_id"]("reward-message", "Great week")
        self.assertEqual(phone.text, "Great week")


class CoveredField(Phone):
    """Run 49069571760: the profit field sat under the sticky product action bar. Android still lists the
    field, but a tap on its centre would add the product at the wrong profit."""

    BAR_TOP = 2120

    def __init__(self):
        super().__init__()
        self.top = 2180
        self.moved_on = False

    def dump(self):
        root = ET.Element("hierarchy")
        if not self.moved_on:
            ET.SubElement(root, "node", {
                "class": "android.widget.EditText", "resource-id": "com.naturecare.supervisor:id/" + self.rid,
                "content-desc": self.label, "text": self.text, "focused": "true" if self.focused else "false",
                "bounds": "[100,%d][980,%d]" % (self.top, self.top + 100)})
        ET.SubElement(root, "node", {"class": "android.view.ViewGroup", "content-desc": "أضيفي إلى السلة",
                                     "bounds": "[42,%d][1038,2300]" % self.BAR_TOP})
        return root

    def adb(self, *args, check=True):
        command = args[-1]
        n = [int(x) for x in re.findall(r"-?\d+", command)]
        if command.startswith("input tap") and n[1] >= self.BAR_TOP:
            self.moved_on = True
            return ""
        if command.startswith("input swipe"):
            self.top = max(600, self.top - (n[1] - n[3]))
            return ""
        return super().adb(*args, check=check)


class CoveredFieldTest(unittest.TestCase):
    def test_a_field_under_the_sticky_bar_is_scrolled_clear_before_the_tap(self):
        phone = CoveredField()
        path = Path(__file__).with_name("supervisor_journey.py")
        wanted = {"input_by_id", "type_into_id", "bounds", "center"}
        body = [node for node in ast.parse(path.read_text()).body if isinstance(node, ast.FunctionDef) and node.name in wanted]
        clock = SimpleNamespace(now=0)

        def sleep(seconds):
            clock.now += seconds
        namespace = {"dump": phone.dump, "adb": phone.adb, "hide_keyboard": Mock(), "on_screen": lambda n: True, "re": re,
                     "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep)}
        load(path, body, namespace)
        namespace["type_into_id"]("profit-input", "3")
        self.assertFalse(phone.moved_on, "the bar's button was never pressed")
        self.assertEqual(phone.text, "3")


class TeamSearch:
    """«فريقي» as the app runs it: the search field filters the list only when submitted (or blurred). Back hides the
    keyboard but keeps the focus, so on run 49068213308 the list still showed the previous rows (NC355-72)."""

    def __init__(self, applied=""):
        self.members = {"مسوّقة صفحة %02d" % i: "09440000%02d" % i for i in range(1, 47)}
        self.members["مسوّقة الاختبار"] = "0933000999"
        self.text = applied
        self.applied = applied
        self.focused = False
        self.submits = 0

    def rows(self):
        q = self.applied
        return [n for n, phone in self.members.items() if not q or q in n or q in phone]

    def dump(self):
        root = ET.Element("hierarchy")
        ET.SubElement(root, "node", {"class": "android.widget.EditText", "resource-id": "team-search", "text": self.text,
                                     "focused": "true" if self.focused else "false", "bounds": "[40,500][1040,620]"})
        for i, name in enumerate(self.rows()[:8]):
            ET.SubElement(root, "node", {"class": "android.view.ViewGroup", "content-desc": "ملف " + name, "text": "",
                                         "bounds": "[40,%d][1040,%d]" % (700 + i * 160, 840 + i * 160)})
        return root

    def adb(self, *args, check=True):
        command = args[-1]
        if command.startswith("input tap"):
            self.focused = True
        elif command == "input keyevent KEYCODE_DEL" and self.focused:
            self.text = self.text[:-1]
        elif command.startswith("input text '") and self.focused:
            self.text += command[len("input text '"):-1].replace("%s", " ")
        elif command in ("input keyevent KEYCODE_ENTER", "input keyevent 66") and self.focused:
            self.applied = self.text.strip()
            self.submits += 1
        return ""


class TeamSearchTest(unittest.TestCase):
    def harness(self, phone):
        path = Path(__file__).with_name("supervisor_journey.py")
        wanted = {"input_by_id", "type_into_id", "bounds", "center", "search_team"}
        body = [node for node in ast.parse(path.read_text()).body if isinstance(node, ast.FunctionDef) and node.name in wanted]
        clock = SimpleNamespace(now=0)

        def sleep(seconds):
            clock.now += seconds
        namespace = {"dump": phone.dump, "adb": phone.adb, "hide_keyboard": Mock(), "keyboard_shown": lambda: False, "on_screen": lambda n: True, "re": re,
                     "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep)}
        load(path, body, namespace)
        return namespace

    def test_the_search_is_submitted_and_only_the_wanted_row_is_returned(self):
        phone = TeamSearch()
        row = self.harness(phone)["search_team"]("0944000001", "مسوّقة صفحة 01")
        self.assertEqual(row.get("content-desc"), "ملف مسوّقة صفحة 01")
        self.assertEqual(phone.submits, 1)
        self.assertEqual(phone.rows(), ["مسوّقة صفحة 01"])

    def test_search_after_the_last_page_scrolls_towards_the_header_before_typing(self):
        phone = TeamSearch()
        ui = self.harness(phone)
        swipes = []

        def page_swipe(start, end, ms, *, root):
            self.assertGreater(end, start)
            self.assertEqual(root.tag, "hierarchy")
            swipes.append((start, end))

        ui["page_swipe"] = page_swipe
        ui["dump"] = lambda: phone.dump() if len(swipes) >= 5 else ET.Element("hierarchy")
        row = ui["search_team"]("0944000001", "مسوّقة صفحة 01")
        self.assertEqual(len(swipes), 5)
        self.assertEqual(row.get("content-desc"), "ملف مسوّقة صفحة 01")

    def test_the_previous_search_never_hands_over_its_row(self):
        # The voucher step after the move: the list still shows the moved marketer until the new search is submitted.
        phone = TeamSearch(applied="0944000001")
        row = self.harness(phone)["search_team"]("0933000999", "مسوّقة الاختبار")
        self.assertEqual(row.get("content-desc"), "ملف مسوّقة الاختبار")
        self.assertEqual(phone.rows(), ["مسوّقة الاختبار"])

    def test_a_search_that_never_narrows_stops_the_journey(self):
        phone = TeamSearch()
        typed = phone.adb
        phone.adb = lambda *a, check=True: "" if "ENTER" in a[-1] or a[-1].endswith(" 66") else typed(*a, check=check)
        with self.assertRaises(RuntimeError) as raised:  # the number is typed, but the list stays on every row
            self.harness(phone)["search_team"]("0944000001", "مسوّقة صفحة 01")
        self.assertIn("ملف", str(raised.exception))


class ClosingKeyboard(TeamSearch):
    """Run 49075977855: Enter submits the search and closes the keyboard, but the IME window stays in the window dump
    for a moment. hide_keyboard saw it, pressed Back after it had gone, and Back on «فريقي» opened the home tab."""

    def __init__(self, lag=2):
        super().__init__()
        self.keyboard = False
        self.lag = 0
        self.closing = lag
        self.screen = "team"

    def keyboard_shown(self):
        if self.lag:
            self.lag -= 1
            return True
        return self.keyboard

    def dump(self):
        if self.screen != "team":
            root = ET.Element("hierarchy")
            ET.SubElement(root, "node", {"class": "android.widget.TextView", "text": "بانتظار المتابعة", "bounds": "[40,500][1040,560]"})
            return root
        return super().dump()

    def adb(self, *args, check=True):
        command = args[-1]
        if command == "input keyevent KEYCODE_BACK":
            if self.keyboard:  # the window dump may still show a keyboard that has already gone
                self.keyboard, self.lag = False, 0
            else:
                self.screen = "home"
            return ""
        if command.startswith("input tap"):
            self.keyboard = True
        if command in ("input keyevent KEYCODE_ENTER", "input keyevent 66") and self.focused:
            self.keyboard, self.lag = False, self.closing
        return super().adb(*args, check=check)


class ClosingKeyboardTest(unittest.TestCase):
    def harness(self, phone):
        path = Path(__file__).with_name("supervisor_journey.py")
        wanted = {"input_by_id", "type_into_id", "bounds", "center", "search_team", "hide_keyboard"}
        body = [node for node in ast.parse(path.read_text()).body if isinstance(node, ast.FunctionDef) and node.name in wanted]
        clock = SimpleNamespace(now=0)

        def sleep(seconds):
            clock.now += seconds
        namespace = {"dump": phone.dump, "adb": phone.adb, "keyboard_shown": phone.keyboard_shown, "on_screen": lambda n: True,
                     "re": re, "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep)}
        load(path, body, namespace)
        return namespace

    def test_a_keyboard_still_closing_after_enter_gets_no_back(self):
        phone = ClosingKeyboard()
        row = self.harness(phone)["search_team"]("0944000001", "مسوّقة صفحة 01")
        self.assertEqual(phone.screen, "team")
        self.assertEqual(row.get("content-desc"), "ملف مسوّقة صفحة 01")

    def test_a_keyboard_that_stays_open_after_enter_is_still_hidden(self):
        phone = ClosingKeyboard()
        typed = phone.adb

        def enter_keeps_keyboard(*args, check=True):
            result = typed(*args, check=check)
            if "ENTER" in args[-1]:
                phone.keyboard, phone.lag = True, 0
            return result
        phone.adb = enter_keeps_keyboard
        row = self.harness(phone)["search_team"]("0944000001", "مسوّقة صفحة 01")
        self.assertEqual((phone.screen, phone.keyboard), ("team", False))
        self.assertEqual(row.get("content-desc"), "ملف مسوّقة صفحة 01")


class UnderTabBar:
    """Run 49075977855 («حسابي»): «حفظ الكود» sat just above the screen's bottom edge, behind the tab bar. Android listed it
    and find_id returned it, but a tap at its centre pressed «طلب جديد» and opened a new order instead."""

    def __init__(self, top):
        self.top = top
        self.taps = []
        self.screen = "account"

    def dump(self):
        root = ET.Element("hierarchy")
        t = self.top
        if t < 2400:
            ET.SubElement(root, "node", {"resource-id": "team-code-save", "text": "حفظ الكود",
                                         "bounds": "[40,%d][1040,%d]" % (t, min(t + 130, 2400))})
        return root

    def adb(self, *args, check=True):
        command = args[-1]
        if command.startswith("input swipe"):
            x1, y1, x2, y2 = map(int, command.split()[2:6])
            self.top += y2 - y1
        elif command.startswith("input tap"):
            y = int(command.split()[3])
            self.taps.append(y)
            self.screen = "new order" if y >= 2000 else "saved"
        return ""


class TapIdTest(unittest.TestCase):
    def harness(self, phone):
        path = Path(__file__).with_name("supervisor_journey.py")
        wanted = {"bounds", "center", "on_screen", "find_id", "tap_id"}
        body = [node for node in ast.parse(path.read_text()).body if isinstance(node, ast.FunctionDef) and node.name in wanted]
        clock = SimpleNamespace(now=0)

        def sleep(seconds):
            clock.now += seconds
        namespace = {"dump": phone.dump, "adb": phone.adb, "re": re, "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep)}
        load(path, body, namespace)
        return namespace["tap_id"]

    def test_a_button_behind_the_tab_bar_is_scrolled_clear_before_the_tap(self):
        for top in (2090, 2200, 2300):
            phone = UnderTabBar(top)
            self.harness(phone)("team-code-save", timeout=20)
            self.assertEqual(phone.screen, "saved", (top, phone.taps))
            self.assertEqual(len(phone.taps), 1)

    def test_a_button_that_never_clears_the_tab_bar_is_not_tapped(self):
        # NC355-47: the screen is at its end (every swipe stalls), so the button stays behind the bar. Stop, never tap.
        phone = UnderTabBar(2090)
        moves = phone.adb
        phone.adb = lambda *a, check=True: "" if a[-1].startswith("input swipe") else moves(*a, check=check)
        with self.assertRaises(RuntimeError) as raised:
            self.harness(phone)("team-code-save", timeout=20)
        self.assertEqual(phone.taps, [])
        self.assertIn("team-code-save", str(raised.exception))
        self.assertIn("[40,2090][1040,2220]", str(raised.exception))  # where it stayed

    def test_a_button_in_clear_view_is_tapped_where_it_is(self):
        phone = UnderTabBar(900)
        self.harness(phone)("team-code-save", timeout=20)
        self.assertEqual((phone.screen, phone.taps), ("saved", [965]))

    def test_full_catalogue_entry_clears_the_floating_plus_before_the_tap(self):
        for x, top, expected in ((10, 1890, 1355), (10, 560, 1225), (780, 1890, 1955)):
            phone = UnderTabBar(top)

            def screen():
                root = ET.Element("hierarchy")
                ET.SubElement(root, "node", {"resource-id": "see-all", "bounds": "[40,%d][250,%d]" %
                                             (phone.top, phone.top + 130)})
                ET.SubElement(root, "node", {"resource-id": "com.naturecare.supervisor:id/portal-logo",
                                             "bounds": "[%d,%d][%d,%d]" % (x, top, x + 156, top + 156)})
                return root

            phone.dump = screen
            self.harness(phone)("see-all", exact=True)
            self.assertEqual(phone.taps, [expected])

    def test_main_catalogue_below_several_rails_on_a_slow_android_11_device(self):
        phone = UnderTabBar(8500)
        def screen():
            root = ET.Element("hierarchy")
            ET.SubElement(root, "node", {"resource-id": "see-all-offers", "bounds": "[40,600][250,730]"})
            if phone.top < 2320:
                ET.SubElement(root, "node", {"resource-id": "see-all",
                                             "bounds": "[40,%d][250,%d]" % (phone.top, phone.top + 130)})
            else:
                ET.SubElement(root, "node", {"resource-id": "rail-" + str(phone.top), "bounds": "[40,800][250,930]"})
            return root
        phone.dump = screen
        # With a slow UI dump there are only eight scroll attempts after the loading frames.
        self.harness(phone)("see-all", timeout=10, exact=True)
        self.assertEqual(len(phone.taps), 1)
        self.assertEqual(phone.taps[0], phone.top + 65)
        self.assertLess(phone.taps[0], 2000)

    def test_full_catalogue_entry_does_not_open_a_limited_rail(self):
        phone = UnderTabBar(1300)
        root = ET.Element("hierarchy")
        for rid, y in (("see-all-offers", 500), ("see-all-new", 800), ("see-all", 1180)):
            ET.SubElement(root, "node", {"resource-id": rid, "bounds": "[40,%d][1040,%d]" % (y, y + 130)})
        phone.dump = lambda: root
        self.harness(phone)("see-all", exact=True)
        self.assertEqual(phone.taps, [1245])


class ShiftValuesTest(unittest.TestCase):
    """NC355-64: «كشفي» compares the voucher's before and after as two separate decimals. Reading every figure in the label
    let «41.29» alone stand for both [41, 29], so a missing or wrong «after» still passed."""

    def harness(self):
        path = Path(__file__).with_name("supervisor_journey.py")
        body = [node for node in ast.parse(path.read_text()).body
                if (isinstance(node, ast.FunctionDef) and node.name == "shift_values")
                or (isinstance(node, ast.Assign) and any(getattr(t, "id", "") == "LATIN" for t in node.targets))]
        from decimal import Decimal
        namespace = {"re": re, "Decimal": Decimal}
        load(path, body, namespace)
        return namespace["shift_values"], Decimal

    def test_both_values_are_read_as_decimals(self):
        shift_values, D = self.harness()
        self.assertEqual(shift_values("الرصيد: قبل 41.29 ل.س، بعد 29.29 ل.س"), (D("41.29"), D("29.29")))
        self.assertEqual(shift_values("الرصيد: قبل 1,234.50 ل.س، بعد 1,222.50 ل.س"), (D("1234.50"), D("1222.50")))
        self.assertEqual(shift_values("الرصيد: قبل ٤١٫٢٩ ل.س، بعد ٢٩٫٢٩ ل.س"), (D("41.29"), D("29.29")))
        self.assertEqual(shift_values("الرصيد: قبل \u206680 ل.س\u2069، بعد 68 ل.س"), (D("80"), D("68")))

    def test_a_missing_after_value_never_passes(self):
        shift_values, _ = self.harness()
        for desc in ("الرصيد: قبل 41.29 ل.س", "الرصيد: قبل 41.29 ل.س، بعد ", "الرصيد: قبل 41.29 ل.س، بعد —"):
            with self.assertRaises(AssertionError, msg=desc):
                shift_values(desc)

    def test_a_wrong_after_value_differs(self):
        shift_values, D = self.harness()
        self.assertNotEqual(shift_values("الرصيد: قبل 41.29 ل.س، بعد 999.99 ل.س"), (D("41.29"), D("29.29")))


class TeamReadyTest(unittest.TestCase):
    """NC355-32: the team screen is ready when its search shows, whether or not the «الأنشط» chip is on screen."""

    def harness(self):
        path = Path(__file__).with_name("supervisor_journey.py")
        body = [node for node in ast.parse(path.read_text()).body if isinstance(node, ast.FunctionDef) and node.name in {"find", "find_id"}]
        root = ET.Element("hierarchy")
        ET.SubElement(root, "node", {"class": "android.widget.EditText", "resource-id": "team-search", "bounds": "[40,300][1040,420]"})
        ET.SubElement(root, "node", {"class": "android.view.ViewGroup", "resource-id": "team-filter-top", "content-desc": "الأنشط",
                                     "bounds": "[1100,460][1400,560]"})
        clock = SimpleNamespace(now=0)

        def sleep(seconds):
            clock.now += seconds
        swipes = []
        namespace = {"dump": lambda: root, "adb": lambda *a, check=True: swipes.append(a[-1]),
                     "on_screen": lambda n: int(n.get("bounds").split(",")[0][1:]) < 1080,
                     "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep)}
        load(path, body, namespace)
        return namespace, swipes

    def test_the_off_screen_chip_never_shows_but_the_search_does(self):
        ui, swipes = self.harness()
        with self.assertRaises(RuntimeError):
            ui["find"]("الأنشط", timeout=5, scroll=False)
        self.assertTrue(all("540" in s for s in swipes), "only vertical swipes, which never bring a horizontal chip in")
        self.assertEqual(ui["find_id"]("team-search", timeout=5).get("resource-id"), "team-search")


class LongScreen:
    """A screen taller than the phone: Android lists only what shows, so a node below the fold is absent from the dump,
    or clipped to the strip above the navigation bar. A swipe from bottom to top scrolls toward later content."""

    HEIGHT = 2340

    def __init__(self, top, rid="leader-entry", end=8000):
        self.offset = 0
        self.top = top
        self.rid = rid
        self.end = end  # where the content ends: a swipe past it leaves the screen as it was
        self.swipes = []

    def dump(self):
        root = ET.Element("hierarchy")
        ET.SubElement(root, "node", {"class": "android.widget.ScrollView", "resource-id": "",
                                     "bounds": "[0,%d][1080,%d]" % (-self.offset, self.end - self.offset)})
        t, b = self.top - self.offset, self.top - self.offset + 150
        t, b = max(t, 0), min(b, self.HEIGHT - 120)
        if b > t:
            ET.SubElement(root, "node", {"class": "android.view.ViewGroup", "resource-id": self.rid,
                                         "bounds": "[40,%d][1040,%d]" % (t, b)})
        return root

    def adb(self, *args, check=True):
        command = args[-1]
        self.swipes.append(command)
        n = [int(x) for x in re.findall(r"-?\d+", command)]
        if command.startswith("input swipe"):
            self.offset = min(max(0, self.offset + n[1] - n[3]), max(0, self.end - self.HEIGHT))
        return ""


class BannerAbove(LongScreen):
    """Run 49069571760 (team part): the rate slide saved, but the success banner sits at the top of her file while the
    screen stayed where the slide was, so «حُفظت النسبة 30%» was above the viewport and absent from the dump."""

    def dump(self):
        root = ET.Element("hierarchy")
        t = self.top - self.offset
        if 0 <= t <= self.HEIGHT - 270:
            ET.SubElement(root, "node", {"class": "android.view.ViewGroup", "content-desc": "",
                                         "text": "حُفظت النسبة 30%؛ تسري الاثنين", "bounds": "[40,%d][1040,%d]" % (t, t + 150)})
        return root


class DigitAgnosticFindTest(unittest.TestCase):
    """The supervisor labels move from Arabic-Indic to Latin digits (the other session, after run 49079636370 mixed
    «47 / 100» with «٤ بانتظار قراركِ»). A lookup must find its text whichever digits the screen or the step uses."""

    def find(self, shown):
        root = ET.Element("hierarchy")
        for i, text in enumerate(shown):
            ET.SubElement(root, "node", {"text": text, "content-desc": "", "bounds": "[40,%d][1040,%d]" % (300 + i * 200, 420 + i * 200)})
        path = Path(__file__).with_name("supervisor_journey.py")
        body = [node for node in ast.parse(path.read_text()).body if isinstance(node, ast.FunctionDef) and node.name == "find"]
        clock = SimpleNamespace(now=0)

        def sleep(seconds):
            clock.now += seconds
        namespace = {"dump": lambda: root, "adb": lambda *a, check=True: "", "on_screen": lambda n: True,
                     "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep)}
        load(path, body, namespace)
        return namespace["find"]

    def test_latin_on_screen_matches_arabic_indic_in_the_step(self):
        self.assertEqual(self.find(["من كل 1000 من حصتكِ"])("من كل ١٠٠٠ من حصتكِ", timeout=3).get("text"), "من كل 1000 من حصتكِ")
        self.assertEqual(self.find(["30 يوماً"])("٣٠ يوماً", exact=True, timeout=3).get("text"), "30 يوماً")

    def test_arabic_indic_and_persian_on_screen_match_latin_in_the_step(self):
        self.assertEqual(self.find(["٧ أيام"])("7 أيام", exact=True, timeout=3).get("text"), "٧ أيام")
        self.assertEqual(self.find(["بعد ۲۴ ساعة"])("بعد 24 ساعة", timeout=3).get("text"), "بعد ۲۴ ساعة")

    def test_a_different_number_is_still_not_found(self):
        with self.assertRaises(RuntimeError):
            self.find(["300 يوماً", "3 يوماً"])("٣٠ يوماً", exact=True, timeout=3)
        with self.assertRaises(RuntimeError):
            self.find(["من كل 100 من حصتكِ"])("من كل ١٠٠٠ من حصتكِ", timeout=3)


class FindEarlierTest(unittest.TestCase):
    def test_a_banner_above_the_viewport_is_found_by_scrolling_back(self):
        phone = BannerAbove(top=400)
        phone.offset = 1500
        path = Path(__file__).with_name("supervisor_journey.py")
        body = [node for node in ast.parse(path.read_text()).body if isinstance(node, ast.FunctionDef) and node.name in {"find"}]
        clock = SimpleNamespace(now=0)

        def sleep(seconds):
            clock.now += seconds
        namespace = {"dump": phone.dump, "adb": phone.adb, "on_screen": lambda n: True,
                     "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep)}
        load(path, body, namespace)
        self.assertIn("حُفظت النسبة 30%", namespace["find"]("حُفظت النسبة 30%", timeout=30, back=True).get("text"))


class AnswerAfterTheFirstLook(LongScreen):
    """Run 51624329319 (review, API 35): the server took two seconds to move her. The first look found no message yet; then
    the app went back to the top of her file and showed it there. The lookup swiped down, past it, and never went back."""

    def __init__(self, text):
        super().__init__(top=400)
        self.text, self.offset, self.looks = text, 1500, 0

    def dump(self):
        root = ET.Element("hierarchy")
        self.looks += 1
        t = self.top - self.offset
        if self.looks > 1 and 0 <= t <= self.HEIGHT - 270:
            ET.SubElement(root, "node", {"class": "android.view.ViewGroup", "content-desc": "", "text": self.text,
                                         "bounds": "[40,%d][1040,%d]" % (t, t + 150)})
        if self.looks == 1:
            self.offset = 0
        return root


class DecisionMessageTest(unittest.TestCase):
    """Every decision on a marketer's file is confirmed far down the page and answered at its top (MemberScreen.tsx)."""

    LOOKUPS = {"أُوقفت": "أُوقفت مسوّقة.", "إلى العمل": "عادت مسوّقة إلى العمل.", "حُفظت الترقية": "حُفظت الترقية؛ تسري غدًا.",
               "أُلغيت الترقية قبل سريانها": "أُلغيت الترقية قبل سريانها.", "انتهت النيابة": "انتهت النيابة.",
               "فريقها الجديد": "انتقلت مسوّقة إلى فريقها الجديد «فريق النقل»."}

    def test_each_step_finds_its_message_when_the_answer_comes_after_the_first_look(self):
        path = Path(__file__).with_name("supervisor_journey.py")
        tree = ast.parse(path.read_text())
        body = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == "find"]
        for label, shown in self.LOOKUPS.items():
            calls = [c for c in ast.walk(tree) if isinstance(c, ast.Call) and getattr(c.func, "id", None) == "find"
                     and c.args and getattr(c.args[0], "value", None) == label]
            self.assertTrue(calls, label)
            for call in calls:
                with self.subTest(label, line=call.lineno):
                    phone, clock = AnswerAfterTheFirstLook(shown), SimpleNamespace(now=0)

                    def sleep(seconds):
                        clock.now += seconds
                    namespace = {"dump": phone.dump, "adb": phone.adb, "on_screen": lambda n: True,
                                 "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep)}
                    load(path, body, namespace)
                    options = {k.arg: ast.literal_eval(k.value) for k in call.keywords}
                    self.assertEqual(namespace["find"](label, **options).get("text"), shown)


class FindAroundTest(unittest.TestCase):
    """NC355-47 (ChatGPT at 99709862): «وصل تذكيركِ» shows after the inbox list, below where the screen stands, while
    other banners sit above it; a lookup that only goes back found it at 2 of 6 offsets. `back="both"` looks both ways."""

    def find(self, phone):
        path = Path(__file__).with_name("supervisor_journey.py")
        body = [node for node in ast.parse(path.read_text()).body if isinstance(node, ast.FunctionDef) and node.name in {"find"}]
        clock = SimpleNamespace(now=0)

        def sleep(seconds):
            clock.now += seconds
        namespace = {"dump": phone.dump, "adb": phone.adb, "on_screen": lambda n: True,
                     "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep)}
        load(path, body, namespace)
        return namespace["find"]

    def test_a_banner_below_or_above_is_found_from_every_offset(self):
        for top in (300, 1800, 3600, 5200):
            for offset in (0, 1500, 3000, 4500):
                phone = BannerAbove(top=top, end=7000)
                phone.offset = min(offset, phone.end - phone.HEIGHT)
                with self.subTest(top=top, offset=offset):
                    self.assertIn("حُفظت النسبة 30%", self.find(phone)("حُفظت النسبة 30%", timeout=60, back="both").get("text"))


class ClippedUnderHeader:
    """NC355-47 (ChatGPT on 66b710d9, run 49090591983, screenshot 08b): after the rate slide the backward search stopped
    with «حُفظت النسبة 30%» clipped under the member header. Android clips a node to its scroll view, so only a 24 px
    strip of the banner was in the dump, which passed `on_screen`, and nobody could read the message."""

    TOP, BOTTOM = 300, 2100  # the scroll view: below the fixed header, above the bottom edge

    def __init__(self, at, height=120):
        self.at = at  # where the banner's top sits on screen before any swipe
        self.height = height
        self.swipes = []

    def dump(self):
        root = ET.Element("hierarchy")
        ET.SubElement(root, "node", {"class": "android.widget.ScrollView", "scrollable": "true", "text": "", "content-desc": "",
                                     "bounds": "[0,%d][1080,%d]" % (self.TOP, self.BOTTOM)})
        t, b = max(self.at, self.TOP), min(self.at + self.height, self.BOTTOM)
        if b > t:
            ET.SubElement(root, "node", {"class": "android.widget.TextView", "content-desc": "",
                                         "text": "حُفظت النسبة 30%؛ تسري الاثنين 10:00", "bounds": "[40,%d][1040,%d]" % (t, b)})
        return root

    def adb(self, *args, check=True):
        command = args[-1]
        self.swipes.append(command)
        n = [int(x) for x in re.findall(r"-?\d+", command)]
        if command.startswith("input swipe"):
            self.at += n[3] - n[1]
        return ""


class FullyInViewTest(unittest.TestCase):
    def find(self, phone):
        path = Path(__file__).with_name("supervisor_journey.py")
        body = [node for node in ast.parse(path.read_text()).body
                if isinstance(node, ast.FunctionDef) and node.name in {"find", "on_screen", "bounds"}]
        clock = SimpleNamespace(now=0)

        def sleep(seconds):
            clock.now += seconds
        namespace = {"dump": phone.dump, "adb": phone.adb, "re": re, "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep)}
        load(path, body, namespace)
        return namespace["find"]

    def top_bottom(self, node):
        t, b = [int(x) for x in re.findall(r"\d+", node.get("bounds"))][1::2]
        return t, b

    def test_a_banner_clipped_under_the_header_is_brought_fully_into_view(self):
        phone = ClippedUnderHeader(at=ClippedUnderHeader.TOP - 96)  # 24 px of 120 show under the header
        node = self.find(phone)("حُفظت النسبة 30%", timeout=30, back=True)
        t, b = self.top_bottom(node)
        self.assertGreater(t, ClippedUnderHeader.TOP, (t, b, phone.swipes))
        self.assertEqual(b - t, 120, (t, b, phone.swipes))
        self.assertTrue(phone.swipes, "it scrolled the banner into view")

    def test_a_banner_clipped_at_the_bottom_is_brought_fully_into_view(self):
        phone = ClippedUnderHeader(at=ClippedUnderHeader.BOTTOM - 30)
        t, b = self.top_bottom(self.find(phone)("حُفظت النسبة 30%", timeout=30))
        self.assertLess(b, ClippedUnderHeader.BOTTOM, (t, b, phone.swipes))
        self.assertEqual(b - t, 120, (t, b, phone.swipes))

    def test_a_banner_already_in_full_view_is_taken_without_scrolling(self):
        phone = ClippedUnderHeader(at=800)
        self.assertEqual(self.top_bottom(self.find(phone)("حُفظت النسبة 30%", timeout=30, back=True)), (800, 920))
        self.assertEqual(phone.swipes, [])

    def test_a_chip_filling_a_horizontal_row_is_taken_without_scrolling(self):
        root = ET.Element("hierarchy")
        ET.SubElement(root, "node", {"scrollable": "true", "text": "", "content-desc": "", "bounds": "[0,300][1080,2100]"})
        ET.SubElement(root, "node", {"scrollable": "true", "text": "", "content-desc": "", "bounds": "[0,900][1080,1020]"})
        ET.SubElement(root, "node", {"text": "30%", "content-desc": "", "bounds": "[600,900][760,1020]"})
        phone = SimpleNamespace(dump=lambda: root, swipes=[])
        phone.adb = lambda *a, check=True: phone.swipes.append(a[-1]) or ""
        self.assertEqual(self.top_bottom(self.find(phone)("30%", exact=True, timeout=5)), (900, 1020))
        self.assertEqual(phone.swipes, [])

    def stationary(self):
        phone = ClippedUnderHeader(at=ClippedUnderHeader.TOP - 96)  # 24 px of 120 show, and no swipe moves it
        moved = phone.adb

        def adb(*args, check=True):
            at = phone.at
            moved(*args, check=check)
            phone.at = at
            return ""
        phone.adb = adb
        return phone

    def test_a_strip_that_no_swipe_moves_is_still_taken_by_default(self):
        phone = self.stationary()
        self.assertEqual(self.top_bottom(self.find(phone)("حُفظت النسبة 30%", timeout=30, back=True)), (300, 324))
        self.assertEqual(len(phone.swipes), 3)

    def test_a_message_that_must_be_read_whole_fails_when_it_stays_clipped(self):
        phone = self.stationary()
        with self.assertRaises(RuntimeError) as failure:
            self.find(phone)("حُفظت النسبة 30%", timeout=30, back=True, whole=True)
        self.assertIn("stays clipped", str(failure.exception))
        self.assertIn("[40,300][1040,324]", str(failure.exception))
        self.assertEqual(len(phone.swipes), 3)

    def test_a_message_that_must_be_read_whole_is_taken_once_in_full_view(self):
        phone = ClippedUnderHeader(at=ClippedUnderHeader.TOP - 96)
        t, b = self.top_bottom(self.find(phone)("حُفظت النسبة 30%", timeout=30, back=True, whole=True))
        self.assertEqual(b - t, 120)

    def test_a_lookup_that_may_not_scroll_still_takes_the_clipped_node(self):
        phone = ClippedUnderHeader(at=ClippedUnderHeader.TOP - 96)
        self.assertEqual(self.top_bottom(self.find(phone)("حُفظت النسبة 30%", timeout=5, scroll=False)), (300, 324))
        self.assertEqual(phone.swipes, [])


class InboxHeading(LongScreen):
    """The home's «بانتظار المتابعة» row: the heading and, when a follow-up is due before midnight in Damascus, «تابعي اليوم: 1»
    beside it. The row can be above or below where the screen stands."""

    def __init__(self, top, badge, end=7000):
        super().__init__(top, end=end)
        self.badge = badge

    def dump(self):
        root = ET.Element("hierarchy")
        t = self.top - self.offset
        if 0 <= t <= self.HEIGHT - 270:
            ET.SubElement(root, "node", {"class": "android.widget.TextView", "resource-id": "", "text": "بانتظار المتابعة",
                                         "content-desc": "", "bounds": "[600,%d][1000,%d]" % (t, t + 80)})
            if self.badge:
                ET.SubElement(root, "node", {"class": "android.widget.TextView", "resource-id": "inbox-today",
                                             "text": "تابعي اليوم: ١", "content-desc": "", "bounds": "[80,%d][400,%d]" % (t, t + 80)})
        return root


class TodayBadgeTest(unittest.TestCase):
    """NC355-79 (ChatGPT at b1da90a4): PostgreSQL gives `true`/`false` for the due-today flag, and the old check compared it
    with `t`, so it always expected no badge. The flag is parsed strictly, and the badge is read only with its heading on
    screen: shown, missing, and off screen (scrolled to), for a follow-up due today (22:59) and tomorrow (23:00)."""

    def harness(self, phone):
        path = Path(__file__).with_name("supervisor_journey.py")
        body = [node for node in ast.parse(path.read_text()).body
                if isinstance(node, ast.FunctionDef) and node.name in {"find", "due_today", "check_today_badge"}]
        clock = SimpleNamespace(now=0)

        def sleep(seconds):
            clock.now += seconds
        namespace = {"dump": phone.dump, "adb": phone.adb, "on_screen": lambda n: True, "re": re,
                     "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep)}
        load(path, body, namespace)
        return namespace

    def test_the_flag_is_parsed_strictly(self):
        ns = self.harness(InboxHeading(top=600, badge=True))
        self.assertTrue(ns["due_today"]("true"))
        self.assertFalse(ns["due_today"]("false"))
        for bad in ("t", "f", "", "null"):
            with self.assertRaises(RuntimeError):
                ns["due_today"](bad)

    def test_the_count_must_be_exactly_one(self):
        # ChatGPT at 3e03bde5: a substring check accepted 10, ١١, ٢١ and ١٢٣ where one was expected.
        for text, ok in (("تابعي اليوم: ١", True), ("تابعي اليوم: 1", True), ("تابعي اليوم: 10", False),
                         ("تابعي اليوم: ١١", False), ("تابعي اليوم: ٢١", False), ("تابعي اليوم: ١٢٣", False), ("تابعي اليوم:", False)):
            phone = InboxHeading(top=600, badge=True)
            dump = phone.dump

            def relabel(dump=dump, text=text):
                root = dump()
                for n in root.iter("node"):
                    if n.get("resource-id") == "inbox-today":
                        n.set("text", text)
                return root
            phone.dump = relabel
            ns = self.harness(phone)
            with self.subTest(text=text):
                if ok:
                    ns["check_today_badge"](True)
                else:
                    with self.assertRaises(AssertionError):
                        ns["check_today_badge"](True)

    def test_shown_missing_and_off_screen_badges_at_22_59_and_23_00(self):
        for flag, badge, ok in (("true", True, True), ("true", False, False), ("false", False, True), ("false", True, False)):
            for top, offset in ((600, 0), (3400, 0), (600, 2500)):
                phone = InboxHeading(top=top, badge=badge)
                phone.offset = offset
                ns = self.harness(phone)
                with self.subTest(flag=flag, badge=badge, top=top, offset=offset):
                    if ok:
                        ns["check_today_badge"](ns["due_today"](flag))
                    else:
                        with self.assertRaises(AssertionError):
                            ns["check_today_badge"](ns["due_today"](flag))


class InvitationTest(unittest.TestCase):
    def ready(self, code="012345", top=1400, enabled="true", with_share=True, filtered=False):
        path = Path(__file__).with_name("supervisor_journey.py")
        wanted = {"bounds", "on_screen", "center", "screen_ids", "invitation_actions"}
        body = [n for n in ast.parse(path.read_text()).body if isinstance(n, ast.FunctionDef) and n.name in wanted]
        ui = {"re": re}
        load(path, body, ui)
        root = ET.Element("hierarchy")
        ET.SubElement(root, "node", {"resource-id": "team-invitation-code-value", "text": code,
                                     "bounds": "[400,%d][950,%d]" % (top, top + 110)})
        if filtered:
            ET.SubElement(root, "node", {"resource-id": "team-empty", "bounds": "[40,350][1000,620]"})
        if with_share:
            ET.SubElement(root, "node", {"resource-id": "team-invitation-code-copy", "content-desc": "مشاركة كود الانضمام",
                                         "clickable": "true", "enabled": enabled, "bounds": "[80,1400][380,1510]"})
        return ui["invitation_actions"](root, "012345")

    def test_correct_code_with_visible_share(self):
        self.assertTrue(self.ready("012 345"))
        self.assertFalse(self.ready(top=2100))
        self.assertFalse(self.ready(with_share=False))

    def test_no_stale_code_or_filter_mistaken_for_a_first_invitation(self):
        for args in ({"code": "123456"}, {"enabled": "false"}, {"filtered": True}):
            with self.subTest(args=args), self.assertRaises(AssertionError):
                self.ready(**args)


class BelowFoldTest(unittest.TestCase):
    """NC355-47: «leader-entry» sits below the fold on the account screen; the journey scrolls toward it, not away."""

    def harness(self, phone):
        path = Path(__file__).with_name("supervisor_journey.py")
        body = [node for node in ast.parse(path.read_text()).body
                if isinstance(node, ast.FunctionDef) and node.name in {"find_id", "bounds", "on_screen"}]
        clock = SimpleNamespace(now=0)

        def sleep(seconds):
            clock.now += seconds
        namespace = {"dump": phone.dump, "adb": phone.adb, "re": re,
                     "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep)}
        load(path, body, namespace)
        return namespace

    def test_a_target_absent_below_the_fold_is_scrolled_to(self):
        phone = LongScreen(top=3400)
        self.assertEqual(self.harness(phone)["find_id"]("leader-entry", timeout=20).get("resource-id"), "leader-entry")

    def test_a_target_clipped_at_the_bottom_is_scrolled_up_into_view(self):
        phone = LongScreen(top=2205)
        self.assertEqual(self.harness(phone)["find_id"]("leader-entry", timeout=20).get("resource-id"), "leader-entry")
        self.assertTrue(all(int(re.findall(r"\d+", s)[1]) > int(re.findall(r"\d+", s)[3]) for s in phone.swipes),
                        "every swipe moves toward later content")

    def test_a_target_still_loading_at_the_top_is_waited_for_not_scrolled_away(self):
        phone = LongScreen(top=300, rid="team-search")
        dump, reads = phone.dump, []

        def loading():
            reads.append(1)
            return dump() if len(reads) > 2 else ET.Element("hierarchy")
        phone.dump = loading
        self.assertEqual(self.harness(phone)["find_id"]("team-search", timeout=20).get("resource-id"), "team-search")
        self.assertEqual(phone.swipes, [], "a screen still loading is read again, not scrolled")

    def test_a_target_far_below_is_reached_however_many_swipes_it_takes(self):
        # Run 49071709427: four new notices pushed «leader-entry» more than six swipes down; the journey turned back early.
        phone = LongScreen(top=6800, end=7200)
        self.assertEqual(self.harness(phone)["find_id"]("leader-entry", timeout=40).get("resource-id"), "leader-entry")

    def test_a_slow_emulator_reads_the_screen_once_per_swipe_in_both_directions(self):
        for top, offset in [(6800, 0), (1550, 3400)]:
            with self.subTest(top=top):
                phone = LongScreen(top=top, end=7200)
                phone.offset = offset
                ui = self.harness(phone)
                def slow_dump():
                    ui["time"].sleep(2.1)
                    return phone.dump()
                ui["dump"] = Mock(side_effect=slow_dump)
                entry = ui["find_id"]("leader-entry", timeout=45, exact=True)
                self.assertEqual(entry.get("resource-id"), "leader-entry")
                self.assertTrue(phone.swipes)
                # Two initial retries, then one frame per swipe and one final visible frame.
                self.assertEqual(ui["dump"].call_count, len(phone.swipes) + 3)

    def test_late_order_escalation_after_reading_the_header_on_a_slow_device(self):
        # Run 49373454983: the badge check takes the screen back to the header. Use the
        # journey's actual tap, including its timeout, with a slow Android accessibility dump.
        path = Path(__file__).with_name("supervisor_journey.py")
        tree = ast.parse(path.read_text())
        target = "inbox-escalate-late_order"
        taps = [node for node in ast.walk(tree) if isinstance(node, ast.Expr)
                and isinstance(node.value, ast.Call) and getattr(node.value.func, "id", "") == "tap_id"
                and node.value.args and getattr(node.value.args[0], "value", None) == target]
        self.assertEqual(len(taps), 1)
        for rid in (target, target + "-other"):
            with self.subTest(rid=rid):
                phone = LongScreen(top=3850, rid=rid)
                ui = self.harness(phone)
                load(path, [f for f in tree.body if isinstance(f, ast.FunctionDef)
                            and f.name in {"tap_id", "center"}], ui)

                def slow_dump():
                    ui["time"].sleep(4)
                    return phone.dump()

                ui["dump"] = slow_dump
                if rid == target:
                    load(path, taps, ui)
                    y = phone.top - phone.offset + 75  # centre of the 150 px button
                    self.assertTrue(0 < y < 2000, "the escalation button must clear the tab bar")
                    self.assertEqual([s for s in phone.swipes if s.startswith("input tap")],
                                     [f"input tap 540 {y}"])
                else:
                    with self.assertRaisesRegex(RuntimeError, "no element with id"):
                        load(path, taps, ui)
                    self.assertFalse(any(s.startswith("input tap") for s in phone.swipes))

    def test_one_ignored_swipe_does_not_end_the_search_forward(self):
        # NC355-47 (ChatGPT at 5de1c684): with the first swipe lost (the list still settling), one unchanged frame was
        # taken for the end and the search turned back for good; the target 6,800 px down then timed out.
        phone = LongScreen(top=6800, end=7200)
        move, ignored = phone.adb, []

        def first_lost(*args, check=True):
            if args[-1].startswith("input swipe") and not ignored:
                ignored.append(args[-1])
                phone.swipes.append(args[-1])
                return ""
            return move(*args, check=check)
        phone.adb = first_lost
        self.assertEqual(self.harness(phone)["find_id"]("leader-entry", timeout=40).get("resource-id"), "leader-entry")

    def test_a_target_scrolled_past_out_of_view_is_found_back(self):
        phone = LongScreen(top=300)
        phone.offset = 1800
        self.assertEqual(self.harness(phone)["find_id"]("leader-entry", timeout=40).get("resource-id"), "leader-entry")

    def test_a_target_clipped_at_the_top_is_scrolled_back(self):
        phone = LongScreen(top=600)
        phone.offset = 740
        self.assertEqual(self.harness(phone)["find_id"]("leader-entry", timeout=20).get("resource-id"), "leader-entry")


class Screens:
    """Back pops a screen. Reaching the team's tab bar is the stopping point."""

    def __init__(self, depth):
        self.depth = depth          # screens open over the tabs (a record, a sheet)
        self.app = True
        self.presses = []

    def dump(self):
        root = ET.Element("hierarchy")
        if self.app and self.depth == 0:
            ET.SubElement(root, "node", {"resource-id": "net.naturecare.supervisor:id/tab-account",
                                         "content-desc": "إدارة", "bounds": "[800,2200][1000,2300]"})
        return root

    def adb(self, *args, check=True):
        command = args[-1]
        self.presses.append(command)
        if command == "input keyevent KEYCODE_BACK":
            if self.depth:
                self.depth -= 1
            else:
                self.app = False
        elif command.startswith("am start"):
            self.app, self.depth = True, 0
        return ""


class RecoveryTest(unittest.TestCase):
    """A failed step leaves the next one where it starts (the tabs), so one failure no longer hides the rest of the run."""

    def harness(self, phone):
        path = Path(__file__).with_name("supervisor_journey.py")
        body = [node for node in ast.parse(path.read_text()).body
                if isinstance(node, ast.FunctionDef) and node.name in {"screen_ids", "back_to_tabs"}]
        clock = SimpleNamespace(now=0)

        def sleep(seconds):
            clock.now += seconds
        namespace = {"dump": phone.dump, "adb": phone.adb, "hide_keyboard": Mock(), "on_screen": lambda n: True,
                     "PKG": "net.naturecare.supervisor", "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep)}
        load(path, body, namespace)
        return namespace

    def test_back_from_a_record_with_its_sheet_open_reaches_the_tabs(self):
        phone = Screens(depth=2)
        self.assertTrue(self.harness(phone)["back_to_tabs"]())
        self.assertEqual(phone.presses.count("input keyevent KEYCODE_BACK"), 2)
        self.assertTrue(phone.app, "never pressed Back on the tabs, which would leave the app")

    def test_on_the_tabs_nothing_is_pressed(self):
        phone = Screens(depth=0)
        self.assertTrue(self.harness(phone)["back_to_tabs"]())
        self.assertEqual(phone.presses.count("input keyevent KEYCODE_BACK"), 0)

    def test_too_deep_opens_the_app_again(self):
        phone = Screens(depth=9)
        self.assertTrue(self.harness(phone)["back_to_tabs"]())
        self.assertTrue(any(p.startswith("am start") for p in phone.presses))


    def test_from_the_storefront_reopen_the_team_without_popping_the_cart_or_leaving_the_app(self):
        for entry in ("supervisor-team-entry", "cart-team-entry"):
            with self.subTest(entry=entry):
                phone = Screens(depth=0)
                root = phone.dump()
                root[0].attrib.update({"resource-id": "", "content-desc": "حسابي"})
                ET.SubElement(root, "node", {"resource-id": entry, "bounds": "[100,200][300,300]"})
                phone.dump = lambda: root
                ui = self.harness(phone)
                ui["open_team"] = Mock()
                self.assertTrue(ui["back_to_tabs"]())
                ui["open_team"].assert_called_once_with(entry)
                self.assertEqual(phone.presses, [])


class SharedStorefrontTest(unittest.TestCase):
    def harness(self, root):
        path = Path(__file__).with_name("supervisor_journey.py")
        wanted = {"screen_ids", "continue_after_otp", "wait_storefront", "open_team", "tap_fixed", "check_cart", "find_id", "find",
                  "visible", "bounds", "on_screen", "center", "find_in_all_products", "tap"}
        body = [node for node in ast.parse(path.read_text()).body if isinstance(node, ast.FunctionDef) and node.name in wanted]
        clock = SimpleNamespace(now=0)

        def sleep(seconds):
            clock.now += seconds
        namespace = {"dump": lambda: root, "adb": Mock(), "re": re,
                     "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep)}
        load(path, body, namespace)
        return namespace

    def home(self):
        root = ET.Element("hierarchy")
        for label in ("الرئيسية", "المنتجات", "إنشاء طلب جديد", "طلباتي", "حسابي"):
            ET.SubElement(root, "node", {"content-desc": label, "clickable": "true", "bounds": "[100,2200][300,2350]",
                                         "selected": "true" if label == "الرئيسية" else "false"})
        ET.SubElement(root, "node", {"resource-id": "net.naturecare.supervisor:id/supervisor-team-entry",
                                     "content-desc": "فريقي، 2 طلب انضمام", "bounds": "[500,100][700,200]"})
        return root

    def test_verified_login_waits_for_a_stable_enabled_action(self):
        def frame(y, enabled="true"):
            root = ET.Element("hierarchy")
            ET.SubElement(root, "node", {"resource-id": "otp-continue", "content-desc": "متابعة إلى التطبيق",
                "enabled": enabled, "clickable": "true", "bounds": "[100,%d][900,%d]" % (y, y + 150)})
            return root
        ui = self.harness(self.home())
        ui["dump"] = Mock(side_effect=[frame(900, "false"), frame(900), frame(1400), frame(1400)])
        ui["continue_after_otp"]()
        ui["adb"].assert_called_once_with("shell", "input tap 500 1475")

    def test_the_selected_home_must_retain_all_five_actions_and_a_separate_team_entry(self):
        root = self.home()
        self.harness(root)["wait_storefront"](timeout=1)
        for missing in range(len(root)):
            with self.subTest(missing=missing), self.assertRaises(RuntimeError):
                root = self.home()
                del root[missing]
                self.harness(root)["wait_storefront"](timeout=1)
        root = self.home()
        root[0].set("selected", "false")
        with self.assertRaises(RuntimeError):
            self.harness(root)["wait_storefront"](timeout=1)

    def test_navigation_does_not_scroll_or_tap_a_similarly_named_button_under_the_tab_bar(self):
        root = self.home()
        for rid, x in (("tab-team-summary", 100), ("tab-team", 500)):
            ET.SubElement(root, "node", {"resource-id": "net.naturecare.supervisor:id/" + rid,
                                         "content-desc": "المسوّقات، 2 بانتظاركِ", "bounds": "[%d,2200][%d,2300]" % (x, x + 200)})
        ui = self.harness(root)
        ui["tap_fixed"]("tab-team")
        ui["adb"].assert_called_once_with("shell", "input tap 600 2250")
        with self.assertRaises(RuntimeError):
            ui["wait_storefront"](timeout=1)

    def test_catalogue_clears_a_collection_only_when_present_then_requires_the_requested_product(self):
        for filtered in (True, False):
            root = ET.Element("hierarchy")
            ET.SubElement(root, "node", {"text": "كل المنتجات", "bounds": "[100,200][300,350]"})
            if filtered:
                clear = ET.SubElement(root, "node", {"content-desc": "مسح الفلاتر", "bounds": "[100,500][300,620]"})
            ui = self.harness(root)

            def show_serum(*args):
                if filtered:
                    root.remove(clear)
                ET.SubElement(root, "node", {"content-desc": "سيروم، 200 ل.س", "bounds": "[100,700][300,920]"})

            if not filtered:
                show_serum()
            ui["adb"].side_effect = show_serum
            ui["find_in_all_products"]("سيروم")
            if filtered:
                ui["adb"].assert_called_once_with("shell", "input tap 200 560")
            else:
                ui["adb"].assert_not_called()

    def test_wait_for_the_filter_to_clear_before_swiping_and_fail_if_it_stays(self):
        for stuck in (False, True):
            root = ET.Element("hierarchy")
            ET.SubElement(root, "node", {"text": "كل المنتجات", "bounds": "[100,200][300,350]"})
            clear = ET.SubElement(root, "node", {"content-desc": "مسح الفلاتر", "bounds": "[100,500][300,620]"})
            ui = self.harness(root)
            delayed = []

            def frame():
                if ui["adb"].called:
                    delayed.append(True)
                    if len(delayed) == 4 and not stuck:
                        root.remove(clear)
                        ET.SubElement(root, "node", {"content-desc": "سيروم، 200 ل.س", "bounds": "[100,700][300,920]"})
                return root

            ui["dump"] = frame
            if stuck:
                with self.assertRaisesRegex(RuntimeError, "filters did not clear"):
                    ui["find_in_all_products"]("سيروم")
            else:
                ui["find_in_all_products"]("سيروم")
                self.assertGreaterEqual(len(delayed), 4)
            ui["adb"].assert_called_once_with("shell", "input tap 200 560")

    def test_a_return_to_the_cart_checks_quantity_profit_and_the_hidden_preference(self):
        root = ET.Element("hierarchy")
        state = ET.SubElement(root, "node", {"resource-id": "cart-state", "content-desc": "السلة، 1 قطعة",
                                             "bounds": "[500,100][700,200]"})
        ET.SubElement(root, "node", {"content-desc": "إزالة كريم مرطّب من السلة", "bounds": "[100,310][300,410]"})
        label = "تعديل ربحك للقطعة، الحالي "
        profit = ET.SubElement(root, "node", {"content-desc": label + "3 ل.س", "bounds": "[100,500][300,600]"})
        ui = self.harness(root)
        ui["check_cart"](hidden=False)
        profit.set("content-desc", label + "30 ل.س")
        with self.assertRaises(RuntimeError):
            ui["check_cart"](hidden=False)
        profit.set("content-desc", label + "مخفي")
        ui["check_cart"](hidden=True)
        ET.SubElement(root, "node", {"content-desc": label + "3 ل.س", "bounds": "[100,700][300,800]"})
        with self.assertRaises(AssertionError):
            ui["check_cart"](hidden=True)
        state.set("content-desc", "السلة، 11 قطعة")
        with self.assertRaises(AssertionError):
            ui["check_cart"](hidden=False)


class SupervisorSaleTest(unittest.TestCase):
    def setUp(self):
        path = Path(__file__).with_name("supervisor_journey.py")
        body = [node for node in ast.parse(path.read_text()).body if isinstance(node, ast.FunctionDef) and node.name == "verify_sale"]
        self.count = 1
        self.line = dict(product="cream", qty=1, unit=103, admin=100, same_price=True, profit=3,
                         own=True, role="supervisor", membership=None, supervisor=None, supervision=0, deputy=None, deputy_share=0)
        self.order = dict(number="41", role="supervisor", membership=None, own=True, team="team",
                          customer="Sara Device", items_total=103, delivery=7, total=110, lines=[self.line])

        def psql(query):
            return str(self.count) if "count(*)" in query else json.dumps(self.order)
        ui = {"fx": {"team": "team"}, "psql": psql, "json": json, "Decimal": Decimal}
        load(path, body, ui)
        self.verify = ui["verify_sale"]

    def test_the_shared_sale_records_one_supervisor_order_no_membership_and_no_supervision(self):
        self.assertEqual(self.verify(0, "cream"), "41")

    def test_the_order_and_each_snapshot_must_match_the_actual_seller_team_and_amounts(self):
        for row, changes in (
            (self.order, dict(number="", role="marketer", own=False, membership="member", team="other",
                              customer="Another", items_total=113, delivery=8, total=120, lines=[self.line, self.line])),
            (self.line, dict(product="serum", qty=2, unit=110, admin=110, same_price=False, profit=3.01,
                             role="marketer", membership="member", own=False, supervisor="same", supervision=1,
                             deputy="member", deputy_share=1)),
        ):
            for key, wrong in changes.items():
                with self.subTest(key=key):
                    original, row[key] = row[key], wrong
                    with self.assertRaises(AssertionError):
                        self.verify(0, "cream")
                    row[key] = original
        for self.count in (0, 2):
            with self.assertRaises(AssertionError):
                self.verify(0, "cream")


class SupervisorPricingTest(unittest.TestCase):
    def setUp(self):
        path = Path(__file__).with_name("supervisor_journey.py")
        wanted = {"verify_pricing"}
        body = [n for n in ast.parse(path.read_text()).body if isinstance(n, ast.FunctionDef) and n.name in wanted]
        self.saved = {"margin": 11, "other_margin": 8, "prices": [112, 227, 56], "other_prices": [108, 216, 54],
                      "pins": [["team", "serum", "rate", None, 13.5]], "personal": {"serum": 4}}
        self.ids = {name: name for name in ("cream", "serum", "shampoo", "team", "other")}
        self.ui = {"psql": lambda q: json.dumps(self.saved), "json": json, "Decimal": Decimal}
        load(path, body, self.ui)

    def test_only_the_unlocked_member_of_the_selected_category_changes(self):
        def verify():
            self.ui["verify_pricing"](self.ids, 11, 112, 227, pinned=True)
        verify()
        for key, wrong in (("margin", 12), ("other_margin", 9), ("other_prices", [112, 216, 54]),
                           ("prices", [111, 227, 56]), ("prices", [112, 224, 56]), ("prices", [112, 227, 55.5]),
                           ("prices", [112, 227, 55]), ("prices", [112, 227, 57]),
                           ("pins", []), ("pins", [["other", "serum", "rate", None, 13.5]]),
                           ("pins", [["team", "serum", "amount", 27, 13.5]]),
                           ("pins", [["team", "serum", "rate", None, 27]]), ("personal", {"serum": 27})):
            with self.subTest(key=key, wrong=wrong):
                original, self.saved[key] = self.saved[key], wrong
                with self.assertRaises(AssertionError):
                    verify()
                self.saved[key] = original

    def test_custom_band_rounds_either_way_with_the_personal_amount_and_pin_intact(self):
        def verify():
            self.ui["verify_pricing"](self.ids, 11, 111, 227, pinned=True, shampoo_rate="10.5")
        self.saved["prices"] = [111, 227, 55]
        verify()
        for bad in ([110.5, 227, 55], [110, 227, 55], [111, 227, 55.25], [111, 227, 56], [111, 221, 55]):
            self.saved["prices"] = bad
            with self.assertRaises(AssertionError):
                verify()


class SlideTrack:
    """The slide as Android reports it: one accessible button over the whole track. Only the thumb, at the start (right)
    end, takes a touch: a tap on the middle lands on the label and does nothing (run 49062272348, «طلب جديد»)."""

    BOUNDS = (42, 2150, 1038, 2296)

    def __init__(self, disabled_reads=0, clipped=False, below=False):
        self.below = below
        self.sent = False
        self.presses = []
        # A slide whose top edge only shows above the system navigation until the screen is scrolled (NC355-47).
        self.clipped = clipped
        # A slide waiting for its preview: disabled for the first reads of the screen, and a drag then does nothing.
        self.disabled_reads = disabled_reads

    def dump(self):
        root = ET.Element("hierarchy")
        if self.below:
            return root
        l, t, r, b = self.BOUNDS
        if self.clipped:
            b = t + 25
        enabled = "false" if self.disabled_reads > 0 else "true"
        self.disabled_reads -= 1
        ET.SubElement(root, "node", {"class": "android.view.ViewGroup", "content-desc": "إرسال قسيمة", "text": "",
                                     "enabled": enabled, "bounds": "[%d,%d][%d,%d]" % (l, t, r, b)})
        return root

    def on_thumb(self, x, y):
        l, t, r, b = self.BOUNDS
        return r - (b - t) <= x <= r and t <= y <= b

    def adb(self, *args, check=True):
        command = args[-1]
        self.presses.append(command)
        numbers = [int(n) for n in re.findall(r"-?\d+", command)]
        if command.startswith("input swipe") and not self.on_thumb(numbers[0], numbers[1]) and numbers[1] > numbers[3]:
            self.below = False
            self.clipped = False  # the screen scrolled up: the whole slide shows
            return ""
        if command.startswith("input swipe") and self.clipped:
            return ""  # a drag on a 25 px strip never reaches the thumb
        if command.startswith("input swipe") and self.disabled_reads < 0 and self.on_thumb(numbers[0], numbers[1]):
            l = self.BOUNDS[0]
            self.sent = numbers[2] <= l + (self.BOUNDS[3] - self.BOUNDS[1])
        return ""


class SlideTest(unittest.TestCase):
    """The journey drags the thumb into the dock, as the marketer journey does; a tap on the track's centre never sends."""

    def harness(self, phone):
        path = Path(__file__).with_name("supervisor_journey.py")
        body = [node for node in ast.parse(path.read_text()).body
                if isinstance(node, ast.FunctionDef) and node.name in {"find", "bounds", "slide_to_send"}]
        clock = SimpleNamespace(now=0)

        def sleep(seconds):
            clock.now += seconds
        namespace = {"dump": phone.dump, "adb": phone.adb, "on_screen": lambda n: True, "re": re,
                     "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep)}
        load(path, body, namespace)
        return namespace

    def test_track_below_the_preview_is_revealed_before_dragging(self):
        phone = SlideTrack(below=True)
        self.harness(phone)["slide_to_send"]("إرسال قسيمة")
        self.assertTrue(phone.sent, phone.presses)

    def test_the_thumb_is_dragged_from_the_start_into_the_dock(self):
        phone = SlideTrack()
        self.harness(phone)["slide_to_send"]("إرسال قسيمة")
        self.assertTrue(phone.sent, phone.presses)

    def test_a_slide_waiting_for_its_preview_is_dragged_once_it_is_enabled(self):
        phone = SlideTrack(disabled_reads=3)
        self.harness(phone)["slide_to_send"]("إرسال قسيمة")
        self.assertTrue(phone.sent, phone.presses)

    def test_a_slide_only_partly_on_screen_is_scrolled_into_view_before_the_drag(self):
        phone = SlideTrack(clipped=True)
        self.harness(phone)["slide_to_send"]("إرسال قسيمة")
        self.assertTrue(phone.sent, phone.presses)

    def test_no_slide_in_the_journey_is_tapped_on_its_centre(self):
        source = Path(__file__).with_name("supervisor_journey.py").read_text()
        self.assertIn('tap("تأكيد وإرسال الطلب", exact=True)', source)
        for label in ("إرسال قسيمة", "إرسال مكافأة", "تأكيد ترقية النائبة", "تأكيد نسبة"):
            self.assertNotIn('center(find("%s' % label, source)
            self.assertIn('slide_to_send("%s' % label, source)


class PagingStepTest(unittest.TestCase):
    """A wrong capacity bar must not skip the paging check in the same step (NC355-55)."""

    def test_the_last_row_is_reached_before_any_assertion(self):
        source = Path(__file__).with_name("supervisor_journey.py").read_text()
        start = source.index('@step("her team pages past 30')
        body = source[start:source.index("@step(", start + 1)]
        reach = body.index("find(last")
        before = body[body.index("start_recording"):reach]
        self.assertNotIn("assert ", before)
        self.assertIn("assert not problems", body[reach:])
        # A missing bar or note is caught and reported too, never raised before the last row is reached.
        for lookup in ('find_id("team-capacity-count"', 'find_id("team-pending-shortcut"'):
            line = next(l for l in before.splitlines() if lookup in l)
            indent = len(line) - len(line.lstrip())
            guard = before[:before.index(line)].rstrip().splitlines()[-1]
            self.assertEqual(guard.strip(), "try:", lookup)
            self.assertEqual(len(guard) - len(guard.lstrip()), indent - 4, lookup)

    def replay_long_list(self, load_second_page):
        # Android 15, run 49161983965. 47 cards including two sales leaders above the 45 new members.
        # A screen dump costs about four seconds. The bottom of page one waits two frames for page two.
        path = Path(__file__).with_name("supervisor_journey.py")
        tree = ast.parse(path.read_text())
        body = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in {"find", "bounds", "on_screen"}]
        lookup = next(n for n in ast.walk(tree) if isinstance(n, ast.Call) and getattr(n.func, "id", None) == "find"
                      and n.args and getattr(n.args[0], "id", None) == "last_label")
        state = SimpleNamespace(now=0, offset=0, rows=30, waiting=0, reads=0, swipes=0)

        def sleep(seconds):
            state.now += seconds

        def dump():
            state.reads += 1
            sleep(4)
            if state.offset >= 660 + 30 * 360 - 1875:
                state.waiting += 1
                if load_second_page and state.waiting > 2:
                    state.rows = 47
            root = ET.Element("hierarchy")
            view = ET.SubElement(root, "node", {"scrollable": "true", "bounds": "[0,285][1080,2160]"})
            for index in range(state.rows):
                top = 285 + 660 + 360 * index - state.offset
                if top >= 2160 or top + 324 <= 285:
                    continue
                name = "مسوّقة صفحة %02d" % (index - 1) if index >= 2 else "قائدة %d" % index
                ET.SubElement(view, "node", {"content-desc": "ملف " + name,
                              "bounds": "[44,%d][1036,%d]" % (max(285, top), min(2160, top + 324))})
            return root

        def adb(*args, check=True):
            command = args[-1].split()
            self.assertEqual(command[:2], ["input", "swipe"])
            _, start, _, end, duration = map(int, command[2:])
            state.swipes += 1
            state.offset = min(state.offset + start - end, 660 + state.rows * 360 + 100 - 1875)
            sleep(duration / 1000)

        namespace = {"dump": dump, "adb": adb, "time": SimpleNamespace(time=lambda: state.now, sleep=sleep)}
        load(path, body, namespace)
        options = {item.arg: ast.literal_eval(item.value) for item in lookup.keywords}
        node = namespace["find"]("ملف مسوّقة صفحة 45", **options)
        return state, node

    def test_slow_device_reaches_the_last_row_with_one_dump_per_gesture(self):
        state, node = self.replay_long_list(True)
        self.assertEqual(node.get("content-desc"), "ملف مسوّقة صفحة 45")
        self.assertEqual(state.reads, state.swipes + 1)
        self.assertLess(state.now, 150)

    def test_a_missing_second_page_still_fails_the_review(self):
        with self.assertRaisesRegex(RuntimeError, "ملف مسوّقة صفحة 45"):
            self.replay_long_list(False)


class RateStepReplayTest(unittest.TestCase):
    """NC355-47: replays the deputy step with a synthetic phone and server. Every visual failure is reported together, and
    each read-only check of an action already sent runs whatever the screen showed."""

    ANSWERS = (
        ("kind || ':' || rate::int from", "promote:20"),
        ("round(extract(epoch from effective_at", "24"),
        ("update naturecare_private.team_deputy_terms", ""),
        ("then 'pending' else 'active'", "promote:20:active:24|rate:30:pending:24"),
        ("close_reason = 'removed'", "promote:ended:Team change|rate:cancelled:Team change"),
        ("count(*) from naturecare_private.leader_notices", "1"),
    )

    def replay(self, missing=(), answers=()):
        path = Path(__file__).with_name("supervisor_journey.py")
        tree = ast.parse(path.read_text())
        fn = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.decorator_list
                  and isinstance(n.decorator_list[0], ast.Call)
                  and n.decorator_list[0].args[0].value.startswith("her team: filters with counts"))
        fn.decorator_list, fn.name = [], "deputy_step"
        helpers = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in ("noted", "sent", "report")
                   or isinstance(n, ast.ClassDef) and n.name == "StepProblems"]
        reads = []
        table = dict(self.ANSWERS)
        table.update(dict(answers))

        def psql(q):
            key = next(k for k in table if k in q)
            reads.append(key)
            return table[key]

        def find(text, **kw):
            if any(m in text for m in missing):
                raise RuntimeError("%s not found" % text)

        namespace = {"psql": psql, "find": find, "member_phone": "0900000000", "member_name": "Synthetic",
                     "time": SimpleNamespace(sleep=lambda s: None)}

        def tap(text, **kw):
            if any(m in text for m in missing):
                raise RuntimeError("%s not found" % text)

        namespace["tap_id"] = namespace["tap"] = namespace["tap_fixed"] = tap
        for name in ("start_recording", "stop_recording", "find_id", "shot", "slide_to_send", "adb",
                     "type_into_id", "hide_keyboard"):
            namespace[name] = Mock()
        load(path, helpers + [fn], namespace)
        try:
            namespace["deputy_step"]()
            return None, reads
        except AssertionError as e:
            return str(e), reads

    def test_the_normal_step_passes_with_every_read(self):
        error, reads = self.replay()
        self.assertIsNone(error)
        for key in ("then 'pending' else 'active'", "close_reason = 'removed'", "count(*) from naturecare_private.leader_notices"):
            self.assertIn(key, reads)

    def test_a_missing_confirmation_and_pending_card_are_reported_together_after_every_read(self):
        error, reads = self.replay(missing=("حُفظت النسبة", "تغيير نسبة ينتظر السريان"))
        self.assertIn("the saved rate message shows whole", error)
        self.assertIn("the pending rate card shows", error)
        for key in ("then 'pending' else 'active'", "close_reason = 'removed'", "count(*) from naturecare_private.leader_notices"):
            self.assertIn(key, reads)

    def test_a_missing_end_banner_still_reads_the_closure_and_the_notice(self):
        error, reads = self.replay(missing=("انتهت النيابة",))
        self.assertIn("the ended post message shows", error)
        self.assertIn("close_reason = 'removed'", reads)
        self.assertIn("count(*) from naturecare_private.leader_notices", reads)

    def test_wrong_terms_and_a_clipped_message_are_both_reported(self):
        error, reads = self.replay(missing=("حُفظت النسبة",), answers=(("then 'pending' else 'active'", "promote:20:active:24"),))
        self.assertIn("the saved rate message shows whole", error)
        self.assertIn("promote:20:active:24", error)
        self.assertIn("close_reason = 'removed'", reads)

    def test_an_end_that_was_never_sent_reports_what_was_found_and_skips_its_reads(self):
        error, reads = self.replay(missing=("حُفظت النسبة", "تأكيد إنهاء النيابة"))
        self.assertIn("the saved rate message shows whole", error)
        self.assertIn("ending the post", error)
        self.assertIn("then 'pending' else 'active'", reads)
        self.assertNotIn("close_reason = 'removed'", reads)

class StepReportTest(unittest.TestCase):
    """NC355-47: report.md names every failed check of a step, however long their details are."""

    LABELS = ["the saved rate message shows whole", "the pending rate card shows",
              "the stored terms keep the active 20% under the 30% pending for 24 hours",
              "the post and the waiting rate close together with her reason",
              "one notice tells the supervisor the post ended, with the reason"]

    def harness(self):
        path = Path(__file__).with_name("supervisor_journey.py")
        body = [n for n in ast.parse(path.read_text()).body
                if isinstance(n, ast.FunctionDef) and n.name in ("step", "report", "write_report")
                or isinstance(n, ast.ClassDef) and n.name == "StepProblems"]
        import time as clock, traceback
        namespace = {"PART": "team", "results": [], "re": re, "time": clock, "traceback": traceback,
                     "stop_recording": Mock(), "shot": Mock(), "back_to_tabs": Mock(), "print": Mock(),
                     "adb": lambda *a, check=True: "15"}
        load(path, body, namespace)
        return namespace

    def failing_step(self, ns):
        problems = [(label, "x" * 200) for label in self.LABELS]

        @ns["step"]("a long failure", ("team",))
        def _():
            ns["report"](problems)

    def test_the_step_keeps_every_failed_check_name(self):
        ns = self.harness()
        self.failing_step(ns)
        ok, name, facts, _ = ns["results"][0]
        self.assertFalse(ok)
        self.assertEqual(facts["failed"], self.LABELS)
        self.assertLessEqual(len(facts["error"]), 300)

    def test_the_report_lists_every_failed_check(self):
        ns = self.harness()
        self.failing_step(ns)
        target = Path(__import__("tempfile").mkdtemp()) / "report.md"
        ns["write_report"](str(target), ns["results"], [])
        text = target.read_text()
        for label in self.LABELS:
            self.assertIn(label, text)
        self.assertIn("on Android 15 (team)", text, "the heading names the Android version the emulator reports")

    def test_no_problems_raise_nothing(self):
        ns = self.harness()
        self.assertIsNone(ns["report"]([]))


class OpenFormTest(unittest.TestCase):
    """NC355-94: a money card's opener stays disabled while her file reloads, so a tap can land on it before it opens."""

    def harness(self, opens_after):
        path = Path(__file__).with_name("supervisor_journey.py")
        body = [n for n in ast.parse(path.read_text()).body if isinstance(n, ast.FunctionDef) and n.name == "open_form"]
        taps = []
        clock = {"now": 0.0}

        def tap(label, **kw):
            taps.append(label)
            clock["now"] += 5

        def sleep(seconds):
            clock["now"] += seconds

        namespace = {"tap": tap, "time": SimpleNamespace(time=lambda: clock["now"], sleep=sleep)}
        load(path, body, namespace)
        return namespace["open_form"], (lambda: len(taps) > opens_after), taps

    def test_a_form_that_opens_at_once_takes_one_tap(self):
        open_form, opened, taps = self.harness(0)
        open_form("مكافأة نقدية", opened)
        self.assertEqual(taps, ["مكافأة نقدية"])

    def test_a_disabled_opener_is_tapped_again_once_her_file_is_read(self):
        open_form, opened, taps = self.harness(2)
        open_form("قسيمة شراء", opened)
        self.assertEqual(len(taps), 3)

    def test_an_opener_that_never_opens_stops_the_journey(self):
        open_form, opened, taps = self.harness(99)
        with self.assertRaises(RuntimeError):
            open_form("قسيمة شراء", opened, timeout=40)
        self.assertLessEqual(len(taps), 10)


class ChooseTest(unittest.TestCase):
    """Run 49096304337: the province list did not open on the first tap (the keyboard was still closing), so «دمشق»
    was never on screen. A choice field is opened again until its value can be tapped."""

    def harness(self, opens_on):
        path = Path(__file__).with_name("supervisor_journey.py")
        body = [n for n in ast.parse(path.read_text()).body if isinstance(n, ast.FunctionDef) and n.name == "choose"]
        state = {"opens": 0, "picked": None}

        def tap_clickable(desc, **kw):
            state["opens"] += 1

        def tap(text, **kw):
            if state["opens"] < opens_on:
                raise RuntimeError("not found on screen: " + text)
            state["picked"] = text

        namespace = {"tap_clickable": tap_clickable, "tap": tap, "hide_keyboard": Mock()}
        load(path, body, namespace)
        return namespace["choose"], state

    def test_a_list_that_opens_at_once_is_opened_once(self):
        choose, state = self.harness(1)
        choose("المحافظة", "دمشق")
        self.assertEqual((state["opens"], state["picked"]), (1, "دمشق"))

    def test_a_list_that_did_not_open_is_opened_again(self):
        choose, state = self.harness(2)
        choose("المحافظة", "دمشق")
        self.assertEqual((state["opens"], state["picked"]), (2, "دمشق"))

    def test_a_value_that_never_shows_stops_the_journey_after_three_tries(self):
        choose, state = self.harness(99)
        with self.assertRaises(RuntimeError):
            choose("المحافظة", "دمشق")
        self.assertEqual(state["opens"], 3)


class ChooseInSheetTest(unittest.TestCase):
    """Run 49098454712 (register, 55820390): the province sheet opened each time with «دمشق» as the first row, flush with
    the top of its list. The lookup took the row for one clipped under a header and swiped down to reveal it, and the
    swipe closed the sheet, three times over. The value is picked where the sheet shows it, with no swipe."""

    def phone(self):
        state = {"open": False, "swipes": [], "taps": []}

        def dump():
            root = ET.Element("hierarchy")
            if state["open"]:
                ET.SubElement(root, "node", {"scrollable": "true", "text": "", "content-desc": "", "bounds": "[0,1000][1080,2300]"})
                ET.SubElement(root, "node", {"text": "دمشق", "content-desc": "", "clickable": "true", "bounds": "[60,1000][1020,1120]"})
            else:
                ET.SubElement(root, "node", {"text": "", "content-desc": "المحافظة, اختاري المحافظة", "clickable": "true",
                                             "bounds": "[60,1000][1020,1120]"})
            return root

        def adb(*a, check=True):
            command = a[-1]
            if "swipe" in command:
                state["swipes"].append(command)
                state["open"] = False  # a sheet follows a downward drag and closes
            elif "input tap" in command:
                state["taps"].append(command)
                if not state["open"]:
                    state["open"] = True
            return ""
        return dump, adb, state

    def test_the_first_row_of_the_sheet_is_picked_without_closing_it(self):
        path = Path(__file__).with_name("supervisor_journey.py")
        names = {"find", "on_screen", "bounds", "center", "tap", "tap_clickable", "choose"}
        body = [n for n in ast.parse(path.read_text()).body if isinstance(n, ast.FunctionDef) and n.name in names]
        dump, adb, state = self.phone()
        clock = SimpleNamespace(now=0)
        namespace = {"dump": dump, "adb": adb, "re": re, "hide_keyboard": Mock(),
                     "time": SimpleNamespace(time=lambda: clock.now, sleep=lambda s: setattr(clock, "now", clock.now + s))}
        load(path, body, namespace)
        namespace["choose"]("المحافظة", "دمشق")
        self.assertEqual(state["swipes"], [], "nothing swiped the open sheet")
        self.assertEqual(len(state["taps"]), 2, "the field once, then «دمشق»")


class SolvingCode:
    """The OTP card on API 30 (run 50850431855, register): the code solves between two reads of the screen.

    The field blurs as soon as the server accepts the code; the title «تم تأكيد رقمكِ» and the card's one action
    «إنشاء الحساب» (otp-continue) come only after the flip, seconds later on a slow emulator. On API 30 the action
    sits at [108,1447][972,1599], so a page swipe from y 1500 starts on it: a stalled injected swipe is a press, and
    the app moves on to «طلبكِ عند الإدارة» before the title is ever read."""

    BUTTON = (108, 1447, 972, 1599)

    def __init__(self, solves=True):
        self.state = "code"
        self.solves = solves
        self.taps, self.swipes = [], []

    def dump(self):
        root = ET.Element("hierarchy")
        if self.state == "pending":
            ET.SubElement(root, "node", {"text": "طلبكِ عند الإدارة", "bounds": "[60,300][1020,400]"})
            return root
        solved = self.state == "solved"
        ET.SubElement(root, "node", {"text": "تم تأكيد رقمكِ" if solved else "تأكيد رقم موبايلكِ", "bounds": "[338,616][743,711]"})
        ET.SubElement(root, "node", {"class": "android.widget.EditText", "resource-id": "net.naturecare.supervisor:id/otp-field-input",
                                     "content-desc": "رمز التحقق المكوّن من 6 أرقام", "text": "", "bounds": "[243,919][837,1324]"})
        if solved:
            ET.SubElement(root, "node", {"resource-id": "net.naturecare.supervisor:id/otp-continue", "content-desc": "إنشاء الحساب",
                                         "clickable": "true", "enabled": "true", "bounds": "[%d,%d][%d,%d]" % self.BUTTON})
        else:
            ET.SubElement(root, "node", {"resource-id": "net.naturecare.supervisor:id/otp-resend", "content-desc": "إعادة الإرسال",
                                         "clickable": "true", "enabled": "false", "bounds": "[302,1447][778,1563]"})
        if self.state == "typed" and self.solves:
            self.state = "solved"  # this read still shows the code; the solve lands before the next input event
        return root

    def adb(self, *args, check=True):
        command = args[-1]
        if command == "input text 123456":
            self.state = "typed"
            return ""
        words = command.split()
        if command.startswith("input tap"):
            x, y = int(words[2]), int(words[3])
            self.taps.append((x, y))
        elif command.startswith("input swipe"):
            x, y = int(words[2]), int(words[3])
            self.swipes.append((x, y))
        else:
            return ""
        l, t, r, b = self.BUTTON
        if self.state == "solved" and l <= x <= r and t <= y <= b:
            self.state = "pending"
        return ""


class CodeStepTest(unittest.TestCase):
    def harness(self, phone):
        path = Path(__file__).with_name("supervisor_journey.py")
        wanted = {"confirm_code", "continue_after_otp", "find", "tap", "screen_ids", "bounds", "on_screen", "center"}
        body = [n for n in ast.parse(path.read_text()).body if isinstance(n, ast.FunctionDef) and n.name in wanted]
        clock = SimpleNamespace(now=0)

        def sleep(seconds):
            clock.now += seconds
        namespace = {"dump": phone.dump, "adb": phone.adb, "hide_keyboard": Mock(), "re": re,
                     "time": SimpleNamespace(time=lambda: clock.now, sleep=sleep)}
        load(path, body, namespace)
        return namespace

    def test_the_code_step_reads_the_confirmation_before_its_single_press(self):
        phone = SolvingCode()
        self.harness(phone)["confirm_code"]("تم تأكيد رقمكِ", "إنشاء الحساب")
        l, t, r, b = SolvingCode.BUTTON
        self.assertEqual([s for s in phone.swipes if l <= s[0] <= r and t <= s[1] <= b], [], "no swipe starts on the action")
        on_action = [p for p in phone.taps if l <= p[0] <= r and t <= p[1] <= b]
        self.assertEqual(on_action, [((l + r) // 2, (t + b) // 2)], "one tap, at the action's centre")
        self.assertEqual(phone.state, "pending")

    def test_a_code_that_never_confirms_fails_the_step_without_touching_the_action(self):
        phone = SolvingCode(solves=False)
        with self.assertRaises(RuntimeError):
            self.harness(phone)["confirm_code"]("تم تأكيد رقمكِ", "إنشاء الحساب")
        l, t, r, b = SolvingCode.BUTTON
        self.assertEqual([p for p in phone.taps + phone.swipes if l <= p[0] <= r and t <= p[1] <= b], [])
        self.assertEqual(phone.state, "typed")


class PageSwipeTest(unittest.TestCase):
    """NC355-127: on Android 11 a swipe from (540, 1500) began on a quantity box and the page never moved."""

    def swipe(self, inputs, y1=1500, y2=1000):
        path = Path(__file__).with_name("supervisor_journey.py")
        body = [n for n in ast.parse(path.read_text()).body if isinstance(n, ast.FunctionDef) and n.name in {"page_swipe", "bounds"}]
        root = ET.Element("hierarchy")
        for box in inputs:
            ET.SubElement(root, "node", {"class": "android.widget.EditText", "bounds": "[%d,%d][%d,%d]" % box})
        sent = []
        namespace = {"dump": lambda: root, "adb": lambda *a, check=True: sent.append(a[-1]), "re": re}
        load(path, body, namespace)
        namespace["page_swipe"](y1, y2)
        self.assertEqual(len(sent), 1)
        return list(map(int, sent[0].split()[2:7]))

    def test_a_swipe_that_would_start_on_an_input_starts_beside_it_with_the_same_length(self):
        x1, y1, x2, y2, ms = self.swipe([(395, 1455, 685, 1610)])
        self.assertFalse(395 <= x1 <= 685 and 1455 <= y1 <= 1610, "the start is outside the quantity box")
        self.assertEqual((x1, x2, y1 - y2, ms), (540, 540, 500, 300))

    def test_a_swipe_clear_of_inputs_keeps_its_points(self):
        self.assertEqual(self.swipe([(78, 1066, 1002, 1210)]), [540, 1500, 540, 1000, 300])

class WayBackToTheSearchTest(unittest.TestCase):
    """Run 52722569739 (Android 15): the list climbed from member 45 to 02 without a stop, on an emulator slow enough for a
    limit counted from the first swipe to end about one swipe short of the search."""

    def climb(self, rows, moves="up"):
        clock, at = SimpleNamespace(now=0), SimpleNamespace(row=rows)

        def dump():
            clock.now += 7  # a slow emulator
            root = ET.Element("hierarchy")
            if at.row == 0:
                ET.SubElement(root, "node", {"class": "android.widget.EditText", "resource-id": "x:id/team-search",
                                             "text": "", "bounds": "[100,600][980,700]"})
            ET.SubElement(root, "node", {"content-desc": "ملف مسوّقة %02d" % at.row, "bounds": "[0,800][1080,1100]"})
            return root

        def swipe(*args, **kwargs):
            if moves == "up":
                at.row = max(0, at.row - 2)
            elif moves == "sway":  # the same two places, again and again
                at.row = rows if at.row != rows else rows - 2
        namespace = {"dump": dump, "adb": Mock(), "hide_keyboard": Mock(), "type_into_id": Mock(),
                     "keyboard_shown": lambda: False,
                     "input_by_id": lambda rid, root=None: next((n for n in root.iter("node") if n.get("resource-id")), None),
                     "time": SimpleNamespace(time=lambda: clock.now, sleep=lambda s: setattr(clock, "now", clock.now + s))}
        path = Path(__file__).with_name("supervisor_journey.py")
        load(path, [n for n in ast.parse(path.read_text()).body if isinstance(n, ast.FunctionDef) and n.name == "search_team"],
             namespace)
        namespace["page_swipe"] = swipe  # load() brings the real one
        return namespace["search_team"], clock

    def test_a_list_that_keeps_moving_is_followed_to_its_top(self):
        search, clock = self.climb(46)
        self.assertEqual(search("0944", "مسوّقة 00").get("content-desc"), "ملف مسوّقة 00")
        self.assertGreater(clock.now, 120)

    def test_a_list_that_stands_still_or_sways_fails_in_time(self):
        for moves in ("no", "sway"):
            with self.subTest(moves):
                search, clock = self.climb(46, moves=moves)
                with self.assertRaisesRegex(RuntimeError, "could not return to the team search"):
                    search("0944", "مسوّقة 00")
                self.assertLess(clock.now, 150)

    def test_the_whole_way_has_a_limit_of_its_own(self):
        search, clock = self.climb(1000)
        with self.assertRaisesRegex(RuntimeError, "could not return to the team search"):
            search("0944", "مسوّقة 00")
        self.assertLess(clock.now, 320)


if __name__ == "__main__":
    unittest.main()
