from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import Mock, patch
from touch_evidence import save_touch_log, view_tags


class TouchEvidence(TestCase):
    def test_missed_tap_keeps_tags_but_redacts_the_application_log(self):
        for package in ("net.naturecare.marketer", "net.naturecare.supervisor"):
            with self.subTest(package=package), TemporaryDirectory() as out:
                adb = Mock(side_effect=["1256\n", "ReactNativeJS [home-window] capture #fc0 page 223 148\n"
                                        "ReactHost java.lang.RuntimeException: private\n at file.kt:35\n"
                                        "example@example.test 0912345678 Bearer notarealtoken password=notapassword\n"])
                save_touch_log(adb, package, out, "tap")
                self.assertEqual(adb.call_args_list[0].args, ("shell", "pidof", "-s", package))
                for flag in ("--pid=1256", "*:E", "ReactNative:V", "SurfaceMountingManager:V", "ReactHost:V"):
                    self.assertIn(flag, adb.call_args.args)
                result = (Path(out) / "tap-process.txt").read_text()
                for value in ("capture #fc0", "RuntimeException", "file.kt:35"):
                    self.assertIn(value, result)
                for value in ("private", "@", "0912345678", "notarealtoken", "notapassword"):
                    self.assertNotIn(value, result)

    def test_no_unfiltered_fallback_and_no_output_if_redaction_fails(self):
        with TemporaryDirectory() as out:
            for pid in ("", "0", "34 54", "-1"):
                adb = Mock(return_value=pid)
                save_touch_log(adb, "net.naturecare.marketer", out, "tap")
                self.assertEqual(adb.call_count, 1)
            with patch("touch_evidence.subprocess.run", side_effect=RuntimeError("private")), patch("builtins.print") as log:
                save_touch_log(Mock(side_effect=["1256", "private"]), "net.naturecare.marketer", out, "tap")
                self.assertNotIn("private", str(log.call_args))
            self.assertEqual(list(Path(out).iterdir()), [])

    def test_only_native_ids_and_bounds_for_the_selected_process(self):
        layout = "    View Hierarchy:\n      view{abcd V... 0,-5-12,6 #be2 account:private}\n    Looper (main)\n"
        dump = ("  ACTIVITY other.app/.Main pid=1256\n" + layout +
                "  ACTIVITY net.naturecare.supervisor/.Main pid=12565\n" + layout +
                "  ACTIVITY net.naturecare.supervisor/.Main pid=1256\n" + layout)
        self.assertEqual(list(view_tags(dump, "net.naturecare.supervisor", "1256")), ["      #be2 0,-5-12,6\n"])
