"""The marketer app with 5,200 products on the Android emulator (JOURNEY_PART catalogue-5200-opens and catalogue-5200-live of
android_journey.py), against the disposable acceptance server only.

The workflow seeds the products (catalogue_5200_seed.sql), serves their images (catalogue_media_server.py) and records
every catalogue answer the server gives (catalogue_5200_probe.sql). This module drives the app through its accessibility
labels with adb, as android_journey.py does, and writes acceptance-report/catalogue-5200/report.json and report.md.

- opens: the first open (sign-in, then the complete catalogue downloaded once), the second open (force-stop, cold start
  from the saved copy: a delta only), then five cold and five warm opens; launch time (am start -W), time until the
  catalogue is usable, the server's answers, and memory (dumpsys meminfo) after each.
- live: the first open, then a product hidden, a price changed and a family's options run out on the server while the
  app is open, in the same transaction as a store-wide offer (a wide event: every card's price changes); the app returns
  from 65 s in the background (its sync trigger: workspaceSync.ts RESUME_MIN_AWAY) and must show the three changes and
  the offer on an untouched card (WIDE_PROBE) from a delta, with no full download; then the full list scrolled for 20 s
  (dumpsys gfxinfo framestats: frames, janky frames, percentiles).
  The time to fresh is measured three ways: the first delta answer on the server, the hidden product leaving the search
  left open on it (polled every half second), and all the changes confirmed. Then the app goes to the background again,
  the changes are undone and the store-wide offer ends, the system kills it (am kill, as Android does to a cached app)
  and it is opened again: a cold start from the saved copy that must bring the undone changes back from a delta.
- idle: the first open, then the app left untouched in the foreground for IDLE_S with the screen on; the server must
  see no catalogue call (only the 15-minute safety sync may come, never before 12 minutes).
Each part runs on two emulator profiles (the workflow's -memory, -cores and -prop flags): the normal one (4 GB) and a
weak phone (parts ending in -low: 2 GB, 2 cores, ro.config.low_ram and a smaller heap where the image accepts them; the
report reads back what the device actually has).
All parts look for ANRs, crashes and out-of-memory kills in logcat and for an ANR dialog on screen. Correctness fails
the part; timings and memory are reported (catalogue_device_metrics.py).
"""
import json
import os
import re
import time
from types import SimpleNamespace

from android_monthly_acceptance import require_local_stack
from catalogue_device_metrics import (classify_calls, markdown, memory_growth, numbers_in, parse_am_start, parse_gfxinfo,
                                      parse_meminfo, products_count, scan_logcat, summarize, verdicts)

HIDE, PRICE, FAMILY = "NCX00011", "NCX00022", "NCF0007"
NEW_PRICE = 987000
# Seeded prices are at most 199,000 (catalogue_5200_seed.sql) and a team's margin is a few per cent: a number at or above
# this on the card can only be the new price.
PRICE_MARK = 900000
OUT_OF_STOCK = "نفد حالياً"
# The wide event of the live change (the owner's brief: changes made during a store-wide offer must still reach the
# screen): a 4 % store-wide discount for customers and personal orders, as the console saves one and as
# scripts/perf/catalogue-delta-load.cjs measures it, started in the same transaction as the three changes. WIDE_PROBE has
# no offer of its own (catalogue_5200_seed.sql), so the offer's name on its card can only come from this event; the
# card's accessible name lists its offers («عرض «…»», cards.tsx taggedName).
WIDE_TITLE = "عرض المتجر الشامل NCW"
WIDE_OFFER = "md5('acceptance-5200:wide-offer')::uuid"
WIDE_PROBE = "NCX00033"
REPEATS = 5
AWAY_S = 65
# Under the app's earliest safety sync (12 minutes, catalogue_device_metrics.EARLIEST_SAFETY_SYNC_S) with room to spare,
# and short enough to keep the part near the owner's eight minutes a job.
IDLE_S = 300
# What the products tab draws only from a catalogue: a category's circle (its id) or a «عرض الكل», of a rail or a section.
CATALOGUE_SHOWN = re.compile(r"(?:category-[0-9a-f]{8}-|see-all)")


