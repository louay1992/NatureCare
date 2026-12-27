"""Monthly missions on the actual Android app and the runner's disposable Supabase stack.

The campaign uses the owner RPCs with a real TOTP-verified Auth session. Sales and deliveries use the same
HTTP calls as the marketer and captain. PostgreSQL row locks make the admission and claim races overlap.
"""
import base64
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import re
import select
import struct
import subprocess
import time
from types import SimpleNamespace
from urllib.parse import urlparse
from uuid import UUID, uuid4


def require_local_stack(api_url, database_url):
    api, database = urlparse(api_url), urlparse(database_url)
    assert api.scheme == "http" and api.hostname in ("127.0.0.1", "localhost") and api.port == 54321, \
        "Monthly acceptance requires the isolated local API"
    assert database.scheme in ("postgres", "postgresql") and database.hostname in ("127.0.0.1", "localhost"), \
        "Monthly acceptance requires a disposable local PostgreSQL database"


def totp_code(secret, at=None):
    counter = int(time.time() if at is None else at) // 30
    key = base64.b32decode(secret.upper() + "=" * ((-len(secret)) % 8))
    digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 15
    value = struct.unpack(">I", digest[offset:offset + 4])[0] & 0x7fffffff
    return str(value % 1000000).zfill(6)


def jwt_claims(token):
    payload = token.split(".")[1]
    return json.loads(base64.urlsafe_b64decode(payload + "=" * ((-len(payload)) % 4)))


