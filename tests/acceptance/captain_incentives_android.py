"""«حوافز التوصيل» on Android: the one-time tier celebration, recorded on video, against a disposable Supabase stack.

The owner's journey (8 and 13 December 2026): before the administration switches the incentive on, the captain reads
«غير مفعّلة» and how it works; the console's plan (four tiers, each with its ratio, amount per delivered order and
one-time bonus) starts a cycle of a month at the moment it is activated; he reaches the bronze tier and sees its
celebration, with its bonus, once at the first open; reopening the app never repeats it; «الطلبات المؤثرة» lists the
late orders with their follow-up actions and comes back to the same place; two deliveries in the background lift him
past silver to gold, and only gold is celebrated, once; a delivered shipping order changes nothing; an ended cycle
approved by the administration becomes a separate entry in his incentive balance (the gold amount per order plus its
bonus), and «مدفوع» shows once the console's order has deducted the whole amount from his custody (owner,
12 December 2026); a stalled order he followed up and delivered shows «أنقذت طلباً اليوم» once, with no extra amount
(owner, 13 December 2026). Every figure is checked in the database too. Nothing here reaches a real service and the
names are synthetic.

Usage: captain_incentives_android.py <apk> <output dir>
"""
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from uuid import uuid4
from xml.etree import ElementTree

API = os.environ['API_URL']
DB = os.environ['DB_URL']
PUB = os.environ['PUBLISHABLE_KEY']
SERVICE = os.environ['SERVICE_KEY']
PACKAGE = 'net.naturecare.delivery.captain.preview'
PASSWORD = 'CaptainIncentiveFixture208'
PHONE = '0990000208'
# A phone without the processor's help needs more time for every answer.
PATIENCE = float(os.environ.get('ACCEPTANCE_PATIENCE', '1'))
ADMIN = 'captain-incentive-administration@example.test'
CAPTAIN = f'{PHONE}@captain.local'
WAREHOUSE, CAPTAIN_ID = str(uuid4()), str(uuid4())
OUT = Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
VIDEO = OUT / 'video'
VIDEO.mkdir(exist_ok=True)
for address in (API, DB):
    if urlsplit(address).hostname not in ('localhost', '127.0.0.1', '::1'):
        raise RuntimeError('Only a local acceptance stack is supported')
log = []


def note(text):
    print(text, flush=True)
    log.append(text)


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


def sql(query):
    return subprocess.check_output(['psql', DB, '-X', '-v', 'ON_ERROR_STOP=1', '-Atq', '-c', query], text=True).strip()


def token(email):
    return call('/auth/v1/token?grant_type=password', {'email': email, 'password': PASSWORD})['access_token']


# The console's plan: each tier's delivered ratio (percent), amount per delivered order and one-time bonus.
PLAN = [{'key': 'bronze', 'min': 80, 'per_order': 1000, 'bonus': 10000},
        {'key': 'silver', 'min': 85, 'per_order': 1500, 'bonus': 20000},
        {'key': 'gold', 'min': 90, 'per_order': 2000, 'bonus': 40000},
        {'key': 'platinum', 'min': 96.5, 'per_order': 2500, 'bonus': 80000}]


def cycle_id(which='current'):
    order = 'desc' if which == 'current' else 'asc'
    return sql(f"select id from naturecare_private.captain_incentive_cycles where captain_id='{CAPTAIN_ID}' order by starts_at {order} limit 1")


def summary(which='current'):
    return json.loads(sql(f"select naturecare_private.incentive_summary('{cycle_id(which)}', now())"))


def orders(n, status, cycle='current'):
    """Synthetic orders of this captain: open ones are already past their (zero-hour) delivery time."""
    if cycle == 'current':
        created, delivered = "clock_timestamp()", "clock_timestamp()"
    else:
        created = "now() - interval '30 days'"
        delivered = created + " + interval '1 hour'"
    sql(f"""insert into public.orders(customer_name,customer_phone,captain_id,status,items_total,list_total,total,created_at,delivered_at,
          status_at,cancelled_by)
        select 'Fixture '||gen_random_uuid(),'0933000000','{CAPTAIN_ID}','{status}',1000,1000,1000,{created},
          {delivered if status == 'delivered' else 'null'},{delivered},{"'captain'" if status == 'cancelled' else 'null'}
        from generate_series(1,{n})""")


