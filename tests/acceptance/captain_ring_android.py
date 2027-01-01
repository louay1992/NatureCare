"""The ring of a fast order's offer on a real Android: the phone locked and silent and the app closed, until he answers.

The owner's rule (29 December 2026): an offer rings on the captain's phone outside the app for one full minute without a
break, on a silent phone and on «do not disturb» too. Only accepting or declining ends it sooner; opening the phone does not.

The app, the phone's own rules (its lock, its services, its notices) and the server are the real ones, on a disposable
Supabase stack. Only Google's delivery is played: what the server hands to it (express-ring.ts) is given to the app's
receiver the way Google Play services gives it, with the few seconds of allowance that come with an urgent message.
Every name is synthetic, and nothing here reaches a real service.

Every case stands alone and they all run, so one run tells of every fault it finds.

Usage: captain_ring_android.py <apk> <output dir> <part> [<case> …]     (the parts and their cases stand at the end)
An emulator without hardware acceleration needs ACCEPTANCE_PATIENCE (how many times longer to wait) and
ACCEPTANCE_ALLOWANCE (the allowance in milliseconds; Google's own is ten seconds).
"""
from datetime import datetime
from functools import cache
import hashlib
from itertools import cycle
import json
import os
from pathlib import Path
import re
import secrets
from shlex import quote
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
import traceback
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from uuid import uuid4
import zipfile
import zlib

from ui_hierarchy import close_emulator_dialog, parse_hierarchy, type_in_focus

API = os.environ['API_URL']
DB = os.environ['DB_URL']
PUB = os.environ['PUBLISHABLE_KEY']
SERVICE = os.environ['SERVICE_KEY']
ROOT = Path(__file__).resolve().parents[2]
PACKAGE = 'net.naturecare.delivery.captain.preview'
RING = 'net.naturecare.captain.installer.ring'
# What the app remembers of its push identity and of the offers that ring.
KEPT = f'/data/data/{PACKAGE}/shared_prefs'
PASSWORD = 'CaptainRingFixture229'
PHONE = '0990000229'
ADMIN, SUPERVISOR = 'captain-ring-administration@example.test', 'captain-ring-supervisor@example.test'
CAPTAIN = f'{PHONE}@captain.local'
WAREHOUSE, CAPTAIN_ID, PRODUCT = [str(uuid4()) for _ in range(3)]
INSTALLATION, SECRET = str(uuid4()), secrets.token_hex(32)
PIN = '2914'
# An ordinary delivery in his area. A fast one is worth twice as much to him, and the customer pays the difference.
FEE = 10000
for address in (API, DB):
    if urlsplit(address).hostname not in ('localhost', '127.0.0.1', '::1'):
        raise RuntimeError('Only a local acceptance stack is supported')
APK, OUT, PART, ONLY = sys.argv[1], Path(sys.argv[2]), sys.argv[3], sys.argv[4:]
OUT.mkdir(parents=True, exist_ok=True)
PATIENCE, ALLOWANCE = float(os.environ.get('ACCEPTANCE_PATIENCE', '1')), int(os.environ.get('ACCEPTANCE_ALLOWANCE', '10000'))
log = []


def note(text):
    print(text, flush=True)
    log.append(text)


# The server ------------------------------------------------------------------------------------------------------------

