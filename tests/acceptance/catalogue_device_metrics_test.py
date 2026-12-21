"""catalogue_device_metrics.py on recorded adb output and server rows (no emulator, no server)."""
import unittest

from catalogue_device_metrics import (classify_calls, markdown, memory_growth, numbers_in, parse_am_start, parse_gfxinfo,
                                      parse_meminfo, percentile, products_count, scan_logcat, summarize, verdicts)

PKG = "net.naturecare.marketer"

MEMINFO = """Applications Memory Usage (in Kilobytes):
Uptime: 812345 Realtime: 812345

** MEMINFO in pid 4321 [net.naturecare.marketer] **
                   Pss  Private  Private  SwapPss      Rss     Heap     Heap     Heap
                 Total    Dirty    Clean    Dirty    Total     Size    Alloc     Free
                ------   ------   ------   ------   ------   ------   ------   ------
  Native Heap    61234    61100        0        0    63000    98304    70123    28181
  Dalvik Heap    12001    11900        0        0    15000    24576    13456    11120
 Dalvik Other     3000     2900        0        0     4000
        Stack     1500     1500        0        0     1510
       .so mmap    9000      800     5000        0    30000
        TOTAL   180000   120000    20000        0   260000   122880    83579    39301

 App Summary
                       Pss(KB)                        Rss(KB)
                        ------                         ------
           Java Heap:    14812                          21000
         Native Heap:    61100                          63000
                Code:    25000                          60000
               Stack:     1500                           1510
            Graphics:    40000                          40000
       Private Other:     4000
              System:    33588
             Unknown:                                    5000

           TOTAL PSS:   180000            TOTAL RSS:   260000       TOTAL SWAP PSS:        0
"""

GFXINFO = """Applications Graphics Acceleration Info:
Uptime: 912345 Realtime: 912345

** Graphics info for pid 4321 [net.naturecare.marketer] **

Stats since: 123456789ns
Total frames rendered: 1200
Janky frames: 150 (12.50%)
Janky frames (legacy): 400 (33.33%)
50th percentile: 9ms
90th percentile: 19ms
95th percentile: 28ms
99th percentile: 61ms
Number Missed Vsync: 3
Number High input latency: 40
Number Slow UI thread: 77
Number Slow bitmap uploads: 2
Number Slow issue draw commands: 15
Number Frame deadline missed: 120
HISTOGRAM: 5ms=10 6ms=20
---PROFILEDATA---
Flags,FrameTimelineVsyncId,IntendedVsync,Vsync,InputEventReceived,AnimationStart,PerformTraversalsStart,DrawStart,FrameDeadline,FrameStartTime,FrameInterval,SyncQueued,SyncStart,IssueDrawCommandsStart,SwapBuffers,FrameCompleted,DequeueBufferDuration,QueueBufferDuration,GpuCompleted,SwapBuffersCompleted,DisplayPresentTime,CommandSubmissionCompleted,
0,1,1000000000,1000000000,0,1000500000,1001000000,1002000000,1016000000,1000000000,16666666,1003000000,1003100000,1004000000,1005000000,1010000000,1000,2000,1009000000,1009500000,0,1009000000,
0,2,1016666666,1016666666,0,1017000000,1018000000,1019000000,1033000000,1016666666,16666666,1020000000,1020100000,1021000000,1025000000,1046666666,1000,2000,1040000000,1041000000,0,1041000000,
1,3,1033333333,1033333333,0,1034000000,1035000000,1036000000,1050000000,1033333333,16666666,1037000000,1037100000,1038000000,1039000000,2033333333,1000,2000,1040000000,1041000000,0,1041000000,
0,4,1050000000,1050000000,0,1051000000,1052000000,1053000000,1067000000,1050000000,16666666,1054000000,1054100000,1055000000,1056000000,1850000000,1000,2000,1058000000,1059000000,0,1059000000,
---PROFILEDATA---
"""

AM_START = """Starting: Intent { cmp=net.naturecare.marketer/.MainActivity }
Status: ok
LaunchState: COLD
Activity: net.naturecare.marketer/.MainActivity
TotalTime: 1834
WaitTime: 1850
Complete
"""


