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

    def test_container_alone_never_counts_as_a_card(self):
        with self.assertRaisesRegex(RuntimeError, "no gallery card"):
            self.card()
        self.assertEqual(self.adb.call_count, 2)