def deliver(n):
    """Deliveries recorded on the server one at a time, as the trigger sees them (each may lift a tier)."""
    for _ in range(n):
        sql(f"""update public.orders set status='delivered',delivered_at=now() where id=(select id from public.orders
            where captain_id='{CAPTAIN_ID}' and status='in_delivery' order by created_at,id limit 1)""")


def fixture():
    def provision(email):
        return call('/auth/v1/admin/users', {'email': email, 'password': PASSWORD, 'email_confirm': True}, SERVICE, SERVICE)['id']

    admin, captain = provision(ADMIN), provision(CAPTAIN)
    sql(f"""
        insert into public.admins(email,auth_user_id) values ('{ADMIN}','{admin}');
        insert into public.warehouses(id,name) values ('{WAREHOUSE}','مستودع كابتن الحوافز');
        insert into public.captains(id,name,email,phone,warehouse_id,auth_user_id)
            values ('{CAPTAIN_ID}','كابتن الحوافز','{CAPTAIN}','{PHONE}','{WAREHOUSE}','{captain}');
    """)
    # The console's settings: the shared plan. Nothing runs until the administration activates it for him.
    plan = call('/rest/v1/rpc/admin_incentive_plan_set', {'p_tiers': PLAN, 'p_sla_hours': 1, 'p_note': 'Acceptance'}, token(ADMIN))
    assert [float(t['bonus']) for t in plan['tiers']] == [10000, 20000, 40000, 80000], plan
    assert sql(f"select count(*) from naturecare_private.captain_incentive_cycles where captain_id='{CAPTAIN_ID}'") == '0'
    note('Server: the console set the four tiers (80/85/90/96.5%, 1,000–2,500 per order, 10,000–80,000 once); no cycle yet.')


def activate():
    """An ended cycle of his (history, written straight to the table: the console only starts cycles now), then the
    console's activation, which starts the running one at this moment for a month."""
    sql(f"""insert into naturecare_private.captain_incentive_cycles(captain_id,starts_at,ends_at,tiers,plan_source,sla_hours,currency)
        select '{CAPTAIN_ID}', now()-interval '40 days', now()-interval '10 days', tiers, 'global', 1, naturecare_private.currency_label()
        from naturecare_private.incentive_config where id""")
    result = call('/rest/v1/rpc/admin_incentive_activate', {'p_captains': [CAPTAIN_ID], 'p_note': 'Acceptance'}, token(ADMIN))
    assert [(s['captain_id'], s['cycle_no']) for s in result['started']] == [(CAPTAIN_ID, 2)], result
    # The delivery time is the console's minimum (one hour); here it is zero so the open orders are late at once.
    sql(f"update naturecare_private.captain_incentive_cycles set sla_hours=0 where id='{cycle_id()}'")
    # This cycle: 20 delivery orders in progress; 16 delivered before the captain opens the app → 80% bronze.
    orders(20, 'in_delivery')
    deliver(16)
    s = summary()
    assert (s['delivered'], s['denominator'], s['tier']['key'], s['per_order'], s['bonus'], s['expected']) == \
        (16, 20, 'bronze', 1000, 10000, 26000), s
    assert sql(f"select count(*) from naturecare_private.captain_incentive_celebrations where cycle_id='{cycle_id()}'") == '1'
    note('Server: activated → cycle 2 from now for a month; 16 of 20 delivered = 80% → bronze, 1,000 per order + 10,000 once.')


def adb(*args, check=True, timeout=75):
    result = subprocess.run(['adb', *args], text=True, capture_output=True, timeout=timeout, check=check)
    return result.stdout


def shell(command):
    return adb('shell', command)