def call(path, value, token=None, key=PUB):
    headers = {'apikey': key, 'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = f'Bearer {token}'
    request = Request(API + path, data=json.dumps(value).encode(), headers=headers)
    try:
        with urlopen(request, timeout=30) as result:
            body = result.read()
            return json.loads(body) if body.strip() else None
    except HTTPError as error:
        raise RuntimeError(f'{path}: {error.code} {error.read().decode(errors="replace")}') from None


def rpc(name, values, token):
    return call(f'/rest/v1/rpc/{name}', values, token, SERVICE if token == SERVICE else PUB)


def sql(query):
    return subprocess.check_output(['psql', DB, '-X', '-v', 'ON_ERROR_STOP=1', '-Atq', '-c', query], text=True).strip()


def signed_in(email):
    return call('/auth/v1/token?grant_type=password', {'email': email, 'password': PASSWORD})['access_token']


# send-push, without the network: express-ring.ts decides, fcm.ts writes the message, and what would go to Google comes out.
SENDER = """
import { readFileSync } from 'node:fs';
const { ringOffer, endOffer, validOffer, validOfferEnd } = await import('./supabase/functions/_shared/express-ring.ts');
const { dataMessage } = await import('./supabase/functions/_shared/fcm.ts');
const { said, reach } = JSON.parse(readFileSync(0, 'utf8'));
let made;
const phones = { send: async (device, payload) => { made = dataMessage(device, payload, true); return { ok: true }; }, remove: async () => {} };
const answer = async () => ({ data: reach, error: null });
if (!(said.kind === 'express_offer_end' ? validOfferEnd : validOffer)(said)) throw Error('send-push would refuse this message');
if (said.kind === 'express_offer_end') await endOffer(said, { ...phones, devices: answer });
else await ringOffer(said.order_id, said.captain_id, { ...phones, reach: answer });
console.log(JSON.stringify(made));
"""


class World:
    """A captain on shift in one area, and a marketer whose customers pay for the fast delivery: express-fixture.cjs, on a real server."""

    def __init__(self):
        def account(email, **more):
            return call('/auth/v1/admin/users', {'email': email, 'password': PASSWORD, 'email_confirm': True, **more}, SERVICE, SERVICE)['id']

        admin, supervisor, self.captain = account(ADMIN), account(SUPERVISOR), account(CAPTAIN)
        sql(f"""
            insert into public.admins(email,auth_user_id) values ('{ADMIN}','{admin}');
            insert into public.products(id,name,price,cost) values ('{PRODUCT}','صابون الغار',100000,40000);
            insert into public.warehouses(id,name) values ('{WAREHOUSE}','مستودع الرنين');
            insert into public.captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee)
                values ('{CAPTAIN_ID}','كابتن الرنين','{PHONE}','{CAPTAIN}','{WAREHOUSE}','{self.captain}',0);
            insert into public.stock(warehouse_id,product_id,qty) values ('{WAREHOUSE}','{PRODUCT}',500);
            insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone)
                values ('{supervisor}','{uuid4()}','{admin}','supervisor','سلمى','0911000229');
            create or replace function naturecare_private.express_local_time() returns timestamp language sql stable
                as $$ select timestamp '2026-12-16 12:00' $$;
            insert into public.settings(key,value) values ('currency','ل.س') on conflict (key) do update set value=excluded.value;
            create table if not exists naturecare_private.acceptance_pushes(id bigint generated always as identity primary key, message jsonb not null);
            create or replace function naturecare_private.queue_push(p_message jsonb) returns void language sql security definer set search_path = ''
                as $$ insert into naturecare_private.acceptance_pushes(message) values (p_message) $$;""")
        boss = signed_in(ADMIN)

        def save(kind, data, key=None):
            return rpc('commerce_save', {'p_kind': kind, 'p_id': key, 'p_data': data}, boss)

        self.province = save('province', {'name': 'دمشق'})
        category = save('category', {'name': 'العناية'})
        save('limits', {'min': 5, 'max': 15})
        self.area = save('area', {'name': 'المزة', 'province_id': self.province, 'delivery_fee': FEE})
        rpc('save_captain_areas', {'p_captain': CAPTAIN_ID, 'p_add': [self.area], 'p_remove': []}, boss)
        team = save('team', {'name': 'فريق الرنين', 'join_code': 'RING2026', 'supervisor_email': SUPERVISOR, 'default_margin': 10})
        save('product', {'category_id': category, 'profit_cap': 20, 'published': True, 'description': 'x',
                         'media': [{'kind': 'image', 'url': 'https://images.example/soap.png', 'role': 'card'}]}, PRODUCT)
        request = str(uuid4())
        names = ('p_request', 'p_role', 'p_name', 'p_phone', 'p_province', 'p_team')
        marketer = rpc('staff_prepare', dict(zip(names, (request, 'marketer', 'ميرا', '0900000229', self.province, team))), boss)['email']
        user = account(marketer, app_metadata={'nc_staff_request': request, 'sales_role': 'marketer'})
        member = sql(f"select id from public.marketer_memberships where auth_user_id='{user}'")
        rpc('admin_approve_marketer_membership', {'p_member': member, 'p_expected_team': team}, boss)
        self.marketer = signed_in(marketer)
        sql(f"""insert into naturecare_private.otp_verified_sessions(session_id,user_id)
            select id,user_id from auth.sessions where user_id='{user}' on conflict do nothing""")
        rpc('express_admin', {'p_action': 'save', 'p_data': {'area': self.area, 'enabled': True, 'starts': 0, 'closes': 1440, 'duration': 90, 'travel': 30,
                                                             'reply': 5, 'depart': 20, 'customer_wait': 5, 'capacity': 9, 'backups': []}}, boss)
        self.boss, self.session = boss, signed_in(CAPTAIN)
        rpc('express_captain', {'p_action': 'shift', 'p_data': {'areas': [self.area], 'minutes': 240}}, self.session)
        self.policy = rpc('express_areas', {}, self.marketer)[self.area]
        self.customers = 0
        note('Server: a captain on shift in one area, a marketer, and customers who pay twice the delivery for a fast order.')

    def offer(self, seconds):
        """A marketer sends a fast order, and the server offers it to him. It waits `seconds` for his answer."""
        self.customers += 1
        items = [{'product_id': PRODUCT, 'qty': 1, 'profit': 10}]
        quoted = rpc('commerce_quote_order_v2', {'p_province': self.province, 'p_area': self.area, 'p_items': items, 'p_options': {}}, self.marketer)
        order = rpc('express_submit', {
            'p_request': str(uuid4()), 'p_revision': quoted['revision'], 'p_province': self.province, 'p_area': self.area, 'p_items': items,
            'p_customer': {'name': 'زبونة التجربة', 'phone': f'0933000{self.customers:03d}', 'address': 'شارع التجربة 1', 'note': ''}, 'p_supervisor': False,
            'p_service': {'payer': 'customer', 'extra': FEE, 'method': 'seller', 'updated': self.policy['updated'], 'total': quoted['total'] + FEE}, 'p_options': {},
        }, self.marketer)
        sql(f"update naturecare_private.express_contract set offered_until=now()+interval '{seconds} seconds' where id='{order}'")
        return order

    def told(self, order, kind):
        """What the server gives to Google about this order, from the request of its own trigger to the message of its own code."""
        said = json.loads(sql(f"select message from naturecare_private.acceptance_pushes where message->>'order_id'='{order}' and message->>'kind'='{kind}' order by id desc limit 1"))
        reach = rpc('express_ring_devices', {'p_captain': CAPTAIN_ID, 'p_except': said.get('except')}, SERVICE) if kind == 'express_offer_end' \
            else rpc('express_ring_reach', {'p_order': order, 'p_captain': CAPTAIN_ID}, SERVICE)
        assert reach, f'the server would tell no phone of {kind}'
        made = subprocess.run(['node', '--input-type=module', '-e', SENDER], input=json.dumps({'said': said, 'reach': reach}), cwd=ROOT, text=True, capture_output=True)
        assert made.returncode == 0, made.stderr
        return json.loads(made.stdout)['data']

    def number(self, order):
        return sql(f"select order_no from public.orders where id='{order}'")

    def withdraws(self, order):
        rpc('cancel_order', {'p_order': order, 'p_note': 'طلبت الزبونة إلغاءه'}, self.boss)

    def phase(self, order):
        return sql(f"select phase from naturecare_private.express_contract where id='{order}'")

    def rang(self, order):
        """Whether the phone told the server that it rings."""
        return sql(f"select count(*) from naturecare_private.express_rings where sale='{order}' and rang_at is not null") == '1'

    def ties(self):
        """This phone belongs to his account and says that it rings, as after signing in on a package with Google's notices."""
        binding = rpc('native_device_action', {'p_id': INSTALLATION, 'p_scope': 'captain', 'p_secret_hash': hashlib.sha256(SECRET.encode()).hexdigest(),
                                               'p_action': 'bind', 'p_token': 'acceptance-' + INSTALLATION, 'p_user': self.captain, 'p_captain': CAPTAIN_ID}, SERVICE)['binding_id']
        assert rpc('captain_enable_ring', {'p_installation': INSTALLATION, 'p_binding': binding}, self.session) is True
        return binding


# The phone -------------------------------------------------------------------------------------------------------------

def adb(*args, check=True, timeout=90):
    return subprocess.run(['adb', *args], text=True, capture_output=True, errors='replace', timeout=timeout * PATIENCE, check=check).stdout


def shell(command, check=False):
    return adb('shell', command, check=check)


@cache
def android():
    """The phone's Android, by its API level. Android 11 (30) is the oldest that is tried here, and it says some of the same things in other words."""
    return int(shell('getprop ro.build.version.sdk'))


def wait(what, asks, seconds=20, every=0.25):
    """Until `asks` answers with something, which it gives back. `what` is said when it never does."""
    end = time.monotonic() + seconds * PATIENCE
    while True:
        answer = asks()
        if answer:
            return answer
        if time.monotonic() > end:
            raise AssertionError(f'{what}: not within {seconds * PATIENCE:.0f} seconds')
        time.sleep(every)


def picture(name):
    """Taken by the emulator, not by the phone: a slow one is busy with its own `screencap` for most of a ringing minute."""
    with tempfile.TemporaryDirectory() as folder:
        adb('emu', 'screenrecord', 'screenshot', folder)
        shutil.move(wait('a picture', lambda: list(Path(folder).glob('*.png')))[0], OUT / f'{name}.png')


def front():
    """What stands before his eyes, and whether the phone is locked behind it."""
    said = shell("dumpsys activity activities | grep -E 'ResumedActivity|mKeyguardShowing='")
    top = re.search(r'topResumedActivity=\S+ \S+ (\S+)' if android() > 30 else r'\bResumedActivity: \S+ \S+ (\S+)', said)
    return top.group(1).split('/')[-1] if top else '', 'mKeyguardShowing=true' in said


def awake():
    return 'mWakefulness=Awake' in shell('dumpsys power | grep mWakefulness=')


def players():
    """The alarm sounds that play now: (whose, what kind)."""
    return re.findall(r'type:(\S+) u/pid:(\d+)/\d+ state:started', shell("dumpsys audio | grep 'AudioPlaybackConfiguration.*usage=USAGE_ALARM'"))


def rings():
    """The app itself sounds on the alarm stream, which neither the silent mode nor «do not disturb» holds back."""
    return any(kind.endswith('AudioTrack') and user == UID for kind, user in players())


def played(user):
    """When the alarm sounds of one part of the phone began and ended, the last of them last. The phone itself keeps this log of its players."""
    all_of_them = {}
    for line in shell("dumpsys audio | grep 'player piid:'").splitlines():
        if not (it := re.match(r'\s*(\d\d-\d\d [\d:]+) (?:new |releasing )?player piid:(\d+)(.*)', line)):
            continue
        at, said = datetime.strptime('2024-' + it[1], '%Y-%m-%d %H:%M:%S:%f').timestamp(), it[3]
        one = all_of_them.setdefault(it[2], {'began': None, 'ended': None, 'alarm': False, 'user': None})
        if whose := re.search(r' uid/pid:(\d+)/', said):
            one['user'] = whose[1]
        one['alarm'] |= 'usage=USAGE_ALARM' in said
        if re.search('(event|state):started', said):
            one['began'], one['ended'] = one['began'] or at, None
        elif one['began'] and (it[0].strip().split(' ')[2] == 'releasing' or re.search('(event|state):(paused|stopped)', said)):
            one['ended'] = one['ended'] or at
    return [(one['began'], one['ended']) for one in all_of_them.values() if one['user'] == user and one['alarm'] and one['began']]


def goes_on(after):
    """Nothing but his answer ends the ring early: it plays, or it has played its minute to the end by now, as on a slow phone."""
    assert played(UID), 'it never rang'
    began, ended = played(UID)[-1]
    assert ended is None or ended - began > 55, f'{after} silenced it after {ended - began:.1f} seconds'


def shakes():
    """The phone shakes with it, as an alarm does."""
    if android() < 31:
        now = shell("dumpsys vibrator | grep mCurrentVibration=")
        return 'Usage=ALARM' in now and f' uid: {UID},' in now
    now = shell('dumpsys vibrator_manager').partition('CurrentVibration:')[2].partition('NextVibration:')[0]
    return 'status = running' in now and f'uid={UID},' in now and 'mUsage=ALARM' in now


def cards():
    """The notices of the app: channel, title, text and the number of its buttons."""
    found = []
    for part in shell('dumpsys notification --noredact').split('NotificationRecord(')[1:]:
        if f'pkg={PACKAGE} ' not in part[:200]:
            continue
        said = {k: (re.search(rf'android\.{k}=\S+ \((.*?)\)\n', part) or [None, ''])[1] for k in ('title', 'text')}
        found.append((re.search(r'channel=(\S+)', part)[1], said['title'], said['text'], int((re.search(r'actions=(\d+)', part) or [0, 0])[1])))
    return found


def card(channel='express_ring'):
    return next((c for c in cards() if c[0] == channel), None)


def titled(words, channel=None):
    return any(c[1] == words and (channel is None or c[0] == channel) for c in cards())


def missed():
    """How many offers the phone says that he missed."""
    return sum(c[1] == 'فاتك ' + NAME for c in cards())


def misses(before):
    """The offer ended without his answer: its card says so for a few seconds and goes, and an ordinary notice stays."""
    wait('what he missed', lambda: missed() > before, 70)
    wait('the place of the card empty again', lambda: not card() and not card('express_ring_phone'), 12)


def heads_up():
    """Where the phone shows a card over whatever stands there: left, top, right and bottom. Its window covers the screen, and only the card in it takes his touch."""
    quiet = 'inputConfig=NOT_FOCUSABLE ' if android() > 30 else r'canReceiveKeys=false'
    it = re.search(quiet + r'.*touchableRegion=\[([1-9]\d*),(\d+)\]\[(\d+),(\d+)\]', shell("dumpsys input | grep 'name=.* NotificationShade[},]'"))
    return tuple(map(int, it.groups())) if it else None


def button(nth):
    """Where his finger meets a button of that card, counted from the left: 0 or 1. A clock runs on the card, so uiautomator never finds it at
    rest, and the places are those of Android's own drawing, in points from its left and lower edges."""
    dense, card = density(), heads_up()
    places, high = ((95, 186), 34) if android() > 30 else ((104, 299), 40)
    return card and (card[0] + round(places[nth] * dense), card[3] - round(high * dense))


def press(nth, rests=1.5):
    """His finger on it. A new question does not listen in its first moment, and the phone draws a card nearly a second after it has it: a touch
    before that falls on the old one."""
    wait('the card over the app', lambda: button(nth))
    time.sleep(rests)
    x, y = wait('the card over the app', lambda: button(nth))
    shell(f'input tap {x} {y}')


def corner(image, across, down):
    """The points of a picture as the emulator writes it (PNG), from its upper left corner as far as asked: a list of rows, and the bytes of one point."""
    wide, _, depth, kind = struct.unpack('>IIBB', image[16:26])
    each, packed, here = {2: 3, 6: 4}[kind], b'', 8
    assert depth == 8, 'another kind of picture'
    while here < len(image):
        size, name = struct.unpack('>I4s', image[here:here + 8])
        packed += image[here + 8:here + 8 + size] if name == b'IDAT' else b''
        here += size + 12
    line, span = 1 + wide * each, across * each
    packed, rows, above = zlib.decompressobj().decompress(packed, down * line), [], bytes(span + each)
    for n in range(down):
        way, row = packed[n * line], bytearray(each) + packed[n * line + 1:n * line + 1 + span]
        for i in range(each, len(row) if way else 0):
            left, up, both = row[i - each], above[i], above[i - each]
            if way == 4:
                a, b, c = abs(up - both), abs(left - both), abs(left + up - 2 * both)
                left = left if a <= b and a <= c else up if b <= c else both
            row[i] = (row[i] + (left if way in (1, 4) else up if way == 2 else (left + up) // 2)) & 255
        rows.append(row[each:])
        above = row
    return rows, each


def inked(nth):
    """The place of a button and what the phone draws there, point by point. Nothing while the card or the words of that button are not there."""
    at = button(nth)
    if not at:
        return None
    with tempfile.TemporaryDirectory() as folder:
        adb('emu', 'screenrecord', 'screenshot', folder)
        image = wait('a picture', lambda: list(Path(folder).glob('*.png')))[0].read_bytes()
    (x, y), across, along = at, round(30 * density()), round(9 * density())
    rows, each = corner(image, x + across, y + along)
    drawn = b''.join(row[(x - across) * each:] for row in rows[y - along:])
    return (at, drawn) if len({drawn[i:i + each] for i in range(0, len(drawn), each)}) > 4 else None


def at_rest(nth, after=None):
    """The same button in two looks one after the other. After a touch its words are others than those that he touched."""
    look = inked(nth)
    if look and (not after or look[1] != after[1]) and look == inked(nth):
        return look


@cache
def density():
    return int(re.findall(r'\d+', shell('wm density'))[-1]) / 160


def born(channel='express_ring'):
    """When the phone first showed the notice that it shows now: one that comes back after it was swept away is a new one."""
    for part in shell('dumpsys notification --noredact').split('NotificationRecord(')[1:]:
        if f'pkg={PACKAGE} ' in part[:200] and f'channel={channel}' in part:
            return int(re.search(r'mCreationTimeMs=(\d+)', part)[1])


def on_the_lock():
    """The middle of the folded card on the lock screen, from the phone's own account of what it draws there."""
    mine = shell('dumpsys activity service com.android.systemui/.SystemUIService NotificationStackScrollLayout').partition(f'Notification: 0|{PACKAGE}|')[2]
    row = re.search(r'ExpandableNotificationRow\{\w+ \S+ \S+ (\d+),\d+-(\d+),', mine)
    at = re.search(r'ViewState \{.*? height: (\d+),.*? gone: false, hidden: false, mAlpha: 1\.0,.*? mYTranslation: ([\d.]+)', mine)
    return ((int(row[1]) + int(row[2])) // 2, round(float(at[2]) + int(at[1]) / 2)) if row and at else None


def boxes(activity):
    """Everything in sight on a page of the app, from the lowest up: its flags, its name, its left, top, width and height. A page that counts
    every second is never at rest, and uiautomator reads no other."""
    found, above = [], []
    for line in shell(f'dumpsys activity {PACKAGE}/{activity}').splitlines():
        it = re.match(r'( +)\S+\{\w+ (\S+) \S+ (-?\d+),(-?\d+)-(-?\d+),(-?\d+)(?: #\w+ app:id/(\w+))?', line)
        if not it:
            continue
        deep, flags, *sides, name = len(it[1]), it[2], *map(int, it.groups()[2:6]), it[7]
        while above and above[-1][0] >= deep:
            above.pop()
        left, top = (above[-1][1] + sides[0], above[-1][2] + sides[1]) if above else (sides[0], sides[1])
        seen = flags[0] == 'V' and (not above or above[-1][3])
        above.append((deep, left, top, seen))
        if seen:
            found.append((flags, name, left, top, sides[2] - sides[0], sides[3] - sides[1]))
    return found


def views():
    """What he can press on the page over the lock, by its name: left, top, width and height."""
    return {name: tuple(place) for flags, name, *place in boxes(f'{RING}.RingActivity') if name}


def own():
    """The two buttons of the card that the open app shows by itself, the right one first: over everything else, side by side, and wide. The
    five places of the bar at the foot are narrower."""
    seen = boxes('.MainActivity')
    pair = [tuple(place) for flags, name, *place in seen if flags[6] == 'C'][-2:]
    if len(pair) == 2 and pair[0][1] == pair[1][1] and pair[0][0] > pair[1][0] and pair[1][2] * 4 > seen[0][4]:
        return pair


def press_own(nth):
    x, y, w, h = wait('the card in the app', own)[nth]
    time.sleep(0.8)
    shell(f'input tap {x + w // 2} {y + h // 2}')


def touch(name):
    """His finger on a button of the page. He has seen it: neither the page nor a new question listens in its first moment, and a button that
    the page does not show yet has no size."""
    x, y, w, h = wait(f'«{name}» on the page', lambda: (at := views().get(name)) and at[2] and at)
    time.sleep(0.8)
    shell(f'input tap {x + w // 2} {y + h // 2}')


def leaf():
    """Where the leaf hangs and where the flower waits for it, in pixels: LeafMotion.lay in RingLeaf.kt."""
    x, y, w, h = wait('the leaf', lambda: views().get('nc_ring_leaf'))
    dense = density()
    wide, room = w / dense, h / dense
    flower = max(92, min((room - 16) / 1.83, wide * 0.66, 380 if wide > 460 else 270))
    high = max(80, min(flower * 0.86, (380 if wide > 460 else 270) * 0.84))
    heart = max((room - (0.95 * flower + 16 + high)) / 2, 0) + flower / 2
    return x + w // 2, round(y + (heart + 0.45 * flower + 16 + high / 2) * dense), round(y + (heart + 0.1995 * flower) * dense)


def on_page():
    """The phone has opened the page over its lock by itself, and he sees it. A slow phone lays a page out more than a second before it draws it,
    and until then the lock has his finger and his keys. The page then tells what is on it once it is free again: by that time it listens."""
    wait('the page over the lock', lambda: awake() and front() == (f'{RING}.RingActivity', True), 25)
    since = time.monotonic()
    wait('the page under his finger', lambda: '.RingActivity' in shell("dumpsys input | grep -A 2 'FocusedWindows:'"))
    note(f'    The page has his finger and his keys {time.monotonic() - since:.1f} s after the phone put it in front.')
    wait('the leaf on it', lambda: 'nc_ring_leaf' in views())


def sleeps():
    """The phone lies there, dark and locked."""
    shell('input keyevent KEYCODE_SLEEP')
    wait('a sleeping, locked phone', lambda: not awake() and front()[1])


def closed():
    """The app is not running, as after the phone has cleaned up behind it. Never by force: Android then keeps its messages back until it is opened again."""
    shell('input keyevent KEYCODE_HOME')
    wait('the closed app', lambda: not shell(f'am kill {PACKAGE}; pidof {PACKAGE}').strip(), 60, 1)


def opens():
    """He opens the phone: with his finger from the lock screen, or after the page has asked for it. The numbers are typed once the phone asks for them."""
    if not awake():
        shell('input keyevent KEYCODE_WAKEUP')
    for _ in range(4):
        if not front()[1]:
            return
        shell('wm dismiss-keyguard')
        time.sleep(1.5 * PATIENCE)
        if LOCKED:
            shell(f'input text {PIN}; input keyevent KEYCODE_ENTER')
            time.sleep(PATIENCE)
    assert not front()[1], 'the phone did not open'


class Listening:
    """Follows the phone's sound while a case runs: whether the ring plays, several times a second (less often on a slow phone, which
    it would hold up), and how strong it leaves the phone's mixer, every 50 milliseconds (its «signal power history», which holds the
    last ten seconds)."""
    LOOP = """i=0; touch /data/local/tmp/listening; while [ -e /data/local/tmp/listening ]; do
      echo "@ $(date '+%m-%d %H:%M:%S.%3N') $(dumpsys audio | grep -cE 'type:SOUND u/pid:USER/[0-9]+ state:started.*usage=USAGE_ALARM')"
      if [ $((i % 5)) = 0 ]; then dumpsys media.audio_flinger | sed -n '/resolution: 50.0/,/sum(/p'; fi
      i=$((i+1)); sleep PAUSE; done"""

    def __init__(self, sound='android.media.AudioTrack', user=None):
        self.plays, self.strength = [], {}
        loop = self.LOOP.replace('SOUND', sound).replace('USER', user or UID).replace('PAUSE', str(0.2 * min(PATIENCE, 3)))
        self.process = subprocess.Popen(['adb', 'shell', loop], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, errors='replace')
        self.thread = threading.Thread(target=self.follow, daemon=True)
        self.thread.start()

    @staticmethod
    def moment(text):
        return datetime.strptime('2024-' + text, '%Y-%m-%d %H:%M:%S.%f').timestamp()

    def follow(self):
        for line in self.process.stdout:
            if line.startswith('@ '):
                _, day, hour, count = line.split()
                self.plays.append((self.moment(f'{day} {hour}'), count != '0'))
            elif it := re.match(r'\s+(\d\d-\d\d [\d:.]+): (.*?)(?:\] sum.*)?$', line):
                values = [float(v) for v in it[2].replace('[', ' ').split()]
                if len(values) >= len(self.strength.get(it[1], [])):
                    self.strength[it[1]] = values

    def ringing(self):
        return bool(self.plays) and self.plays[-1][1]

    @staticmethod
    def ends():
        """The loop runs in the phone: ending adb alone would leave it there, and it would hold up every case after this one."""
        shell('rm -f /data/local/tmp/listening')

    def stop(self):
        self.ends()
        try:
            self.process.wait(10 * PATIENCE)
        except subprocess.TimeoutExpired:
            self.process.kill()
        self.thread.join(10)
        return self

    def longest_break(self):
        """The longest silence between the first and the last sound that it heard, in seconds."""
        heard = [at for at, plays in self.plays if plays]
        assert heard, 'the ring was never heard'
        first, last = heard[0], heard[-1]
        broken = max((b[0] - a[0] for a, b in zip(self.plays, self.plays[1:]) if first <= a[0] and b[0] <= last and not (a[1] and b[1])), default=0)
        silent, longest, until = 0, 0, first
        for at, values in sorted((self.moment(t), v) for t, v in self.strength.items()):
            if at < first or at > last:
                continue
            silent += max(0, at - until - 0.05)  # nothing was written down
            for value in values:
                silent = silent + 0.05 if value < -60 else 0
                longest = max(longest, silent)
            until = at + 0.05 * len(values)
        return max(broken, longest)


# Getting ready ---------------------------------------------------------------------------------------------------------

answers = []  # what uiautomator said at every reading


def screen(held=False):
    """A screen of the app at rest, as uiautomator reads it: after a second in which nothing changes, and it gives up after ten. The page of a
    fast order counts two times down, each at its own moment, so that second hardly ever comes. `held` stops the app for that second, and lets it
    go in time to be read: uiautomator waits five seconds for its answer. It stops when uiautomator is there and the app has joined it: an app
    that already stands still then is not known to uiautomator, which ends after the second without a page."""
    hold = (f'& U=$!; while kill -0 $U && ! dumpsys accessibility | grep -q "Ui Automation"; do sleep 0.1; done; sleep 0.4; P=$(pidof {PACKAGE}) && kill -STOP $P '
            '&& log -t ring-read stands && sleep 3 && kill -CONT $P && log -t ring-read runs && echo held $P; wait') if held else ''
    said = shell(f'rm -f /sdcard/ring.xml; uiautomator dump /sdcard/ring.xml 2>&1 {hold}').strip()
    answers.append(f'{"held" if held else "as it is"}: {said}')
    assert not held or re.search(r'^held \d+$', said, re.M), f'the app was not held for its page to be read: {said}'
    root = parse_hierarchy(adb('exec-out', 'cat /sdcard/ring.xml', check=False))
    return None if root is None or close_emulator_dialog(root, adb) else root


def read():
    return wait('a screen at rest', lambda: [root for root in [screen()] if root is not None])[0]


def found(name, field=False, held=False):
    """The middle of what the app shows under this name: its words, its label or its testID. A field stands under the words of its title."""
    root = screen(held)
    for node in root.iter('node') if root is not None else ():
        if field and node.get('class') != 'android.widget.EditText':
            continue
        if name in (node.get('text'), node.get('content-desc'), node.get('hint'), node.get('resource-id', '').split(':id/')[-1]):
            left, top, right, bottom = map(int, re.findall(r'\d+', node.get('bounds')))
            if right > left and bottom > top:
                return (left + right) // 2, (top + bottom) // 2


def tap(name, seconds=45, field=False):
    x, y = wait(f'«{name}» in the app', lambda: found(name, field), seconds)
    shell(f'input tap {x} {y}')


def prepare():
    """The app on the phone, and he has signed in to it."""
    global UID, world
    world = World()
    with zipfile.ZipFile(APK) as package:
        inside = b''.join(package.read(name) for name in package.namelist() if name.endswith('.dex') or name.startswith('assets/'))
    assert not re.search(rb'https://[a-z0-9]{20}\.supabase\.co', inside), 'this package would speak to a real server'
    assert b'http://10.0.2.2:54321/functions/v1/' in inside, 'the ring of this package does not speak to the local server'
    adb('root')
    adb('wait-for-device')
    adb('install', '-r', '-g', APK, timeout=240)
    UID = re.search(rf'package:{re.escape(PACKAGE)} uid:(\d+)', shell(f'pm list packages -U {PACKAGE}'))[1]
    shell('settings put system screen_off_timeout 600000; settings put secure lock_screen_lock_after_timeout 0; input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard')
    shell(f'am start -W -n {PACKAGE}/.MainActivity')
    for name, value in (('رقم الموبايل', PHONE), ('كلمة المرور', PASSWORD)):
        tap(name, 90, field=True)
        time.sleep(1)
        type_in_focus(value, adb=adb, dump=read, sleep=time.sleep, label=name, clear=30)
        if re.search(r'mInputShown=true|mImeWindowVis=3', shell('dumpsys input_method')):
            shell('input keyevent KEYCODE_BACK')
    tap('ادخل إلى حسابي')
    wait('his day in the app', lambda: found('dashboard-screen'), 90)
    ties(world.ties())


def hushes():
    """His phone has a lock, is on silent, and is not to be disturbed."""
    silence = 'cmd audio set-ringer-mode SILENT' if android() > 30 else 'cmd media_session volume --stream 2 --set 0'
    shell(f'locksettings set-pin {PIN}; {silence}; cmd notification set_dnd priority')


def ties(binding):
    """The app knows this phone and its captain, as after he has signed in on a package that Google's notices reach. A preview package has none."""
    closed()
    kept = ''.join(f'<string name="{name}">{value}</string>' for name, value in (
        ('installation_id', INSTALLATION), ('secret', SECRET), ('token', 'acceptance-' + INSTALLATION), ('account_id', world.captain), ('binding_id', binding)))
    with tempfile.NamedTemporaryFile('w', suffix='.xml') as file:
        file.write(f"<?xml version='1.0' encoding='utf-8' standalone='yes' ?><map>{kept}<boolean name=\"pending_unbind\" value=\"false\" /></map>")
        file.flush()
        adb('push', file.name, '/data/local/tmp/ring.xml')
    shell(f'mv /data/local/tmp/ring.xml {KEPT}/native-push-v1.xml && chown $(stat -c %u:%g {KEPT}) {KEPT}/native-push-v1.xml '
          f'&& chmod 660 {KEPT}/native-push-v1.xml && restorecon {KEPT}/native-push-v1.xml', check=True)


def network(on, loses=False):
    """No way to the server: what a phone without a network answers at once, or a network that `loses` what is sent and says nothing."""
    none, silent = (f'OUTPUT -p tcp --dport 54321 -j {how}' for how in ('REJECT --reject-with icmp-net-unreachable', 'DROP'))
    shell('; '.join(f'while iptables -D {rule} 2>/dev/null; do :; done' for rule in (none, silent)) if on else f'iptables -I {silent if loses else none}')


def left_cards():
    """The cards of the ring that are on the phone."""
    return any(c[0].startswith('express_ring') for c in cards())


def leaves_by_itself(seconds):
    """Whether the card of an answered offer goes by itself within `seconds`. The server knows his answer a moment before the app reads the
    server's word and takes its card away."""
    end = time.monotonic() + seconds * PATIENCE
    while left_cards():
        if time.monotonic() > end:
            return False
        time.sleep(0.25)
    return True


def calm():
    """Whatever an earlier case left behind is gone: nothing rings, and the open phone shows its first screen. An app that is ended in the middle
    of its work is brought back by Android, with its card, seconds later and in the next case: so it is ended only when its card stays, and the
    next case waits until it has come back and gone quiet."""
    network(True)
    shell(f'dumpsys deviceidle unforce; dumpsys battery reset; appops set --uid {PACKAGE} USE_FULL_SCREEN_INTENT allow; pm grant {PACKAGE} android.permission.POST_NOTIFICATIONS')
    if not leaves_by_itself(6):
        shell(f'rm -f {KEPT}/express-ring-v1.xml; kill -9 $(pidof {PACKAGE})')
        quiet = [time.monotonic()]

        def stays_quiet():
            if left_cards():
                quiet[0] = time.monotonic()
            return time.monotonic() - quiet[0] > 6
        wait('silence before the case', stays_quiet, 30)
    opens()
    shell('cmd statusbar collapse; input keyevent KEYCODE_HOME')


def gives(message, allowed=True):
    """Google Play services hands the message over. An urgent one lets the app start a service for a few seconds."""
    extras = ' '.join(f'--es {name} {quote(value)}' for name, value in message.items())
    allow = f'cmd deviceidle tempwhitelist -d {ALLOWANCE} {PACKAGE}; ' if allowed else ''
    subprocess.Popen(['adb', 'shell', f'{allow}am broadcast --receiver-foreground -a com.google.android.c2dm.intent.RECEIVE '
                      f'-n {PACKAGE}/com.google.firebase.iid.FirebaseInstanceIdReceiver --es from acceptance --es google.message_id {uuid4()} {extras}'],
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def offered(seconds, allowed=True):
    """The server offers him a fast order, and its message reaches his phone."""
    order = world.offer(seconds)
    gives(world.told(order, 'express_offer'), allowed)
    return order


# The cases -------------------------------------------------------------------------------------------------------------
# Each one ends with what the server holds, because that is what the captain's touch is for.

PAGE = f'{RING}.RingActivity'
NAME = 'طلب سريع في المزة'


def silent(what):
    wait(f'silence after {what}', lambda: not rings(), 3)


def whole_minute():
    """The app closed, the phone locked, dark and in deep sleep, silent and on «do not disturb»: it lights up and rings a full
    minute. Opening the phone and reading the order does not silence it. Then it is quiet, and can be answered until its time ends."""
    closed()
    sleeps()
    shell('dumpsys battery unplug; dumpsys deviceidle force-idle')
    listening, before = Listening(), missed()
    began = time.monotonic()
    order = offered(110)
    on_page()
    note(f'  the page was there {time.monotonic() - began:.1f} seconds after the message')
    assert titled(NAME, 'express_ring') and shakes(), 'it does not shake'
    time.sleep(2 * PATIENCE)  # the page comes out of the dark
    picture('minute-1-over-the-lock')
    wait('what the server knows of the ring', lambda: world.rang(order), 15)
    touch('nc_ring_read')
    opens()
    wait('the order in the app', lambda: front()[0].startswith('.MainActivity'))
    time.sleep(3)
    picture('minute-2-the-order')
    assert listening.ringing(), 'opening the phone silenced the ring'
    shell('input keyevent KEYCODE_HOME')
    wait('the end of its minute', lambda: not listening.ringing(), 75)
    longest, (began, ended) = listening.stop().longest_break(), played(UID)[-1]
    note(f'  it rang {ended - began:.1f} seconds, and its longest break lasted {longest:.2f} seconds')
    assert 58.5 <= ended - began <= 61.5, 'not a full minute'
    assert longest <= 1.3, 'the ring had a break in it'
    assert world.phase(order) == 'offered' and card()[3] == 2, 'he can no longer answer from the card'
    picture('minute-3-quiet')
    misses(before)


def accepted_by_the_leaf():
    """The app closed and the phone locked: he lifts the leaf into the flower, and the order is his. The phone stays locked until he opens it."""
    closed()
    sleeps()
    order = offered(150)
    on_page()
    x, hangs, heart = leaf()
    time.sleep(0.8)
    shell(f'input swipe {x} {hangs} {x} {heart} {round(500 * PATIENCE)}')
    wait('his acceptance on the server', lambda: world.phase(order) == 'accepted', 12)
    silent('his acceptance')
    wait('what he reads', lambda: titled('صار الطلب معك', 'express_ring'))  # the server has his answer a moment before the phone has the server's
    assert front() == (PAGE, True)
    picture('leaf-1-his')
    touch('nc_ring_later')
    wait('the lock screen', lambda: front()[0] != PAGE)
    assert front()[1], 'the phone opened by itself'
    wait('what stays on the phone', lambda: titled(f'الطلب {world.number(order)} معك'))
    picture('leaf-2-locked')


def declined_after_the_question():
    """A touch of the leaf only asks him, and «رجوع» puts the question down: it goes on ringing. «أعتذر عنه» asks as well, and his yes gives the order back."""
    sleeps()
    order = offered(150)
    on_page()
    x, hangs, _ = leaf()
    time.sleep(0.8)
    shell(f'input tap {x} {hangs}')
    wait('the question', lambda: titled('تقبل هذا الطلب؟', 'express_ring'))
    picture('question-1-accept')
    touch('nc_ring_back')
    wait('the offer again', lambda: titled(NAME, 'express_ring'))
    goes_on('the question whether he accepts')
    touch('nc_ring_decline')
    wait('the question', lambda: titled('تعتذر عن هذا الطلب؟', 'express_ring'))
    picture('question-2-decline')
    goes_on('the question whether he declines')
    assert world.phase(order) == 'offered', 'a question answered for him'
    touch('nc_ring_yes')
    wait('his refusal on the server', lambda: world.phase(order) == 'review', 12)
    silent('his refusal')
    wait('the lock screen', lambda: front()[0] != PAGE)
    assert front()[1]


def withdrawn():
    """The office takes the order back while the phone rings: it is silent at once, and says why."""
    sleeps()
    order = offered(150)
    on_page()
    world.withdraws(order)
    gives(world.told(order, 'express_offer_end'))
    wait('why it stopped', lambda: titled('سُحب هذا الطلب', 'express_ring'))
    silent('the withdrawal')
    picture('withdrawn')
    touch('nc_ring_later')
    wait('what stays on the phone', lambda: titled('سُحب الطلب السريع في المزة'))


def without_network():
    """His answer does not leave a phone without a network: within seconds he reads that, the order is not said to be his, and he answers again.
    The network that comes back loses everything for four seconds more: now his answer finds its way by itself."""
    sleeps()
    order = offered(150)
    on_page()
    wait('what the server knows of the ring', lambda: world.rang(order), 15)
    x, hangs, _ = leaf()
    network(False)
    time.sleep(0.8)
    shell(f'input tap {x} {hangs}')
    touch('nc_ring_yes')
    wait('what he reads', lambda: titled('لا يوجد اتصال', 'express_ring'), 12)
    assert not rings() and world.phase(order) == 'offered'
    picture('without-network')
    network(True)
    x, hangs, _ = leaf()
    network(False, loses=True)
    time.sleep(0.8)
    shell(f'input tap {x} {hangs}')
    touch('nc_ring_yes')
    time.sleep(4)
    network(True)
    wait('his acceptance on the server', lambda: world.phase(order) == 'accepted', 12)
    wait('what he reads', lambda: titled('صار الطلب معك', 'express_ring'))
    touch('nc_ring_later')


def one_after_the_other():
    """A second offer waits while the first one rings, and rings itself, on the same page, as soon as the first is answered."""
    first, second = world.offer(240), world.offer(240)
    told = world.told(second, 'express_offer')
    sleeps()
    gives(world.told(first, 'express_offer'))
    on_page()
    wait('what the server knows of the ring', lambda: world.rang(first), 15)
    gives(told)
    wait('the second offer on the phone', lambda: second in shell(f'cat {KEPT}/express-ring-v1.xml'), 10)
    assert not world.rang(second), 'two offers rang at once'
    touch('nc_ring_decline')
    touch('nc_ring_yes')
    wait('his refusal on the server', lambda: world.phase(first) == 'review', 12)
    wait('the ring of the second', lambda: world.rang(second) and rings(), 15)
    assert front() == (PAGE, True) and world.phase(second) == 'offered'
    picture('second-offer')
    assert not heads_up(), 'the card of the second offer covers the page that shows it'
    touch('nc_ring_decline')
    touch('nc_ring_yes')
    wait('his refusal on the server', lambda: world.phase(second) == 'review', 12)
    silent('his refusal')


def folded_and_opened():
    """He goes back from the page to the lock, and opens his phone: the card shows itself over his first screen, still ringing, and takes his answer there."""
    sleeps()
    order = offered(150)
    on_page()
    shell('input keyevent KEYCODE_BACK')
    wait('the lock screen', lambda: front()[0] != PAGE)
    assert front()[1] and world.phase(order) == 'offered', 'going back answered for him'
    opens()
    wait('the card over what he opened', heads_up, 8)
    goes_on('opening the phone')
    picture('folded-1-the-card')
    press(0)
    wait('his acceptance on the server', lambda: world.phase(order) == 'accepted', 12)
    silent('his acceptance')


def without_the_page():
    """He never let the app open a page by itself, which Android 14 and later leave to him: the dark phone rings all the same, and once he lights it the card stands on its lock. A touch on it opens the page there, and he answers without opening the phone."""
    closed()
    shell(f'appops set --uid {PACKAGE} USE_FULL_SCREEN_INTENT deny')
    sleeps()
    order = offered(150)
    wait('the ring', rings, 25)
    time.sleep(PATIENCE)
    assert front() != (PAGE, True) and titled(NAME, 'express_ring'), 'a page opened that he does not allow'
    shell('input keyevent KEYCODE_WAKEUP')
    wait('the card on the lock', on_the_lock)
    picture('lock-1-the-card')
    x, y = on_the_lock()
    shell(f'input tap {x} {y}')
    on_page()
    goes_on('a touch on the card')
    picture('lock-2-the-page')
    touch('nc_ring_decline')
    touch('nc_ring_yes')
    wait('his refusal on the server', lambda: world.phase(order) == 'review', 12)
    silent('his refusal')
    assert front()[1], 'the phone opened by itself'


def another_app():
    """He has the phone in his hand and another app open, as while he looks for the way."""
    shell('am start -W -a android.settings.SETTINGS')
    wait('another app before him', lambda: 'ettings' in front()[0])


def declined_over_another_app():
    """The phone is open and another app before him: the card stands over it and rings until he answers. «أعتذر عنه» asks first, «رجوع» puts the question down, and his yes gives the order back. The app before him stays where it was."""
    another_app()
    order = offered(150)
    wait('the ring', rings, 25)
    wait('the card over the app', heads_up)
    time.sleep(PATIENCE)
    picture('card-1-over-another-app')
    press(1)
    wait('the question', lambda: titled('تعتذر عن هذا الطلب؟', 'express_ring'))
    time.sleep(0.8 * PATIENCE)
    picture('card-2-question')
    press(1)
    wait('the offer again', lambda: titled(NAME, 'express_ring'))
    goes_on('the question')
    assert world.phase(order) == 'offered' and heads_up(), 'a question answered for him'
    press(1)
    wait('the question', lambda: titled('تعتذر عن هذا الطلب؟', 'express_ring'))
    press(0)
    wait('his refusal on the server', lambda: world.phase(order) == 'review', 12)
    silent('his refusal')
    wait('the app without the card', lambda: not heads_up() and not card())
    assert 'ettings' in front()[0], 'his answer took him away from what he was doing'


def swept_away():
    """He sweeps the card aside: it comes back, or never left as up to Android 13, and goes on ringing, because only his answer ends it. One touch on «أقبل الطلب» makes the order his, and «افتح الطلب» leads him to it, although the phone had closed the app behind him."""
    closed()
    another_app()
    order = offered(150)
    wait('the ring', rings, 25)
    wait('the card over the app', heads_up)
    began, places, lifted = time.monotonic(), [], []
    until = began + 20 * PATIENCE

    def back():
        """A card made after his finger left the first sweep. One that the app posted anew before that has not come back from anywhere."""
        return bool(lifted) and (born() or 0) > lifted[0] and time.monotonic() <= until

    def sweeps():
        """Android decides whether a movement was a sweep, so he does it again when the card stays where it is. He sweeps it where it is now: a
        slow phone shows a card before it has its full height. The card has one time to be back by, however often he sweeps."""
        time.sleep(0.8)
        card = None if back() else heads_up()
        if card:
            left, _, right, bottom = card
            y, long = bottom - round(110 * density()), round(500 * PATIENCE)
            places.append((left + (right - left) // 5, y))
            # The phone's own clock, just before the sweep: its notices carry the time of the same clock.
            lifted.append(float(shell(f'echo $EPOCHREALTIME; input swipe {places[-1][0]} {y} {right} {y} {long}').split()[0]) * 1000 + long)
            end = min(until, time.monotonic() + 2 * PATIENCE)
            while time.monotonic() < end and not back():
                pass
        return back() or (card and android() < 34 and heads_up() and time.monotonic() <= until)
    wait('the card again', sweeps)
    note(f'    Swept from {places}: the card is there again {time.monotonic() - began:.1f} s after he first saw it, made {((born() or 0) - lifted[0]) / 1000:.1f} s after the first sweep.')
    goes_on('sweeping the card away')
    wait('the card over the app again', heads_up)
    picture('card-3-swept-and-back')
    yes = wait('«أقبل الطلب» at rest', lambda: at_rest(0))
    time.sleep(0.8)
    shell('input tap {} {}'.format(*yes[0]))
    wait('his acceptance on the server', lambda: world.phase(order) == 'accepted', 12)
    silent('his acceptance')
    wait('what he reads', lambda: titled('صار الطلب معك', 'express_ring'))
    has = time.monotonic()
    # This card leaves by itself after some seconds. The phone has it before it draws it: he touches what he sees, and once.
    leads = wait('«افتح الطلب» in the place of «أقبل الطلب»', lambda: at_rest(0, yes), every=0)
    seen = time.monotonic()
    shell('input tap {} {}'.format(*leads[0]))
    touched = time.monotonic()
    wait('the app', lambda: front()[0].startswith('.MainActivity'))
    note(f'    The phone showed «افتح الطلب» at rest {seen - has:.1f} s after it had the answer. One touch at {leads[0]}, {touched - seen:.1f} s later, and the app stood before him after {time.monotonic() - touched:.1f} s.')
    # The first reading leaves the app alone: it has only just opened, and a slow phone takes one that is stopped then for one that hangs.
    held = cycle((False, True))
    wait('the order in it', lambda: found('order-page', held=next(held)), 90)
    picture('card-4-the-order')


def left_by_the_home_button():
    """A phone without a lock: the page opens on it as well. He goes to his first screen instead of answering, and the card comes to him there, still ringing."""
    shell('input keyevent KEYCODE_SLEEP')
    wait('a dark phone', lambda: not awake())
    order = offered(150)
    wait('the page on the dark phone', lambda: awake() and front()[0] == PAGE, 25)
    wait('the leaf on it', lambda: 'nc_ring_leaf' in views())
    assert not heads_up(), 'a card covers the page'
    shell('input keyevent KEYCODE_HOME')
    wait('the card over his first screen', lambda: front()[0] != PAGE and heads_up())
    goes_on('leaving the page')
    picture('home-1-the-card')
    press(0)
    wait('his acceptance on the server', lambda: world.phase(order) == 'accepted', 12)
    silent('his acceptance')
    picture('home-2-his')


def the_app():
    """The app is open before him, and at rest."""
    shell(f'am start -W -n {PACKAGE}/.MainActivity')
    wait('his day in the app', lambda: found('dashboard-screen'), 90)


def in_the_app():
    """The app is open before him: its own card rings there, and the phone shows none over it. He accepts on it, and no notice stays behind: he has seen it."""
    the_app()
    order = offered(150)
    wait('the ring', rings, 25)
    wait('the card in the app', own)
    assert not heads_up(), 'the phone shows a card over the one in the app'
    picture('app-1-its-own-card')
    press_own(0)
    wait('his acceptance on the server', lambda: world.phase(order) == 'accepted', 12)
    silent('his acceptance')
    wait('the app without the card', lambda: not card() and not own())
    picture('app-2-his')
    assert not titled(f'الطلب {world.number(order)} معك'), 'a notice tells him what he has just seen'


def out_of_the_app():
    """He leaves the app while its card rings: the phone's card comes after him, still ringing."""
    the_app()
    order = offered(150)
    wait('the card in the app', own, 40)
    shell('input keyevent KEYCODE_HOME')
    wait('the card over his first screen', heads_up)
    goes_on('leaving the app')
    picture('app-3-outside')
    press(0)
    wait('his acceptance on the server', lambda: world.phase(order) == 'accepted', 12)
    silent('his acceptance')


def nothing_new():
    """A message that comes twice, comes after the end of its offer, or comes too late rings nothing."""
    order = world.offer(100)
    message = world.told(order, 'express_offer')
    gives(message)
    wait('the ring', rings, 25)
    world.withdraws(order)
    gives(world.told(order, 'express_offer_end'))
    silent('the withdrawal')
    late = world.offer(100)
    stale = {**world.told(late, 'express_offer'), 'until': str(round(time.time() * 1000) - 1000)}
    for again in (message, stale):
        gives(again)
        time.sleep(5 * PATIENCE)
        assert not rings() and not world.rang(late), 'an old message rang'


def notices_off():
    """With the app's notices switched off the phone would show him nothing, so nothing rings, and the server is never told that it did."""
    shell(f'pm revoke {PACKAGE} android.permission.POST_NOTIFICATIONS')
    order = offered(60)
    time.sleep(8 * PATIENCE)
    assert not rings() and not cards() and not world.rang(order)


def its_own():
    """The part of the phone that plays the sounds of its notices."""
    return re.search(r'package:com\.android\.systemui uid:(\d+)', shell('pm list packages -U com.android.systemui'))[1]


def the_phone_rings():
    """The message comes without its allowance, so Android lets the app start no service. The phone's own notice rings in its place just as long, and leaves when the offer ends."""
    closed()
    listening, before = Listening('android.media.MediaPlayer', its_own()), missed()
    order = offered(95, allowed=False)
    wait('the notice that rings', lambda: card('express_ring_phone'), 25)
    picture('phone-rings')
    wait('the ring', listening.ringing, 10)
    wait('the end of its minute', lambda: not listening.ringing(), 75)
    longest, (began, ended) = listening.stop().longest_break(), played(its_own())[-1]
    note(f'  the phone rang {ended - began:.1f} seconds for it, and its longest break lasted {longest:.2f} seconds')
    assert 60 - 2 * PATIENCE <= ended - began <= 61.5 and longest <= 1.3, 'not a full minute'  # a slow phone begins late, and ends in time
    misses(before)


def the_page_takes_over():
    """The same message on a dark, locked phone. The phone's own notice rings and opens the page, and an app that is seen may ring by itself: it goes on from there without a break, and his answer leaves from the page."""
    closed()
    sleeps()
    order = offered(110, allowed=False)
    on_page()
    wait('the ring of the app itself', rings, 15)
    touch('nc_ring_decline')
    assert not card('express_ring_phone') and card()[3] == 2, 'the notice that rang is still there'
    touch('nc_ring_yes')
    wait('his refusal on the server', lambda: world.phase(order) == 'review', 12)
    silent('his refusal')
    (first, silenced), (taken, _) = played(its_own())[-1], played(UID)[-1]
    note(f'  the phone rang {silenced - first:.1f} seconds, and the app {taken - silenced:+.2f} seconds after its end')
    assert first < taken and taken - silenced <= 1.3, 'the ring had a break in it'


PARTS = {
    'minute': (whole_minute, the_phone_rings, the_page_takes_over),
    'answers': (accepted_by_the_leaf, declined_after_the_question, withdrawn, without_network, one_after_the_other, folded_and_opened, without_the_page),
    'open': (declined_over_another_app, swept_away, left_by_the_home_button, in_the_app, out_of_the_app, nothing_new, notices_off),
    'older': (whole_minute, accepted_by_the_leaf, folded_and_opened, declined_over_another_app, swept_away),  # on Android 11
}
LOCKED = PART != 'open'


def tries(case):
    """One case from a calm phone to its end. What it finds is written down with a picture, and the next one follows."""
    began, title = time.monotonic(), ' '.join(case.__doc__.split())
    try:
        calm()
        case()
        note(f'✔ {title} ({time.monotonic() - began:.0f} s)')
        return True
    except Exception as fault:
        Listening.ends()
        note(f'✘ {title}\n    {fault!r}')
        picture(f'{case.__name__}-fault')
        (OUT / f'{case.__name__}-fault.txt').write_text('\n\n'.join(
            [traceback.format_exc(), str(front()), str(cards()), str(players()), str(views()), '\n'.join(answers[-12:]), shell('logcat -d -t 600')]), encoding='utf-8')
        return False


if __name__ == '__main__':
    prepare()
    if LOCKED:
        hushes()
    faults = [case.__name__ for case in PARTS[PART] if (not ONLY or case.__name__ in ONLY) and not tries(case)]
    (OUT / 'report.md').write_text(f'## The ring on a real Android: {PART}\n\n' + '\n'.join(log) + '\n', encoding='utf-8')
    if faults:
        sys.exit('Failed: ' + ', '.join(faults))
