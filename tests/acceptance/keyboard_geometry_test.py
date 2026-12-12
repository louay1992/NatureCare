import unittest
import xml.etree.ElementTree as ET
from keyboard_geometry import keyboard_content_top, keyboard_hide_control


class KeyboardGeometryTest(unittest.TestCase):
    def test_android15_transparent_window_uses_visible_content_inset(self):
        observed = """Window #7 Window{b2b2be7 u0 InputMethod}:
    mGivenContentInsets=[0,1505][0,0] mGivenVisibleInsets=[0,1505][0,0]
    mHasSurface=true isReadyForDisplay()=true
    Frames: parent=[0,128][1080,2400] frame=[0,128][1080,2400]
    isVisible=true
"""
        self.assertEqual(keyboard_content_top(observed), 1633)

    def test_older_frame_format_and_hidden_window(self):
        hidden = "Window #1 Window{a u0 InputMethod}: mHasSurface=true mFrame=[0,100][1080,2400] isVisible=false\n"
        visible = "Window #2 Window{b u0 InputMethod}: mHasSurface=true mFrame=[0,1600][1080,2400] isVisible=true\n"
        self.assertEqual(keyboard_content_top(hidden + visible), 1600)

    def test_unmeasured_keyboard_fails_instead_of_inventing_an_edge(self):
        with self.assertRaises(ValueError):
            keyboard_content_top("Window #2 Window{b u0 Application}: mHasSurface=true frame=[0,10][1080,2400] isVisible=true")

    def test_ime_hide_control_uses_the_system_window_instead_of_the_apps_back(self):
        root = ET.fromstring('''<displays><node package="net.naturecare.marketer" content-desc="رجوع" clickable="true" enabled="true" bounds="[912,149][1038,275]" />
          <node package="com.android.systemui" resource-id="com.android.systemui:id/back" content-desc="Back" enabled="true" bounds="[50,2280][180,2390]" /></displays>''')
        self.assertEqual(keyboard_hide_control(root).get("package"), "com.android.systemui")

    def test_missing_or_clipped_system_hide_control_never_invents_a_tap(self):
        root = ET.fromstring('''<displays><node package="net.naturecare.marketer" content-desc="Hide keyboard" enabled="true" bounds="[50,80][150,180]" />
          <node resource-id="com.android.systemui:id/back" enabled="true" bounds="[50,2390][180,2280]" /></displays>''')
        self.assertIsNone(keyboard_hide_control(root))

    def test_named_ime_hide_control_must_be_enabled_and_belong_to_the_ime(self):
        root = ET.fromstring('''<displays><node package="com.google.android.inputmethod.latin" content-desc="Hide keyboard" enabled="false" bounds="[50,2280][180,2390]" />
          <node package="com.google.android.inputmethod.latin" content-desc="إخفاء لوحة المفاتيح" enabled="true" bounds="[50,2280][180,2390]" /></displays>''')
        self.assertEqual(keyboard_hide_control(root).get("content-desc"), "إخفاء لوحة المفاتيح")


if __name__ == "__main__":
    unittest.main()