class MeminfoTest(unittest.TestCase):
    def test_reads_the_app_summary_and_the_heaps_allocated(self):
        m = parse_meminfo(MEMINFO)
        self.assertEqual(m["pid"], 4321)
        self.assertEqual(m["total_pss_kb"], 180000)
        self.assertEqual(m["total_rss_kb"], 260000)
        self.assertEqual(m["java_heap_kb"], 14812)
        self.assertEqual(m["native_heap_kb"], 61100)
        self.assertEqual(m["graphics_kb"], 40000)
        self.assertEqual(m["native_heap_alloc_kb"], 70123)
        self.assertEqual(m["dalvik_heap_alloc_kb"], 13456)

    def test_an_app_that_is_not_running_gives_no_numbers(self):
        m = parse_meminfo("No process found for: net.naturecare.marketer\n")
        self.assertIsNone(m["total_pss_kb"])
        self.assertIsNone(m["java_heap_kb"])

    def test_older_output_without_the_summary_falls_back_to_the_table_total(self):
        self.assertEqual(parse_meminfo("  Native Heap  100 90 0 0 120 200 150 50\n        TOTAL   5555   4444\n")["total_pss_kb"], 5555)


class GfxinfoTest(unittest.TestCase):
    def test_reads_androids_summary(self):
        g = parse_gfxinfo(GFXINFO)
        self.assertEqual((g["total_frames"], g["janky_frames"], g["janky_pct"]), (1200, 150, 12.5))
        self.assertEqual((g["p50_ms"], g["p90_ms"], g["p95_ms"], g["p99_ms"]), (9, 19, 28, 61))
        self.assertEqual(g["slow_ui_thread"], 77)
        self.assertEqual(g["frame_deadline_missed"], 120)

    def test_measures_the_profiled_frames_and_skips_flagged_ones(self):
        p = parse_gfxinfo(GFXINFO)["profile"]
        # Three unflagged frames: 10 ms, 30 ms and 800 ms; the flagged 1,000 ms frame is not a scroll frame.
        self.assertEqual(p["frames"], 3)
        self.assertEqual(p["max_ms"], 800.0)
        self.assertEqual(p["over_700ms"], 1)
        self.assertEqual(p["over_16ms"], 2)
        self.assertEqual(p["p50_ms"], 30.0)

    def test_no_frames_is_no_profile(self):
        self.assertIsNone(parse_gfxinfo("Total frames rendered: 0\n")["profile"])

    def test_percentile_is_nearest_rank(self):
        self.assertEqual(percentile([5, 1, 3, 2, 4], 50), 3)
        self.assertEqual(percentile(list(range(1, 101)), 99), 99)
        self.assertIsNone(percentile([], 90))


class AmStartTest(unittest.TestCase):
    def test_reads_the_launch(self):
        self.assertEqual(parse_am_start(AM_START), {"status": "ok", "launch_state": "COLD", "total_ms": 1834, "wait_ms": 1850})

    def test_a_failed_start_has_no_times(self):
        self.assertEqual(parse_am_start("Error: Activity not started\n")["total_ms"], None)


