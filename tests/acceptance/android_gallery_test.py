import ast
from pathlib import Path
import re
from types import SimpleNamespace
import unittest
from unittest.mock import Mock
import xml.etree.ElementTree as ET


class GalleryRevealTest(unittest.TestCase):
    def setUp(self):
        path = Path(__file__).with_name("android_journey.py")
        functions = [node for node in ast.parse(path.read_text()).body
                     if isinstance(node, ast.FunctionDef) and node.name in ("gallery_card", "nodes", "on_screen")]
        self.frame = ET.fromstring('<node resource-id="rewards-gallery" bounds="[42,2003][1038,2103]"/>')
        self.adb = Mock()
        clock = SimpleNamespace(now=0)

        def sleep(seconds):
            clock.now += seconds

        ui = dict(re=re, time=SimpleNamespace(time=lambda: clock.now, sleep=sleep), shot=Mock(), waited=[],
                  adb=self.adb, dump=lambda: self.frame, dismiss_anr=Mock(), last_dump_error=None)
        exec(compile(ast.Module(body=functions, type_ignores=[]), str(path), "exec"), ui)
        self.card = ui["gallery_card"]

    def test_swipes_when_android_only_reports_the_gallery_strip(self):
        def reveal(*args, **kwargs):
            ET.SubElement(self.frame, "node", {"resource-id": "rewards-gallery-card", "bounds": "[80,610][990,1720]"})
        self.adb.side_effect = reveal
        self.assertEqual(self.card().get("resource-id"), "rewards-gallery-card")
        self.assertEqual(self.adb.call_count, 1)
        self.assertIs(self.card(), self.frame[0])
        self.assertEqual(self.adb.call_count, 1)

    def test_toggle_at_bottom_may_be_the_only_visible_anchor(self):
        # Android 15, after «منذ زيارتكِ» and with the Plus dock visible.
        self.frame = ET.fromstring('<node resource-id="rewards-view-toggle" bounds="[513,2083][1038,2142]"/>')

        def reveal(*args, **kwargs):
            self.frame = ET.fromstring('<node resource-id="rewards-gallery-card" bounds="[80,610][990,1720]"/>')

        self.adb.side_effect = reveal
        self.assertEqual(self.card().get("resource-id"), "rewards-gallery-card")
        self.adb.assert_called_once_with("shell", "input swipe 95 1450 95 750 300", check=False)

    def test_toggle_without_gallery_still_fails_after_two_swipes(self):
        self.frame.set("resource-id", "rewards-view-toggle")
        with self.assertRaisesRegex(RuntimeError, "no gallery card"):
            self.card()
        self.assertEqual(self.adb.call_count, 2)

    def test_container_alone_never_counts_as_a_card(self):
        with self.assertRaisesRegex(RuntimeError, "no gallery card"):
            self.card()
        self.assertEqual(self.adb.call_count, 2)


class CatalogueTapTest(unittest.TestCase):
    def setUp(self):
        path = Path(__file__).with_name("android_journey.py")
        functions = [node for node in ast.parse(path.read_text()).body if isinstance(node, ast.FunctionDef)
                     and node.name in ("open_all_products", "tap_catalogue_control", "nodes", "center", "on_screen")]
        self.frame = ET.fromstring("""<hierarchy>
            <node clickable="true" resource-id="see-all-new" content-desc="عرض الكل: وصل حديثاً" bounds="[42,560][310,680]"/>
            <node clickable="true" resource-id="see-all" content-desc="عرض الكل: المنتجات" bounds="[42,1900][310,2040]"/>
            <node clickable="true" resource-id="portal-logo" bounds="[26,1902][173,2049]"/>
        </hierarchy>""")
        self.adb = Mock()
        clock = SimpleNamespace(now=0)
        def sleep(seconds):
            clock.now += seconds
        ui = dict(re=re, time=SimpleNamespace(time=lambda: clock.now, sleep=sleep),
                  adb=self.adb, dump=lambda: self.frame, dismiss_anr=Mock())
        exec(compile(ast.Module(body=functions, type_ignores=[]), str(path), "exec"), ui)
        self.tap = ui["tap_catalogue_control"]
        self.open_all = ui["open_all_products"]
        ui["visible"] = self.visible = Mock(return_value=False)
        ui["find"] = self.find = Mock()

    def test_full_list_is_not_opened_twice(self):
        self.visible.return_value = True
        self.open_all()
        self.visible.assert_called_once_with("الفلاتر والترتيب", timeout=3)
        self.adb.assert_not_called()
        self.find.assert_called_once_with("الفلاتر والترتيب", timeout=30)

    def test_scrolls_the_main_link_clear_of_plus_and_reads_its_new_position(self):
        def reveal(_, action, **kwargs):
            if action.startswith("input swipe"):
                self.frame[1].set("bounds", "[42,1190][310,1330]")
        self.adb.side_effect = reveal
        self.open_all()
        self.find.assert_called_once_with("الفلاتر والترتيب", timeout=30)
        self.assertEqual(self.adb.call_count, 2)
        self.adb.assert_called_with("shell", "input tap 176 1260")

    def test_opens_only_the_named_product_button_even_with_an_accessible_badge(self):
        self.frame[0].set("content-desc", "أضيفي للسلة: كريم مرطّب")
        self.frame[1].set("content-desc", "كريم مرطّب، الأكثر طلباً")
        self.frame[1].set("bounds", "[555,910][1037,1630]")
        self.tap("كريم مرطّب")
        self.adb.assert_called_once_with("shell", "input tap 796 1270")

    def test_a_persistently_covered_link_is_a_failure_not_a_tap(self):
        with self.assertRaisesRegex(RuntimeError, "عرض الكل"):
            self.tap("عرض الكل", control_id="see-all", timeout=4)
        self.assertTrue(self.adb.called)
        self.assertFalse(any(c.args[1].startswith("input tap") for c in self.adb.call_args_list))