class AndroidMonthlyAcceptance:
    def __init__(self, fixture, ui):
        self.fx = fixture
        self.ui = SimpleNamespace(**ui)
        self.sale_number = 0

    def rpc(self, token, name, args):
        return self.ui.api("/rest/v1/rpc/" + name, args, token)

    def view(self, action="view", campaign=None, position=None):
        return self.rpc(self.member_token, "marketer_monthly_activity", {
            "p_action": action, "p_campaign": campaign, "p_step": position,
        })

    def strong_owner_session(self):
        # The account was created by journey.mjs in this same fresh local database. No fixture bypasses owner MFA.
        owner = self.ui.psql("select id from auth.users where email='acceptance-admin@example.test'")
        owner = str(UUID(owner))
        self.ui.psql("insert into public.subscription_owners(user_id) values('%s') on conflict do nothing" % owner)
        token = self.ui.login("acceptance-admin@example.test", self.fx["password"])
        factor = self.ui.api("/auth/v1/factors", {
            "factor_type": "totp", "friendly_name": "monthly-" + uuid4().hex[:12],
        }, token)
        challenge = self.ui.api("/auth/v1/factors/%s/challenge" % factor["id"], {}, token)
        verified = self.ui.api("/auth/v1/factors/%s/verify" % factor["id"], {
            "challenge_id": challenge["id"], "code": totp_code(factor["totp"]["secret"]),
        }, token)
        strong = verified["access_token"]
        assert jwt_claims(strong)["aal"] == "aal2", "Auth must issue a signed AAL2 JWT"
        assert self.rpc(strong, "owner_has_strong_session", {}) is True
        return strong

    def campaign(self, title, capacity=5, positions=2, reward=None):
        now = datetime.now(timezone.utc)
        config = {
            "operation": str(uuid4()), "title": title, "description": "قبول Android ببيانات معزولة",
            "starts_at": (now - timedelta(minutes=5)).isoformat(),
            "ends_at": (now + timedelta(days=1)).isoformat(),
            "claim_until": (now + timedelta(days=2)).isoformat(),
            "reward_points": 36, "reward_label": "جائزة قبول النشاط", "reward_days": 30, "capacity": capacity,
            "steps": [{"title": "طلب النشاط الأول" if i == 0 else "طلب النشاط التالي", "metric": "orders", "target": 1}
                      for i in range(positions)],
        }
        if reward:
            config.update(reward)
        campaign = self.rpc(self.owner_token, "admin_monthly_activity_save", {"p_config": config})
        self.rpc(self.owner_token, "admin_monthly_activity_set_state", {"p_campaign": campaign, "p_state": "active"})
        return str(UUID(campaign))

    def delivered_sale(self):
        self.sale_number += 1
        items = [{"product_id": self.product, "qty": 1, "profit": 2}]
        location = {"p_province": self.fx["province"], "p_area": self.fx["area"], "p_items": items}
        quote = self.rpc(self.member_token, "commerce_quote_order", location)
        order = self.rpc(self.member_token, "commerce_submit_order", {
            **location, "p_request": str(uuid4()), "p_revision": quote["revision"],
            "p_customer": {"name": "زبونة قبول النشاط " + str(self.sale_number),
                           "phone": "09440008%02d" % (40 + self.sale_number), "address": "عنوان قبول معزول"},
        })
        self.rpc(self.captain_token, "set_order_status", {"p_order": order, "p_status": "in_delivery", "p_note": None})
        self.rpc(self.captain_token, "deliver_order", {"p_order": order, "p_note": None})
        assert self.ui.psql("select status||'|'||cod_state from public.orders where id='%s'" % str(UUID(order))) == "delivered|not_due"
        return order

    def find_id(self, resource_id, timeout=20):
        deadline = time.time() + timeout
        while time.time() < deadline:
            for node in self.ui.nodes(self.ui.dump()):
                if node.get("resource-id") in (resource_id, self.ui.PKG + ":id/" + resource_id) and self.ui.on_screen(node):
                    return node
            time.sleep(0.4)
        raise AssertionError("Native monthly control is not visible: " + resource_id)

    def open_activity(self):
        if self.ui.visible("تسعير إضافات طلب", timeout=2):
            self.ui.tap("إغلاق", exact=True)
        self.ui.tap("حسابي", exact=True)
        self.ui.scroll_to("NatureCare Plus")
        self.ui.tap_clickable("NatureCare Plus")
        if self.ui.visible("أزهر مستوى جديد", timeout=5):
            self.ui.tap("متابعة", exact=True)
            self.ui.wait_gone("شاركي إنجازك")
        self.ui.scroll_to("النشاط الشهري")
        self.ui.tap("النشاط الشهري", exact=True)
        self.find_id("monthly-activity-heading")
        self.ui.find("قبول النشاط الشهري", exact=True)

    def percentage(self):
        node = self.find_id("monthly-scratch-percent")
        value = self.ui.label(node).translate(str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789"))
        match = re.search(r"(\d+)\s*[%٪]", value)
        assert match, "The native scratch percentage must be readable: " + value
        return int(match.group(1))

    def scratch_next(self):
        surface = self.find_id("monthly-scratch-surface")
        left, top, right, bottom = map(int, re.findall(r"\d+", surface.get("bounds")))
        assert right - left > bottom - top, "The mission must remain a horizontal ticket"

        def rub(x1, x2, y):
            x1, x2 = left + (right - left) * x1, left + (right - left) * x2
            y = top + (bottom - top) * y
            self.ui.adb("shell", "input swipe %d %d %d %d 260" % (x1, y, x2, y))
            time.sleep(0.3)

        rub(0.08, 0.35, 0.18)
        partial = self.percentage()
        assert 0 < partial < 60, partial
        assert self.view()["status"] == "scratch", "A partial physical stroke cannot activate the next mission"
        self.ui.shot("32d-monthly-partial-scratch")
        self.ui.save_native_state("32d-monthly-partial-scratch")
        rub(0.08, 0.35, 0.18)
        assert abs(self.percentage() - partial) <= 1, "The same surface counts only once"
        for y in (0.1, 0.24, 0.38, 0.52, 0.66, 0.80, 0.93):
            if self.view()["status"] == "active":
                break
            rub(0.04, 0.96, y)
        self.ui.find("طلب النشاط التالي", exact=True)
        assert self.view()["task"]["confirmed"] == 0, "The prior order cannot also finish the newly opened mission"
        self.ui.shot("32e-monthly-next-mission")
        return partial

    @contextmanager
    def campaign_lock(self, campaign):
        campaign = str(UUID(campaign))
        process = subprocess.Popen(["psql", self.ui.DB_URL, "-qAt", "-v", "ON_ERROR_STOP=1"],
                                   stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        command = ("begin; do $$ begin perform 1 from naturecare_private.monthly_activities "
                   "where id='%s' for update; end $$; select 'monthly-locked';\n" % campaign)
        process.stdin.write(command)
        process.stdin.flush()
        try:
            ready, _, _ = select.select([process.stdout], [], [], 10)
            assert ready and process.stdout.readline().strip() == "monthly-locked", "PostgreSQL did not acquire the fixture row lock"
            yield
        finally:
            if process.poll() is None:
                try:
                    _, error = process.communicate("commit;\n\\q\n", timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.communicate()
                    raise AssertionError("The fixture locker could not release its transaction")
                assert process.returncode == 0, error

    def race(self, campaign, first, second):
        with ThreadPoolExecutor(max_workers=2) as pool:
            with self.campaign_lock(campaign):
                calls = [pool.submit(first), pool.submit(second)]
                deadline = time.time() + 10
                waiting = 0
                while time.time() < deadline:
                    waiting = int(self.ui.psql(
                        "select count(*) from pg_stat_activity where wait_event_type='Lock' "
                        "and position('marketer_monthly_activity' in query)>0"
                    ))
                    if waiting >= 2:
                        break
                    time.sleep(0.05)
                assert waiting >= 2, "Both real PostgREST transactions must reach the held PostgreSQL row"
                assert not any(call.done() for call in calls), "A locked monthly operation must still be waiting"
            return [call.result(timeout=20) for call in calls]

    def run(self):
        require_local_stack(self.ui.API, self.ui.DB_URL)
        assert self.ui.adb("shell", "getprop", "ro.kernel.qemu").strip() == "1", "Native monthly acceptance requires a disposable emulator"
        assert self.ui.psql("select count(*) from naturecare_private.monthly_activities where state='active'") == "0"
        self.owner_token = self.strong_owner_session()
        self.member_token = self.ui.login(self.fx["phone"] + "@sales.naturecare.local", self.fx["password"])
        email = self.ui.psql("select email from public.captains where id='%s'" % str(UUID(self.fx["captain"])))
        self.captain_token = self.ui.login(email, self.fx["password"])
        self.product = self.ui.psql(
            "select i.product_id from public.order_items i join public.orders o on o.id=i.order_id "
            "join public.marketer_memberships m on m.id=o.membership_id "
            "where m.auth_user_id='%s' order by i.id limit 1" % str(UUID(self.fx["deviceUser"]))
        )
        campaign = self.campaign("قبول النشاط الشهري")
        self.ui.start_recording("32-monthly-native-journey")
        try:
            self.open_activity()
            self.ui.tap("ابدئي النشاط", exact=True)
            self.ui.find("طلب النشاط الأول", exact=True)
            self.ui.shot("32a-monthly-first-mission")
            self.delivered_sale()
            self.ui.scroll_to("تحديث التقدّم")
            self.ui.tap("تحديث التقدّم", exact=True)
            self.ui.find("أحسنتِ، اكتملت المهمة", exact=True)
            self.ui.shot("32b-monthly-completion")
            self.ui.tap("اكشفي المهمة 02", exact=True)
            self.ui.wait_gone("أحسنتِ، اكتملت المهمة")
            self.find_id("monthly-scratch-surface")
            self.ui.shot("32c-monthly-covered")
            partial = self.scratch_next()
            self.delivered_sale()
            self.ui.scroll_to("تحديث التقدّم")
            self.ui.tap("تحديث التقدّم", exact=True)
            self.ui.find("أحسنتِ، اكتملت المهمة", exact=True)
            self.ui.tap("اكتشفي جائزتكِ", exact=True)
            self.ui.wait_gone("أحسنتِ، اكتملت المهمة")
            self.ui.tap("اكشفي الجائزة", exact=True)
            self.ui.find("استلمي جائزتك", exact=True)
            self.ui.shot("32f-monthly-prize")
            claims = self.race(campaign, lambda: self.view("claim", campaign), lambda: self.view("claim", campaign))
            assert claims[0]["status"] == claims[1]["status"] == "claimed"
            assert claims[0]["reward"] == claims[1]["reward"], "Concurrent claims return the same stable receipt"
            receipt = str(UUID(claims[0]["reward"]["id"]))
            self.ui.tap("استلمي جائزتك", exact=True)
            self.ui.find("تم استلام الجائزة", exact=True)
            self.ui.shot("32g-monthly-claimed")
            count = self.ui.psql("select count(*) from naturecare_private.marketer_point_adjustments where operation_id='%s' and points=36" % receipt)
            assert count == "1", "The two real PostgreSQL claims and the app replay credit only once"
            proof = self.ui.psql(
                "select count(distinct x.id) from naturecare_private.monthly_activity_members e "
                "cross join lateral jsonb_array_elements(e.claim_proof) s "
                "cross join lateral jsonb_array_elements_text(s->'orders') x(id) where e.id='%s'" % receipt
            )
            assert proof == "2", "Each mission retained a separate delivered order"
            self.ui.adb("shell", "am force-stop " + self.ui.PKG)
            self.ui.launch()
            self.ui.find_home()
            self.open_activity()
            self.ui.find("تم استلام الجائزة", exact=True)
            assert not self.ui.visible("أحسنتِ، اكتملت المهمة", timeout=1)
            self.ui.shot("32h-monthly-reopened-receipt")
        finally:
            self.ui.stop_recording()
        self.rpc(self.owner_token, "admin_monthly_activity_set_state", {"p_campaign": campaign, "p_state": "closed"})
        last_place = self.campaign("قبول آخر مكان", capacity=1, positions=1)
        competitor = self.ui.login("0933000111@sales.naturecare.local", "Her-own-pass9")
        def join(token):
            return self.rpc(token, "marketer_monthly_activity", {"p_action": "start", "p_campaign": last_place, "p_step": None})
        joined = self.race(last_place, lambda: join(self.member_token), lambda: join(competitor))
        assert sorted(row["status"] for row in joined) == ["active", "full"], "Exactly one real transaction reserves the final place"
        assert self.ui.psql("select count(*) from naturecare_private.monthly_activity_members where campaign_id='%s'" % last_place) == "1"
        return {"campaign": campaign, "partial_scratch_percent": partial, "delivered_orders": 2,
                "concurrent_claims": 2, "point_awards": 1, "last_place_transactions": 2, "last_place_reserved": 1,
                "owner_mfa": "real Auth TOTP aal2", "reopened_receipt": True,
                "visual_acceptance": "Review Android screenshots for connected Arabic glyphs and foil holes beneath the finger"}