class LogcatTest(unittest.TestCase):
    def test_finds_anr_crash_and_low_memory_kill_of_the_app_only(self):
        text = "\n".join([
            "12-21 10:00:00.000  1000  1100 I ActivityManager: Start proc 4321:net.naturecare.marketer/u0a123 for top-activity",
            "12-21 10:00:01.000  1000  1100 E ActivityManager: ANR in net.naturecare.marketer (net.naturecare.marketer/.MainActivity)",
            "12-21 10:00:01.100  1000  1100 I am_anr  : [0,4321,net.naturecare.marketer,550026822,Input dispatching timed out]",
            "12-21 10:00:02.000  4321  4321 E AndroidRuntime: FATAL EXCEPTION: main",
            "12-21 10:00:02.000  4321  4321 E AndroidRuntime: Process: net.naturecare.marketer, PID: 4321",
            "12-21 10:00:02.001  4321  4321 E AndroidRuntime: java.lang.OutOfMemoryError: Failed to allocate a 1048592 byte allocation",
            "12-21 10:00:03.000   300   300 I lowmemorykiller: Kill 'net.naturecare.marketer' (4321), uid 10123, oom_score_adj 0 to free 180000kB",
            "12-21 10:00:04.000  1000  1100 E ActivityManager: ANR in com.android.systemui",
            "12-21 10:00:05.000  5555  5555 E AndroidRuntime: Process: com.other.app, PID: 5555",
            "12-21 10:00:06.000  1000  1100 I ActivityManager: Force stopping net.naturecare.marketer appid=10123 user=0: from pid 2000",
            "12-21 10:00:06.100  1000  1100 I ActivityManager: Killing 4321:net.naturecare.marketer/u0a123 (adj 0): stop net.naturecare.marketer due to from pid 2000",
        ])
        found = scan_logcat(text, PKG)
        self.assertEqual(len(found["anr"]), 2)
        self.assertEqual(len(found["crash"]), 1)
        self.assertEqual(len(found["oom"]), 2, "the OutOfMemoryError of its pid and the low-memory kill")

    def test_a_clean_log_and_force_stops_find_nothing(self):
        text = ("12-21 10:00:06.000  1000  1100 I ActivityManager: Force stopping net.naturecare.marketer appid=10123 user=0: from pid 2000\n"
                "12-21 10:00:07.000  4321  4400 I ReactNativeJS: catalogue ready\n")
        self.assertEqual(scan_logcat(text, PKG), {"anr": [], "crash": [], "oom": []})


class NumbersTest(unittest.TestCase):
    def test_reads_latin_and_arabic_digits_with_separators(self):
        self.assertEqual(numbers_in(["سعر الشركة، 1,085,700 ل.س", "١٢٣٬٤٥٦ ل.س", "NCX00022 كريم"]), [1085700, 123456, 22])

    def test_the_result_count(self):
        self.assertEqual(products_count(["الفلاتر والترتيب", "4612 منتج"]), 4612)
        self.assertEqual(products_count(["٠ منتج"]), 0)
        self.assertIsNone(products_count(["4612 منتجات في التصنيف"]))

    def test_summary(self):
        self.assertEqual(summarize([3, None, 1, 2]), {"n": 3, "median": 2, "min": 1, "max": 3})
        self.assertEqual(summarize([]), {"n": 0, "median": None, "min": None, "max": None})


class MemoryGrowthTest(unittest.TestCase):
    MB = 1024

    def test_a_steady_rise_at_every_open_is_unbounded(self):
        g = memory_growth([150 * self.MB, 175 * self.MB, 200 * self.MB, 225 * self.MB, 250 * self.MB])
        self.assertTrue(g["monotonic"])
        self.assertTrue(g["unbounded"])
        self.assertEqual(g["growth_kb"], 100 * self.MB)

    def test_a_plateau_or_one_jump_is_not(self):
        self.assertFalse(memory_growth([150 * self.MB, 260 * self.MB, 255 * self.MB, 262 * self.MB, 258 * self.MB])["unbounded"])
        self.assertFalse(memory_growth([150 * self.MB, 151 * self.MB, 152 * self.MB, 153 * self.MB, 154 * self.MB])["unbounded"],
                         "a rise of a few MB is noise, however steady")

    def test_too_few_opens_are_not_judged(self):
        self.assertFalse(memory_growth([1, 2 * self.MB * 1024])["unbounded"])


def row(**kw):
    base = {"rpc": "catalogue_sync", "complete": False, "has_cursor": True, "mode": None, "cards": 0, "patch_rows": 0, "removed": 0,
            "bytes": 100, "full_docs": 0, "ms": 5, "page_kind": "first", "at_ms": 1000}
    base.update(kw)
    return base


