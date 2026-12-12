"""Regression for an address suggestion repeating the governorate's visible name."""
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import xml.etree.ElementTree as ET

from android_prizes_acceptance import AndroidPrizesAcceptance


class PrizePlacePickerTest(unittest.TestCase):
    def test_governorate_caption_cannot_select_the_suggested_address(self):
        phase = {"value": "form"}
        selected = []
        clock = SimpleNamespace(now=0)
        def sleep(seconds):
            clock.now += seconds
        def tap_clickable(label):
            selected.append(label)
            if label == "اختاري المحافظة":
                phase["value"] = "home"
            elif label == "دمشق":
                self.assertEqual(phase["value"], "home")
                phase["value"] = "province"
            else:
                self.fail("Unexpected native control: " + label)
        def tap_text(label, **kwargs):
            # In the real failed UI, this text is also a caption inside the
            # suggested «المزة، دمشق» address, which immediately closes the sheet.
            phase["value"] = "form"
        def find(label, **kwargs):
            self.assertEqual(phase["value"], "province")
            self.assertEqual(label, "رجوع إلى المحافظات، دمشق")
        def dump():
            if phase["value"] != "province":
                return ET.fromstring('<hierarchy/>')
            return ET.fromstring('<hierarchy><node class="android.widget.RadioButton" content-desc="المزة" clickable="true" bounds="[42,702][1038,833]"/></hierarchy>')
        def adb(*args):
            self.assertEqual(phase["value"], "province")
            self.assertEqual(args, ("shell", "input tap 540 767"))
            phase["value"] = "form"
        def wait_gone(label):
            self.assertEqual(label, "أين يصل الطلب؟")
            self.assertEqual(phase["value"], "form")
        ui = dict(psql=lambda sql: "دمشق" if "delivery_provinces" in sql else "المزة",
                  tap_clickable=tap_clickable, tap=tap_text, find=find, dump=dump,
                  nodes=lambda root: root.iter("node"), on_screen=lambda node: True,
                  center=lambda node: (540, 767), adb=adb, wait_gone=wait_gone)
        fixture = {"province": "11111111-1111-4111-8111-111111111111",
                   "area": "22222222-2222-4222-8222-222222222222"}
        with patch("android_prizes_acceptance.time", SimpleNamespace(time=lambda: clock.now, sleep=sleep)):
            AndroidPrizesAcceptance(fixture, ui).pick_place()
        self.assertEqual(selected, ["اختاري المحافظة", "دمشق"])


if __name__ == "__main__":
    unittest.main()