class AndroidCatalogue5200:
    def __init__(self, fixture, ui):
        self.fx = fixture
        self.ui = SimpleNamespace(**ui)
        require_local_stack(self.ui.API, self.ui.DB_URL)
        self.out = os.path.join(os.path.dirname(os.path.abspath(self.ui.OUT)), "catalogue-5200")
        os.makedirs(self.out, exist_ok=True)
        self.health = {"anr": [], "crash": [], "oom": [], "reclaimed": [], "anr_dialogs": 0}
        self.expected = int(self.ui.psql("select count(distinct coalesce(family_id, id)) from public.products where name like 'NCX%' or name like 'NCF%'"))
        assert self.expected >= 4600, "The 5,200-product seed is missing (%d cards): run catalogue_5200_seed.sql first" % self.expected
        assert self.ui.psql("select to_regclass('naturecare_private.acceptance_catalogue_calls') is not null") == "t", \
            "The catalogue call record is missing: run catalogue_5200_probe.sql first"

    # ---- the server's record -------------------------------------------------------------------------------------
    def watermark(self):
        return int(self.ui.psql("select coalesce(max(id), 0) from naturecare_private.acceptance_catalogue_calls"))

    def calls(self, after):
        raw = self.ui.psql("select coalesce(json_agg(c order by c.id), '[]') from (select *, (extract(epoch from at) * 1000)::bigint as at_ms "
                           "from naturecare_private.acceptance_catalogue_calls where id > %d) c" % int(after))
        return json.loads(raw or "[]")

    def wait_sync(self, after, timeout=120, quiet=4.0):
        """The answers after `after` once the app's sync settled: one answer that ends a run (a cursor, or a wide event's
        wait) and nothing new for `quiet` seconds. Returns what came, even if it never settled (the verdicts judge it)."""
        end = time.time() + timeout
        seen, changed = -1, time.time()
        rows = []
        while time.time() < end:
            rows = self.calls(after)
            if len(rows) != seen:
                seen, changed = len(rows), time.time()
            ended = any(r.get("has_cursor") or r.get("mode") == "wait" or r.get("rpc") in ("commerce_catalog", "supervisor_storefront_catalog")
                        for r in rows)
            if ended and time.time() - changed >= quiet:
                return rows
            time.sleep(0.5)
        return rows

    # ---- the device ----------------------------------------------------------------------------------------------
    def pid(self):
        return self.ui.adb("shell", "pidof " + self.ui.PKG, check=False).strip()

    def save(self, name, text):
        with open(os.path.join(self.out, name), "w") as f:
            f.write(text or "")

    def meminfo(self, label):
        text = self.ui.adb("shell", "dumpsys meminfo " + self.ui.PKG, check=False)
        self.save("meminfo-%s.txt" % label, text)
        return parse_meminfo(text)

    def am_start(self):
        return parse_am_start(self.ui.adb("shell", "am start -W -n %s/.MainActivity" % self.ui.PKG, check=False))

    def app_texts(self, root):
        """What the app shows, without what she typed: the search box keeps the code, and says nothing about the list."""
        return [t for n in self.ui.nodes(root) if n.get("package") == self.ui.PKG and n.get("class") != "android.widget.EditText"
                for t in (n.get("text") or "", n.get("content-desc") or "") if t]

    def anr_dialog(self, root):
        for n in self.ui.nodes(root):
            # The app's own error screen (DiagnosticBoundary): a crash of the interface, named as one.
            if "تعذّر عرض هذه الصفحة" in (n.get("text") or ""):
                raise AssertionError("the app crashed to its error screen «تعذّر عرض هذه الصفحة»")
            if n.get("resource-id") == "android:id/aerr_wait":
                self.health["anr_dialogs"] += 1
                self.ui.adb("shell", "input tap %d %d" % self.ui.center(n), check=False)
                return True
        return False

    def poll_usable(self, started, timeout):
        """Milliseconds from `started` until the products tab shows the catalogue (a circle of one of its categories, or a
        «عرض الكل»), or None. Opens the products tab when another tab is showing; never scrolls: with 5,200 products the
        first «عرض الكل» is below the fold, and waiting for it spent the whole 420 s on a catalogue already on screen."""
        end = time.time() + timeout
        tapped = 0.0
        while time.time() < end:
            root = self.ui.dump()
            self.anr_dialog(root)
            for n in self.ui.nodes(root):
                if CATALOGUE_SHOWN.match((n.get("resource-id") or "").split(":id/")[-1]) and self.ui.on_screen(n):
                    return int((time.time() - started) * 1000)
            if time.time() - tapped > 3:
                tab = next((n for n in self.ui.nodes(root) if "المنتجات" in (n.get("content-desc"), n.get("text"))
                            and n.get("selected") != "true" and self.ui.on_screen(n)), None)
                if tab is not None:
                    self.ui.adb("shell", "input tap %d %d" % self.ui.center(tab), check=False)
                    tapped = time.time()
            time.sleep(0.3)
        return None

    def open_full_list(self):
        """Every product, as the browser journeys open it (products-entry.cjs): «كل المنتجات» in the entry's options.
        «عرض الكل» opens the section shown, which here is the HTTP journey's collection of one product."""
        if self.ui.visible("الفلاتر والترتيب", timeout=3):
            return
        self.ui.tap("خيارات الكتالوج", exact=True, timeout=40)
        self.ui.tap("كل المنتجات", timeout=20)  # the option's label also says what it opens
        self.ui.find("الفلاتر والترتيب", timeout=30)

    def list_count(self, timeout=120):
        """The full list's result count («N منتج») once it is at least 90 % of the seeded cards, or the last count seen."""
        self.open_full_list()
        end = time.time() + timeout
        count = None
        while time.time() < end:
            root = self.ui.dump()
            self.anr_dialog(root)
            count = products_count(self.app_texts(root))
            if count is not None and count >= 0.9 * self.expected:
                return count
            time.sleep(0.5)
        return count

    def sign_in(self):
        """The prepared marketer's sign-in (android_journey.sign_in_prepared) with the time of the last tap, after which
        the app downloads her catalogue."""
        ui = self.ui
        assert "Success" in ui.sh("pm clear " + ui.PKG)
        ui.launch()
        ui.find("تسجيل الدخول", timeout=30)
        ui.type_into("رقم الموبايل", self.fx["phone"])
        ui.type_into("كلمة المرور", self.fx["password"])
        ui.hide_keyboard()
        ui.scroll_to("تسجيل الدخول")
        action = next(n for n in ui.nodes(ui.dump()) if n.get("clickable") == "true" and n.get("content-desc") == "تسجيل الدخول" and ui.on_screen(n))
        ui.adb("shell", "input tap %d %d" % ui.center(action))
        ui.pass_code("تم التحقق", "متابعة إلى التطبيق", "c5200-two-step")
        return time.time()

    def clear_logcat(self):
        self.ui.adb("logcat", "-b", "all", "-c", check=False)

    def collect_health(self, label):
        text = self.ui.adb("logcat", "-d", "-b", "all", "-v", "threadtime", check=False)
        found = scan_logcat(text, self.ui.PKG)
        for key in ("anr", "crash", "oom", "reclaimed"):
            self.health[key] += found[key]
        self.save("health-%s.txt" % label, json.dumps(found, ensure_ascii=False, indent=2))

    # ---- opens ---------------------------------------------------------------------------------------------------
    def first_open(self):
        ui = self.ui
        after = self.watermark()
        started = self.sign_in()
        ui.sh("dumpsys gfxinfo %s reset" % ui.PKG)
        usable_ms = self.poll_usable(started, timeout=420)
        rows = self.wait_sync(after, timeout=300)
        listed = self.list_count(timeout=180)
        ui.shot("c5200-first-open-list")
        assert listed and listed >= 0.9 * self.expected, "the full list shows %s of %s products" % (listed, self.expected)
        download = parse_gfxinfo(ui.sh("dumpsys gfxinfo %s" % ui.PKG))
        memory = self.meminfo("first")
        server = classify_calls(rows)
        return {"usable_ms": usable_ms, "listed": listed, "expected_cards": self.expected, "server": server, "memory": memory,
                "first_sync_after_ms": None if server["first_at_ms"] is None else int(server["first_at_ms"] - started * 1000),
                "sync_done_after_ms": None if server["last_at_ms"] is None else int(server["last_at_ms"] - started * 1000),
                "frames_while_downloading": {k: download.get(k) for k in ("total_frames", "janky_frames", "janky_pct", "p99_ms")}}

    def cold_open(self, label, sync_timeout=45):
        ui = self.ui
        ui.sh("am force-stop " + ui.PKG)
        time.sleep(1.5)
        after = self.watermark()
        started = time.time()
        launch = self.am_start()
        usable_ms = self.poll_usable(started, timeout=180)
        rows = self.wait_sync(after, timeout=sync_timeout)
        memory = self.meminfo(label)
        server = classify_calls(rows)
        return {"launch": launch, "usable_ms": usable_ms, "server": server, "memory": memory,
                "first_sync_after_ms": None if server["first_at_ms"] is None else int(server["first_at_ms"] - started * 1000),
                "sync_done_after_ms": None if server["last_at_ms"] is None else int(server["last_at_ms"] - started * 1000)}

    def warm_open(self, label):
        ui = self.ui
        before = self.pid()
        ui.adb("shell", "input keyevent KEYCODE_HOME")
        time.sleep(2)
        after = self.watermark()
        started = time.time()
        launch = self.am_start()
        usable_ms = self.poll_usable(started, timeout=60)
        # Back within 60 s: no sync is due (workspaceSync.ts RESUME_MIN_AWAY); anything the server answers still counts.
        time.sleep(3)
        rows = self.calls(after)
        memory = self.meminfo(label)
        return {"launch": launch, "usable_ms": usable_ms, "server": classify_calls(rows), "memory": memory,
                "process_restarted": bool(before) and self.pid() != before}

    def opens(self):
        self.clear_logcat()
        result = {"first": self.first_open()}
        result["second"] = self.cold_open("second", sync_timeout=90)
        self.ui.shot("c5200-second-open")
        result["cold"] = [self.cold_open("cold-%d" % (i + 1)) for i in range(REPEATS)]
        result["warm"] = [self.warm_open("warm-%d" % (i + 1)) for i in range(REPEATS)]
        result["summary"] = {kind: {"usable": summarize([r["usable_ms"] for r in result[kind]]),
                                    "launch": summarize([(r["launch"] or {}).get("total_ms") for r in result[kind]]),
                                    "pss": summarize([(r["memory"] or {}).get("total_pss_kb") for r in result[kind]]),
                                    "growth": memory_growth([(r["memory"] or {}).get("total_pss_kb") for r in result[kind]])}
                             for kind in ("cold", "warm")}
        self.collect_health("opens")
        return result

    # ---- live change and scrolling -------------------------------------------------------------------------------
    def ensure_list(self):
        """Back on the full list with its search box (the app may come back from the background on another screen)."""
        root = self.ui.dump()
        if any(n.get("class") == "android.widget.EditText" and n.get("content-desc") == "بحث" and self.ui.on_screen(n) for n in self.ui.nodes(root)):
            return
        self.poll_usable(time.time(), timeout=60)
        self.open_full_list()

    def search(self, code):
        """Types a product code into the list's search and returns the app's texts and the result count."""
        self.ensure_list()
        self.ui.type_into("بحث", code)
        self.ui.hide_keyboard()
        time.sleep(1.5)
        root = self.ui.dump()
        self.anr_dialog(root)
        texts = self.app_texts(root)
        return {"texts": texts, "count": products_count(texts)}

    def states(self):
        hidden = self.search(HIDE)
        price = self.search(PRICE)
        family = self.search(FAMILY)
        wide = self.search(WIDE_PROBE)
        prices = [n for n in numbers_in(price["texts"]) if n >= 1000]
        return {
            "wide": {"count": wide["count"], "listed": any(WIDE_PROBE in t for t in wide["texts"]),
                     "offer": any(WIDE_TITLE in t for t in wide["texts"])},
            "hidden": {"count": hidden["count"], "listed": hidden["count"] not in (None, 0) and any(HIDE in t for t in hidden["texts"]),
                       "empty": hidden["count"] == 0 or any("لا توجد منتجات مطابقة" in t for t in hidden["texts"])},
            "price": {"count": price["count"], "max": max(prices) if prices else None, "listed": any(PRICE in t for t in price["texts"])},
            "availability": {"count": family["count"], "listed": any(FAMILY in t for t in family["texts"]),
                             "out": any(OUT_OF_STOCK in t for t in family["texts"])},
        }

    def live(self):
        ui = self.ui
        self.clear_logcat()
        first = self.first_open()
        before = self.states()
        ui.shot("c5200-live-before")
        assert before["hidden"]["listed"] and before["price"]["listed"] and before["availability"]["listed"], \
            "The live-change targets are not listed before the change: %s" % json.dumps(before, ensure_ascii=False)
        assert (before["price"]["max"] or 0) < PRICE_MARK and not before["availability"]["out"] and before["wide"]["listed"] \
            and not before["wide"]["offer"], \
            "The live-change targets do not start from their seeded state: %s" % json.dumps(before, ensure_ascii=False)
        # The search stays on the product to hide, so its leaving is seen within half a second of the delta.
        self.search(HIDE)
        self.seeded_price = int(float(ui.psql("select price from public.products where name like '%s %%'" % PRICE)))
        after = self.watermark()
        ui.psql("begin; update public.products set app_published = false where name like '%s %%'; "
                "update public.products set price = %d where name like '%s %%'; "
                "update public.stock set qty = 0 where product_id in (select id from public.products where name like '%s %%'); "
                "insert into public.product_offers(id, title, kind, scope, discount_type, discount_value, starts_at, active, position, channels) "
                "values (%s, '%s', 'discount', 'all', 'percent', 4, now(), true, 5, '{customer,personal}'); commit"
                % (HIDE, NEW_PRICE, PRICE, FAMILY, WIDE_OFFER, WIDE_TITLE))
        changed = time.time()
        # Her sync trigger: back in the app after more than a minute away (no pull-to-refresh on the list).
        ui.adb("shell", "input keyevent KEYCODE_HOME")
        time.sleep(AWAY_S)
        back = time.time()
        launch = self.am_start()
        hidden_gone_ms = self.wait_gone(HIDE, back, timeout=60)
        rows = self.wait_sync(after, timeout=120)
        back_to_delta_ms = self.first_answer_after(rows, back)
        seen, visible_ms = None, None
        end = time.time() + 90
        while time.time() < end:
            seen = self.states()
            if not seen["hidden"]["listed"] and seen["hidden"]["empty"] and (seen["price"]["max"] or 0) >= PRICE_MARK and seen["availability"]["out"] \
                    and seen["wide"]["listed"] and seen["wide"]["offer"]:
                visible_ms = int((time.time() - back) * 1000)
                break
            time.sleep(3)
        ui.shot("c5200-live-after")
        self.ensure_list()
        self.ui.type_into("بحث", "")
        self.ui.hide_keyboard()
        jank = self.scroll(20)
        server = classify_calls(self.calls(after))
        killed = self.killed_reopen(before)
        self.collect_health("live")
        return {"first": first, "before": before, "after": seen, "away_s": AWAY_S, "changed_to_back_s": round(back - changed, 1),
                "launch": launch, "visible_ms": visible_ms, "hidden_gone_ms": hidden_gone_ms, "back_to_delta_ms": back_to_delta_ms,
                "server": server, "answers": rows, "killed": killed,
                "hidden": {"ok": bool(seen) and not seen["hidden"]["listed"] and seen["hidden"]["empty"],
                           "detail": "count %s" % (seen or {}).get("hidden", {}).get("count")},
                "price": {"ok": bool(seen) and (seen["price"]["max"] or 0) >= PRICE_MARK,
                          "detail": "largest amount on the card %s (was %s)" % ((seen or {}).get("price", {}).get("max"), before["price"]["max"])},
                "availability": {"ok": bool(seen) and seen["availability"]["out"],
                                 "detail": "«%s» %s" % (OUT_OF_STOCK, "shown" if seen and seen["availability"]["out"] else "missing")},
                "wide": {"ok": bool(seen) and seen["wide"]["listed"] and seen["wide"]["offer"],
                         "detail": "«%s» %s on %s" % (WIDE_TITLE, "shown" if seen and seen["wide"]["offer"] else "missing", WIDE_PROBE)},
                "jank": jank}

    def wait_gone(self, code, since, timeout):
        """Milliseconds from `since` until the open search for `code` lists nothing, or None."""
        end = time.time() + timeout
        while time.time() < end:
            root = self.ui.dump()
            self.anr_dialog(root)
            texts = self.app_texts(root)
            if not any(code in t for t in texts) and (products_count(texts) == 0 or any("لا توجد منتجات مطابقة" in t for t in texts)):
                return int((time.time() - since) * 1000)
            time.sleep(0.4)
        return None

    @staticmethod
    def first_answer_after(rows, since):
        at = [r.get("at_ms") for r in rows if r.get("at_ms") is not None and r["at_ms"] >= since * 1000]
        return int(min(at) - since * 1000) if at else None

    def killed_reopen(self, seeded):
        """The app in the background, the live change undone and the store-wide offer ended on the server, then the process killed as the system kills a
        cached app (am kill) and the app opened again: a cold start from the saved copy that must bring the undone changes
        back from a delta. `seeded` is the state before the change (states())."""
        ui = self.ui
        ui.adb("shell", "input keyevent KEYCODE_HOME")
        time.sleep(3)
        after = self.watermark()
        ui.psql("begin; update public.products set app_published = true where name like '%s %%'; "
                "update public.products set price = %d where name like '%s %%'; "
                "update public.stock set qty = 25 where product_id in (select id from public.products where name like '%s %%'); "
                "update public.product_offers set active = false where id = %s; commit"
                % (HIDE, self.seeded_price, PRICE, FAMILY, WIDE_OFFER))
        before = self.pid()
        method = "am kill"
        ui.adb("shell", "am kill " + ui.PKG, check=False)
        time.sleep(2)
        if self.pid():
            # am kill spares a process it does not judge safe to kill; kill-all reclaims every background app as low memory does.
            ui.adb("shell", "am kill-all", check=False)
            time.sleep(2)
            method = "am kill-all"
        if self.pid():
            ui.sh("am force-stop " + ui.PKG)
            time.sleep(1)
            method = "am force-stop (am kill and kill-all left it running)"
        started = time.time()
        launch = self.am_start()
        usable_ms = self.poll_usable(started, timeout=180)
        rows = self.wait_sync(after, timeout=90)
        seen, visible_ms = None, None
        end = time.time() + 90
        while time.time() < end:
            seen = self.states()
            if seen["hidden"]["listed"] and (seen["price"]["max"] or 0) < PRICE_MARK and seen["price"]["listed"] and not seen["availability"]["out"] \
                    and seen["availability"]["listed"] and seen["wide"]["listed"] and not seen["wide"]["offer"]:
                visible_ms = int((time.time() - started) * 1000)
                break
            time.sleep(3)
        ui.shot("c5200-killed-reopen")
        server = classify_calls(self.calls(after))
        return {"method": method, "pid_before": before, "launch": launch, "usable_ms": usable_ms, "server": server, "answers": rows,
                "reopen_to_delta_ms": self.first_answer_after(rows, started), "visible_ms": visible_ms, "after": seen,
                "memory": self.meminfo("killed-reopen"),
                "hidden": {"ok": bool(seen) and seen["hidden"]["listed"], "detail": "count %s" % (seen or {}).get("hidden", {}).get("count")},
                "price": {"ok": bool(seen) and seen["price"]["listed"] and (seen["price"]["max"] or 0) < PRICE_MARK,
                          "detail": "largest amount on the card %s (seeded %s)" % ((seen or {}).get("price", {}).get("max"), seeded["price"]["max"])},
                "availability": {"ok": bool(seen) and seen["availability"]["listed"] and not seen["availability"]["out"],
                                 "detail": "«%s» %s" % (OUT_OF_STOCK, "gone" if seen and not seen["availability"]["out"] else "still shown")},
                "wide": {"ok": bool(seen) and seen["wide"]["listed"] and not seen["wide"]["offer"],
                         "detail": "«%s» %s on %s" % (WIDE_TITLE, "gone" if seen and not seen["wide"]["offer"] else "still shown", WIDE_PROBE)}}

    # ---- idle in the foreground ----------------------------------------------------------------------------------
    def foreground(self):
        text = self.ui.adb("shell", "dumpsys activity activities", check=False)
        return any(self.ui.PKG in line for line in text.splitlines() if "mResumedActivity" in line or "topResumedActivity" in line)

    def idle(self):
        """The first open, a return after a minute away (which syncs), then nothing for IDLE_S with the app in the foreground
        and the screen on: no catalogue call. The return starts the window at a fresh sync: on a slow emulator the first
        open alone took ten minutes, and the 15-minute safety check fell inside the window (jobs 157261146267 and ...269)."""
        ui = self.ui
        self.clear_logcat()
        first = self.first_open()
        synced = self.watermark()
        ui.adb("shell", "input keyevent KEYCODE_HOME")
        time.sleep(AWAY_S)
        self.am_start()
        assert self.wait_sync(synced, timeout=60), "the return after a minute away asked for no sync"
        time.sleep(5)
        pid = self.pid()
        start_memory = self.meminfo("idle-start")
        after = self.watermark()
        started = time.time()
        foreground, checks = True, 0
        while time.time() - started < IDLE_S:
            time.sleep(min(30, max(0, IDLE_S - (time.time() - started))))
            checks += 1
            foreground = foreground and self.foreground()
            if self.ui.adb("shell", "dumpsys window | grep -c aerr_wait", check=False).strip() not in ("", "0"):
                self.anr_dialog(ui.dump())
        seconds = int(time.time() - started)
        rows = self.calls(after)
        ui.shot("c5200-idle-end")
        result = {"first": first, "seconds": seconds, "checks": checks, "foreground": foreground and self.foreground(),
                  "process_restarted": bool(pid) and self.pid() != pid, "server": classify_calls(rows), "answers": rows,
                  "memory": {"start": start_memory, "end": self.meminfo("idle-end")}}
        self.collect_health("idle")
        return result

    def scroll(self, seconds):
        """Flings down the full list for `seconds` and reads Android's frame statistics for that window."""
        ui = self.ui
        self.open_full_list()
        ui.sh("dumpsys gfxinfo %s reset" % ui.PKG)
        started, swipes = time.time(), 0
        while time.time() - started < seconds:
            ui.adb("shell", "input swipe 540 1650 540 450 150", check=False)
            swipes += 1
            time.sleep(0.2)
        elapsed = round(time.time() - started, 1)
        text = ui.sh("dumpsys gfxinfo %s framestats" % ui.PKG)
        self.save("gfxinfo-scroll.txt", text)
        self.anr_dialog(ui.dump())
        ui.shot("c5200-scrolled")
        return {"seconds": elapsed, "swipes": swipes, "gfxinfo": parse_gfxinfo(text)}

    # ---- the report ----------------------------------------------------------------------------------------------
    def profile(self, part):
        """What the emulator actually has: the workflow asks for a weak phone on the -low parts, and the image may refuse a
        property, so the report reads them back."""
        sh = lambda cmd: (self.ui.adb("shell", cmd, check=False) or "").strip()
        total = re.search(r"MemTotal:\s+(\d+)", sh("cat /proc/meminfo"))
        cpus = sh("nproc") or sh("grep -c ^processor /proc/cpuinfo")
        return {"name": "low" if part.endswith("-low") else "normal", "ram_mb": int(total.group(1)) // 1024 if total else None,
                "cpus": int(cpus) if cpus.isdigit() else cpus, "low_ram": sh("getprop ro.config.low_ram") or None,
                "heapgrowthlimit": sh("getprop dalvik.vm.heapgrowthlimit") or None, "heapsize": sh("getprop dalvik.vm.heapsize") or None}

    def device(self):
        api = self.ui.sh("getprop ro.build.version.sdk").strip()
        release = self.ui.sh("getprop ro.build.version.release").strip()
        model = self.ui.sh("getprop ro.product.model").strip()
        return "Android %s (API %s), %s emulator" % (release, api, model)

    def seed(self):
        raw = self.ui.psql("select json_build_object('products', (select count(*) from public.products where name like 'NCX%' or name like 'NCF%'), "
                           "'cards', (select count(distinct coalesce(family_id, id)) from public.products where name like 'NCX%' or name like 'NCF%'), "
                           "'media', (select count(*) from public.product_media m join public.products p on p.id = m.product_id where p.name like 'NCX%' or p.name like 'NCF%'), "
                           "'offers', (select count(*) from public.product_offers where title like '%تجريبي%' or title like '%تجريبية%'))")
        return json.loads(raw)

    def images(self):
        path = os.environ.get("CATALOGUE_MEDIA_LOG")
        if not path or not os.path.exists(path):
            return None
        lines = open(path).read().splitlines()
        return {"requests": len(lines), "not_found": sum(1 for l in lines if l.startswith("404"))}

    def write(self, part, key, value):
        path = os.path.join(self.out, "report.json")
        report = json.load(open(path)) if os.path.exists(path) else {}
        report.update({"part": part, "device": self.device(), "profile": self.profile(part), "seed": self.seed(), "images": self.images()})
        report[key] = value
        if key == "live":
            report["jank"] = value.pop("jank")
        report["health"] = self.health
        report["verdicts"] = [{"check": n, "ok": ok, "detail": d} for n, ok, d in verdicts(report)]
        with open(path, "w") as f:
            json.dump(report, f, ensure_ascii=False, indent=2)
        with open(os.path.join(self.out, "report.md"), "w") as f:
            f.write(markdown(report))
        failed = [v for v in report["verdicts"] if not v["ok"]]
        assert not failed, "; ".join("%s: %s" % (v["check"], v["detail"]) for v in failed)
        return report

    def run(self, part, which):
        """`which` is opens, live or idle. The report is written whatever happens, then any failed verdict fails the step."""
        # The screen stays on: an emulator that sleeps sends the app to the background mid-measure.
        self.ui.sh("svc power stayon true")
        self.ui.sh("settings put system screen_off_timeout 1800000")
        try:
            value = {"opens": self.opens, "live": self.live, "idle": self.idle}[which]()
        except Exception as problem:
            self.collect_health(which + "-failed")
            self.save("error-%s.txt" % which, repr(problem))
            raise
        report = self.write(part, which, value)
        facts = {"verdicts": "%d/%d" % (sum(1 for v in report["verdicts"] if v["ok"]), len(report["verdicts"]))}
        if which == "opens":
            facts.update({"first_usable_ms": value["first"]["usable_ms"], "second_usable_ms": value["second"]["usable_ms"],
                          "second_bytes": value["second"]["server"]["bytes"], "first_bytes": value["first"]["server"]["bytes"]})
        elif which == "live":
            facts.update({"live_visible_ms": value["visible_ms"], "hidden_gone_ms": value["hidden_gone_ms"], "live_bytes": value["server"]["bytes"],
                          "killed_reopen_visible_ms": value["killed"]["visible_ms"], "janky_pct": report["jank"]["gfxinfo"].get("janky_pct")})
        else:
            facts.update({"idle_s": value["seconds"], "idle_calls": value["server"]["calls"], "foreground": value["foreground"]})
        facts["profile"] = report["profile"]["name"]
        return facts