def dump():
    adb('shell', 'uiautomator dump /sdcard/incentives-ui.xml', check=False)
    xml = adb('exec-out', 'cat /sdcard/incentives-ui.xml', check=False)
    try:
        root = ElementTree.fromstring(xml)
    except ElementTree.ParseError:
        return []
    (OUT / 'last-ui.xml').write_text(xml, encoding='utf-8')
    return list(root.iter('node'))


def center(node):
    bounds = [int(number) for number in re.findall(r'\d+', node.get('bounds', ''))]
    if len(bounds) != 4:
        return None
    left, top, right, bottom = bounds
    if right - left < 18 or bottom - top < 18:
        return None
    return (left + right) // 2, (top + bottom) // 2


def names(node):
    resource = node.get('resource-id', '')
    return [node.get(k, '') for k in ('content-desc', 'text', 'hint')] + [resource, resource.split(':id/')[-1]]


def scroll(direction):
    start, end = (815, 1630) if direction == 'up' else (1630, 815)
    # On a slow device a quick swipe arrives as one touch without its way, and opens the line it began on.
    shell(f'input swipe 540 {start} 540 {end} {int(420 * PATIENCE)}')


def find(label, editable=False, move=None, exact=True, timeout=45, above=None):
    """`above`: a row lower than this lies under the bar that floats over the foot of the page, so the page moves on first."""
    deadline = time.monotonic() + timeout * PATIENCE
    moves = 0
    while time.monotonic() < deadline:
        for node in dump():
            if node.get('package') == 'android' and node.get('resource-id') == 'android:id/aerr_close':
                x, y = center(node)
                shell(f'input tap {x} {y}')
                break
            if editable and node.get('class') != 'android.widget.EditText':
                continue
            if any(label == n if exact else label in n for n in names(node)):
                position = center(node)
                if position and not (above and position[1] > above):
                    return position
        if move and moves < 12:
            scroll(move)
            moves += 1
            deadline = max(deadline, time.monotonic() + 15 * PATIENCE)
        time.sleep(0.5)
    raise AssertionError(f'Missing Android control: {label}')


def visible(label, exact=False):
    return any(any(label == n if exact else label in n for n in names(node)) for node in dump())


def tap(label, **kwargs):
    x, y = find(label, **kwargs)
    shell(f'input tap {x} {y}')
    time.sleep(0.6)


def enter(label, value):
    tap(label, editable=True)
    assert re.fullmatch(r'[A-Za-z0-9]+', value)
    # Android drops the letters a slow phone has not taken ten seconds later: a few at a time.
    for at in range(0, len(value), 4):
        shell(f'input text {value[at:at + 4]}')
    keyboard = shell('dumpsys input_method')
    if any(flag in keyboard for flag in ('mInputShown=true', 'mIsInputViewShown=true', 'isInputViewShown=true', 'mImeWindowVis=3')):
        shell('input keyevent KEYCODE_BACK')


def snapshot(name):
    (OUT / f'{name}.png').write_bytes(subprocess.check_output(['adb', 'exec-out', 'screencap', '-p'], timeout=30))


class Recorder:
    """One screen recording per chapter (Android caps one file at three minutes); joined into one video at the end."""
    def __init__(self):
        self.parts, self.process, self.name = [], None, None

    def start(self, name):
        self.stop()
        self.name = name
        self.process = subprocess.Popen(['adb', 'shell', 'screenrecord', '--time-limit', '175', '--bit-rate', '6000000',
                                         f'/sdcard/{name}.mp4'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        time.sleep(1.2)

    def stop(self):
        if not self.process:
            return
        time.sleep(1.5)
        shell('pkill -INT screenrecord')
        try:
            self.process.wait(timeout=20)
        except subprocess.TimeoutExpired:
            self.process.kill()
        time.sleep(1.5)
        target = VIDEO / f'{self.name}.mp4'
        adb('pull', f'/sdcard/{self.name}.mp4', str(target), check=False, timeout=120)
        if target.exists() and target.stat().st_size > 0:
            self.parts.append(target)
        self.process = None

    def join(self):
        self.stop()
        if not self.parts:
            return None
        if shutil.which('ffmpeg') is None:
            note('ffmpeg is not installed here, so the chapters stay separate in video/.')
            return None
        listing = VIDEO / 'parts.txt'
        listing.write_text(''.join(f"file '{p.name}'\n" for p in self.parts), encoding='utf-8')
        joined = OUT / 'captain-incentives-android.mp4'
        result = subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', str(listing.resolve()),
                                 '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p', '-an', str(joined.resolve())],
                                cwd=VIDEO, capture_output=True, text=True)
        if result.returncode != 0:
            note('The parts could not be joined (each chapter stays in video/): ' + result.stderr[-300:])
            return None
        return joined