class CallsTest(unittest.TestCase):
    def test_a_complete_set_is_a_full_download(self):
        rows = [row(complete=True, cursor_null=True, cards=1500, has_cursor=False, bytes=3_000_000, at_ms=1000),
                row(complete=True, page_kind="page", cards=1500, has_cursor=False, bytes=3_000_000, at_ms=2000),
                row(complete=True, page_kind="page", cards=1600, bytes=3_100_000, at_ms=3000, full_docs=1)]
        c = classify_calls(rows)
        self.assertTrue(c["full_download"])
        self.assertEqual((c["complete_calls"], c["delta_calls"], c["complete_cards"]), (3, 0, 4600))
        self.assertEqual((c["first_at_ms"], c["last_at_ms"]), (1000, 3000))
        self.assertEqual(c["server_full_docs"], 1)

    def test_a_delta_and_its_repair_are_not(self):
        c = classify_calls([row(patch_rows=3, removed=1, bytes=900), row(page_kind="cards", cards=1, bytes=2000, has_cursor=False)])
        self.assertFalse(c["full_download"])
        self.assertEqual((c["delta_calls"], c["patch_rows"], c["removed"], c["delta_cards"], c["bytes"]), (2, 3, 1, 1, 2900))
        self.assertEqual(c["page_kinds"], ["cards", "first"])

    def test_the_old_full_read_is_a_full_download(self):
        self.assertTrue(classify_calls([row(rpc="commerce_catalog", complete=True)])["full_download"])
        self.assertEqual(classify_calls([row(rpc="commerce_catalog", complete=True)])["legacy_full_reads"], 1)


def report(second_rows, cold_pss=(200000,) * 5, warm_pss=(210000,) * 5, live_ok=True, health=None):
    opens = {"first": {"usable_ms": 30000, "listed": 4612, "server": classify_calls([row(complete=True, cursor_null=True, cards=4600)])},
             "second": {"usable_ms": 2500, "server": classify_calls(second_rows)},
             "cold": [{"server": classify_calls([row()]), "memory": {"total_pss_kb": v}} for v in cold_pss],
             "warm": [{"server": classify_calls([]), "memory": {"total_pss_kb": v}, "process_restarted": False} for v in warm_pss]}
    live = {"server": classify_calls([row(patch_rows=2, removed=1)]), "hidden": {"ok": live_ok, "detail": "count 0"},
            "price": {"ok": True, "detail": "1085700"}, "availability": {"ok": True, "detail": "shown"}}
    return {"part": "catalogue-5200", "opens": opens, "live": live, "health": health or {"anr": [], "crash": [], "oom": [], "anr_dialogs": 0}}


class VerdictsTest(unittest.TestCase):
    def failing(self, r):
        return [name for name, ok, _ in verdicts(r) if not ok]

    def test_a_healthy_run_passes_every_check(self):
        self.assertEqual(self.failing(report([row(patch_rows=1)])), [])

    def test_a_second_open_that_downloads_everything_fails(self):
        self.assertIn("second open is a delta, never a full download", self.failing(report([row(complete=True, cursor_null=True)])))
        self.assertIn("second open is a delta, never a full download", self.failing(report([row(rpc="commerce_catalog", complete=True)])))

    def test_a_second_open_with_no_sync_at_all_fails(self):
        self.assertIn("second open is a delta, never a full download", self.failing(report([])))

    def test_memory_that_climbs_at_every_open_fails(self):
        failing = self.failing(report([row()], cold_pss=(150000, 180000, 210000, 240000, 270000)))
        self.assertEqual(failing, ["memory does not grow without bound across cold opens"])

    def test_a_live_change_not_shown_fails(self):
        self.assertEqual(self.failing(report([row()], live_ok=False)), ["the hidden product leaves the list"])

    def test_an_anr_or_crash_fails(self):
        failing = self.failing(report([row()], health={"anr": ["ANR in net.naturecare.marketer"], "crash": [], "oom": ["Kill"], "anr_dialogs": 1}))
        self.assertEqual(failing, ["no ANR («isn't responding»)", "no out-of-memory kill", "no ANR dialog on screen"])

    def test_the_markdown_lists_every_open_and_verdict(self):
        text = markdown(report([row()]))
        self.assertIn("| second (cold, saved copy) |", text)
        self.assertIn("| cold 5 |", text)
        self.assertIn("| second open is a delta, never a full download | ✅ |", text)


if __name__ == "__main__":
    unittest.main()
