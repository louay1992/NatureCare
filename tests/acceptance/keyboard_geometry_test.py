import unittest
from keyboard_geometry import keyboard_content_top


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

    def test_hidden_ime_surface_does_not_count_as_a_visible_keyboard(self):
        with self.assertRaises(ValueError):
            keyboard_content_top("Window #2 Window{b u0 InputMethod}: mHasSurface=true frame=[0,1600][1080,2400] Surface: shown=false isVisible=true")


if __name__ == "__main__":
    unittest.main()