def relaunch():
    shell(f'am force-stop {PACKAGE}')
    time.sleep(1)
    shell(f'am start -W -n {PACKAGE}/.MainActivity')


def celebrations():
    return sql(f"""select string_agg(tier||':'||coalesce(to_char(shown_at,'HH24:MI:SS'),'-')||':'||coalesce(handled_with,'-'),',' order by rank)
        from naturecare_private.captain_incentive_celebrations where cycle_id='{cycle_id()}'""")


def no_celebration(seconds=16):
    """The note must not come back: watched for a while at a calm moment on the day screen."""
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        assert not visible('بلغت الباقة', exact=False), 'the celebration came back'
        time.sleep(1.5)


def tap_incentives(timeout=12):
    """The row stands among «خدمات وحوافز», below the first screen of the account."""
    tap('quick-incentives', move='down', timeout=timeout, above=1850)


def open_incentives(marker='incentive-hero'):
    tap('tab-account', timeout=60)
    tap_incentives()
    find(marker, timeout=45)
    time.sleep(1.2)


fixture()
recorder = Recorder()
adb('install', '-r', sys.argv[1], timeout=240)
adb('shell', 'pm', 'grant', PACKAGE, 'android.permission.POST_NOTIFICATIONS', check=False)
recorder.start('00-not-activated')
shell(f'am start -W -n {PACKAGE}/.MainActivity')
enter('login-phone', PHONE)
enter('login-password', PASSWORD)
tap('login-submit')
find('dashboard-screen', timeout=90)
open_incentives('incentive-inactive')
find('لم تبدأ حوافزك بعد', exact=False)
find('تبدأ عندما تفعّلها الإدارة', exact=False)
time.sleep(1)
snapshot('00-not-activated')
note('Android: before activation «حوافز التوصيل» said that it has not started, with how the incentive works.')
tap('رجوع إلى حسابي', move='up')

recorder.start('01-bronze-first-open')
activate()
relaunch()
find('بلغت الباقة البرونزية', exact=False, timeout=90)
# «إخفاء المبالغ» is on for this captain: the bonus is named, its figure masked.
find('حافز إضافي مرة واحدة', exact=False, timeout=20)
time.sleep(2.5)
snapshot('01-bronze-celebration')
assert re.fullmatch(r'bronze:[0-9:]+:-', celebrations()), celebrations()
note('Android: the bronze celebration, naming its one-time bonus (amounts hidden), opened at the next open and the server marked it shown.')
tap('متابعة الجولة')
time.sleep(1.5)

recorder.start('02-reopen-no-repeat')
relaunch()
find('dashboard-screen', timeout=60)
no_celebration()
snapshot('02-reopened-no-repeat')
note('Android: after a cold restart the bronze celebration did not come back.')

