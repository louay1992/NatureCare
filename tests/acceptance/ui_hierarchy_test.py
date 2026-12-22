import os
import unittest

from ui_hierarchy import parse_hierarchy

WHOLE = "<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation=\"0\"><node text=\"كل المنتجات\" bounds=\"[0,0][10,10]\" /></hierarchy>"


class HierarchyTest(unittest.TestCase):
    def test_a_whole_dump_is_read(self):
        self.assertEqual([n.get("text") for n in parse_hierarchy(WHOLE + "\n").iter("node")], ["كل المنتجات"])

    def test_a_dump_cut_short_anywhere_or_missing_is_taken_again(self):
        for end in range(len(WHOLE)):
            self.assertIsNone(parse_hierarchy(WHOLE[:end]))
        self.assertIsNone(parse_hierarchy(None))
        self.assertIsNone(parse_hierarchy("cat: /sdcard/ui.xml: No such file or directory"))

    def test_both_journeys_read_the_screen_through_it(self):
        for name in ("android_journey.py", "supervisor_journey.py"):
            with open(os.path.join(os.path.dirname(__file__), name), encoding="utf-8") as f:
                body = f.read().split("def dump():", 1)[1].split("\ndef ", 1)[0]
            self.assertIn("root = parse_hierarchy(xml)", body, name)
            self.assertNotIn("ET.fromstring(xml", body, name)


if __name__ == "__main__":
    unittest.main()