recorder.start('03-incentives-and-affecting-orders')
open_incentives()
find('الباقة البرونزية', exact=False)
find('80%', exact=False)
find('الدورة 2', exact=False)
find('incentive-bonus', timeout=20)
snapshot('03-incentives-bronze')
tap('incentive-affecting', move='down')
find('incentive-orders-screen', timeout=30)
find('تحتاج إجراءك', exact=False, timeout=30)
time.sleep(1)
snapshot('04-affecting-orders')
# What else he can do about an order is one press away, in a window of its own.
tap('خيارات أخرى للطلب', exact=False)
tap('ذكّرني أتصل', exact=False, timeout=20)
find('ذكّرني أتصل', exact=False, timeout=20)
time.sleep(1.2)
snapshot('05-remind-sheet')
tap('إغلاق')
find('تحتاج إجراءك', exact=False, timeout=20)
note('Android: «الطلبات المؤثرة» listed the four late orders; «ذكّرني أتصل» opened over the list and closed back to it.')

recorder.start('04-gold-in-background')
shell('input keyevent KEYCODE_HOME')
time.sleep(1.5)
deliver(1)
assert summary()['tier']['key'] == 'silver'
deliver(1)
s = summary()
assert (s['delivered'], s['denominator'], s['tier']['key'], s['per_order'], s['bonus'], s['expected']) == (18, 20, 'gold', 2000, 40000, 76000), s
shell(f'am start -W -n {PACKAGE}/.MainActivity')
find('بلغت الباقة الذهبية', exact=False, timeout=60)
time.sleep(2.5)
snapshot('06-gold-celebration')
marks = celebrations()
assert re.fullmatch(r'bronze:[0-9:]+:-,silver:[0-9:]+:gold,gold:[0-9:]+:-', marks), f'silver is closed with gold, never shown on its own: {marks}'
note('Android: two deliveries in the background lifted 80% → 90%; only the gold celebration opened, silver was closed with it.')
tap('اعرض حوافزك')
find('الباقة الذهبية', exact=False, timeout=30)
time.sleep(1.2)
snapshot('07-incentives-gold')

recorder.start('05-reopen-gold-no-repeat')
relaunch()
find('dashboard-screen', timeout=60)
no_celebration()
snapshot('08-reopened-gold-no-repeat')
note('Android: after another cold restart no celebration came back.')

recorder.start('06-shipping-and-statement')
# A delivered shipping order is no part of the incentive: every number stays as it was.
carrier = str(uuid4())
sql(f"""insert into public.shipping_companies(id,name) values ('{carrier}','شركة شحن تجريبية');
    insert into public.orders(customer_name,customer_phone,captain_id,status,items_total,list_total,total,delivered_at,
      fulfillment_type,shipping_company_id,shipping_stage)
    values ('Fixture shipping','0933000001','{CAPTAIN_ID}','delivered',1000,1000,1000,now(),'shipping','{carrier}','delivered_by_carrier')""")
s = summary()
assert (s['delivered'], s['denominator']) == (18, 20), s
note('Server: a delivered shipping order left the ratio at 18 of 20.')
# The ended cycle 1: 18 delivered, 2 cancelled by the captain → counted at once, without waiting for a review.
orders(18, 'delivered', cycle='previous')
orders(2, 'cancelled', cycle='previous')
previous = cycle_id('previous')
admin = token(ADMIN)
statement = call('/rest/v1/rpc/admin_incentive_prepare', {'p_cycle': previous}, admin)
assert (statement['status'], statement['amount'], statement['tier'], statement['bonus']) == ('review', 76000, 'gold', 40000), statement
balance_before = sql(f"select coalesce(balance,0) from public.captain_balances where captain_id='{CAPTAIN_ID}'")
statement = call('/rest/v1/rpc/admin_incentive_approve', {'p_statement': statement['id'], 'p_fingerprint': statement['fingerprint']}, admin)
assert statement['status'] == 'approved' and statement['entitled'] == 76000, statement
assert sql(f"select count(*)||':'||sum(amount) from naturecare_private.captain_incentive_ledger where statement_id='{statement['id']}' and kind='accrual'") == '1:76000.00'
assert sql(f"select coalesce(balance,0) from public.captain_balances where captain_id='{CAPTAIN_ID}'") == balance_before, 'custody untouched'
note('Server: cycle 1 approved → one separate accrual of 76,000 (18 × 2,000 + 40,000 once); custody unchanged.')
open_incentives()
tap('incentive-history-1', move='down', timeout=30)
find('incentive-statement', move='down', timeout=40)
find('اعتمدته الإدارة', exact=False, move='down')
find('حافز الباقة، مرة واحدة', exact=False, move='down')
time.sleep(1)
snapshot('09-statement-approved')
assert not visible('صار لك', exact=True)
# The console pays it with one order: the whole amount is deducted from his custody.
final = call('/rest/v1/rpc/admin_incentive_settle', {'p_id': str(uuid4()), 'p_statement': statement['id'], 'p_note': None},
             admin)
assert final['status'] == 'paid' and final['remaining'] == 0, final
balance_after = sql(f"select coalesce(balance,0) from public.captain_balances where captain_id='{CAPTAIN_ID}'")
assert float(balance_after) == float(balance_before) - 76000, (balance_before, balance_after)
note('Server: one console order paid the 76,000 by deducting it from his custody; the balance he owes fell by 76,000.')
# The statement is a page of its own: one step to his incentives, one more to the account.
tap('رجوع إلى حوافز التوصيل', move='up')
tap('رجوع إلى حسابي', move='up')
tap_incentives(timeout=30)
tap('incentive-history-1', move='down', timeout=30)
find('صار لك', exact=True, timeout=40)
find('خُصم من عهدتك', exact=False, move='down', timeout=20)
time.sleep(1.5)
snapshot('10-paid-from-custody')
note('Android: «صار لك» showed with «خُصم من عهدتك» once the whole 76,000 was deducted from custody.')

recorder.start('07-saved-order')
# «طلب أنقذته» (owner's option a): the customer did not answer, the captain followed up and agreed a time, then delivered.
saved_order = str(uuid4())
sql(f"""insert into public.orders(id,customer_name,customer_phone,captain_id,status,items_total,list_total,total,created_at,status_at)
      values ('{saved_order}','Fixture saved','0933000002','{CAPTAIN_ID}','in_delivery',1000,1000,1000,now()-interval '3 hours',now()-interval '3 hours');
    insert into public.order_events(order_id,status,created_at) values ('{saved_order}','no_answer',now()-interval '2 hours');
    insert into naturecare_private.order_followups(order_id,captain_id,kind,status,due_at,outcome,confirmed,created_at)
      values ('{saved_order}','{CAPTAIN_ID}','call','open',now()-interval '1 hour','agreed',true,now()-interval '90 minutes');
    update public.orders set status='delivered',delivered_at=now(),status_at=now() where id='{saved_order}'""")
assert sql(f"select count(*) from naturecare_private.incentive_saved_orders where order_id='{saved_order}'") == '1'
s = summary()
assert (s['delivered'], s['denominator'], s['tier']['key']) == (19, 21, 'gold'), s
note('Server: the stalled order he followed up and delivered was recorded once as saved; it counts as one delivery (19 of 21).')
relaunch()
find('أنقذت طلباً اليوم', exact=False, timeout=60)
time.sleep(2.5)
snapshot('11-saved-order')
note('Android: «أنقذت طلباً اليوم» opened at the first calm moment, with no extra amount.')
tap('saved-order-continue')
relaunch()
find('dashboard-screen', timeout=60)
deadline = time.monotonic() + 16
while time.monotonic() < deadline:
    assert not visible('أنقذت طلباً اليوم', exact=False), 'the saved-order moment came back'
    time.sleep(1.5)
snapshot('12-saved-order-no-repeat')
note('Android: after a cold restart «أنقذت طلباً اليوم» did not come back.')
video = recorder.join()

(OUT / 'report.md').write_text('## Android 15 · Captain incentive cycles\n\n' + ''.join(f'- {line}\n' for line in log) +
    (f'\nVideo: `{video.name}` in this artifact.\n' if video else '\nVideo chapters are in `video/`.\n'), encoding='utf-8')
print('captain incentives on Android: passed', flush=True)
