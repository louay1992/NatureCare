"""Drive the Captain acceptance package and a disposable Supabase stack."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import time
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from uuid import uuid4
from xml.etree import ElementTree

API = os.environ['API_URL']
DB = os.environ['DB_URL']
PUB = os.environ['PUBLISHABLE_KEY']
SERVICE = os.environ['SERVICE_KEY']
PACKAGE = 'net.naturecare.delivery.captain.preview'
PASSWORD = 'CaptainTransferFixture125'
PHONE = '0990000101'
ADMIN = 'captain-transfer-administration@example.test'
CAPTAIN = f'{PHONE}@captain.local'
PRODUCT_NAME = 'صابون الاختبار'
DESTINATION, CAPTAIN_ID, PRODUCT, TRANSFER = [str(uuid4()) for _ in range(4)]
OUT = Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
for address in (API, DB):
    if urlsplit(address).hostname not in ('localhost', '127.0.0.1', '::1'):
        raise RuntimeError('Only a local acceptance stack is supported')


def call(path, value, token=None, key=PUB):
    headers = {'apikey': key, 'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = f'Bearer {token}'
    request = Request(API + path, data=json.dumps(value).encode(), headers=headers)
    with urlopen(request, timeout=20) as result:
        return json.load(result)


def sql(query):
    return subprocess.check_output(['psql', DB, '-X', '-v', 'ON_ERROR_STOP=1', '-Atq', '-c', query], text=True).strip()


def fixture():
    def provision(email):
        return call('/auth/v1/admin/users', {'email': email, 'password': PASSWORD, 'email_confirm': True}, SERVICE, SERVICE)['id']

    admin, captain = provision(ADMIN), provision(CAPTAIN)
    source = sql('select id from public.warehouses where is_main')
    sql(f"""
        insert into public.admins(email,auth_user_id) values ('{ADMIN}','{admin}');
        insert into public.warehouses(id,name) values ('{DESTINATION}','مستودع اختبار الكابتن');
        insert into public.captains(id,name,email,phone,warehouse_id,auth_user_id)
            values ('{CAPTAIN_ID}','كابتن الاختبار','{CAPTAIN}','{PHONE}','{DESTINATION}','{captain}');
        insert into public.products(id,name,price) values ('{PRODUCT}','{PRODUCT_NAME}',100);
        insert into public.stock(warehouse_id,product_id,qty) values ('{source}','{PRODUCT}',100);
    """)
    auth = call('/auth/v1/token?grant_type=password', {'email': ADMIN, 'password': PASSWORD})['access_token']
    items = [{'product_id': PRODUCT, 'qty': 100}]
    for index, (step, payload) in enumerate([
        ('create', {'source_id': source, 'captain_id': CAPTAIN_ID, 'items': items}),
        ('prepare', {'items': items}),
        ('dispatch', {'reference': 'QA-SHIP-100'}),
    ]):
        call('/rest/v1/rpc/stock_transfer_action', {'p_id': TRANSFER, 'p_request': str(uuid4()),
             'p_revision': index, 'p_action': step, 'p_payload': payload}, auth)
    assert sql(f"select qty from public.stock where warehouse_id='{source}' and product_id='{PRODUCT}'") == '0'
    return sql(f"select transfer_no from public.stock_transfers where id='{TRANSFER}'")


def adb(*args, check=True):
    result = subprocess.run(['adb', *args], text=True, capture_output=True, timeout=75, check=check)
    return result.stdout


def shell(command):
    return adb('shell', command)


def dump():
    adb('shell', 'uiautomator dump /sdcard/captain-transfer-ui.xml', check=False)
    xml = adb('exec-out', 'cat /sdcard/captain-transfer-ui.xml', check=False)
    try:
        root = ElementTree.fromstring(xml)
    except ElementTree.ParseError:
        return []
    (OUT / 'last-ui.xml').write_text(xml, encoding='utf-8')
    return root.iter('node')


def scroll():
    shell('input swipe 235 1630 235 815 340')


def find(label, editable=False, move=False, exact=True, timeout=40):
    deadline = time.monotonic() + timeout
    scroll_attempts = 0
    while time.monotonic() < deadline:
        for node in dump():
            if editable and node.get('class') != 'android.widget.EditText':
                continue
            names = [node.get(k, '') for k in ('content-desc', 'text', 'hint', 'resource-id')]
            if not any(label == name if exact else label in name for name in names):
                continue
            bounds = [int(number) for number in re.findall(r'\d+', node.get('bounds', ''))]
            if len(bounds) == 4 and bounds[2] - bounds[0] >= 18 and bounds[3] - bounds[1] >= 18:
                left, top, right, bottom = bounds
                return (left + right) // 2, (top + bottom) // 2
        if move and scroll_attempts < 5:
            scroll()
            scroll_attempts += 1
        time.sleep(0.5)
    raise AssertionError(f'Missing Android control: {label}')


def tap(label, **kwargs):
    x, y = find(label, **kwargs)
    shell(f'input tap {x} {y}')
    time.sleep(0.4)


def enter(label, value, move=False):
    tap(label, editable=True, move=move)
    assert re.fullmatch(r'[A-Za-z0-9]+', value)
    shell(f'input text {value}')
    keyboard = shell('dumpsys input_method')
    if any(flag in keyboard for flag in ('mInputShown=true', 'mIsInputViewShown=true', 'isInputViewShown=true', 'mImeWindowVis=3')):
        shell('input keyevent KEYCODE_BACK')


def state(expected):
    for _ in range(12):
        values = sql(f"""select i.received || ':' || i.remaining || ':' || i.damaged || ':' || i.missing || ':' ||
            coalesce((select qty from public.stock where warehouse_id='{DESTINATION}' and product_id='{PRODUCT}'),0) || ':' ||
            (select count(*) from public.stock_transfer_events where transfer_id='{TRANSFER}' and action='receive')
            from public.stock_transfer_items i where i.transfer_id='{TRANSFER}' and i.product_id='{PRODUCT}'""")
        if values == expected:
            return
        time.sleep(1)
    raise AssertionError(f'Expected {expected}, got {values}')


def snapshot(name):
    (OUT / f'{name}.png').write_bytes(subprocess.check_output(['adb', 'exec-out', 'screencap', '-p'], timeout=30))


number = fixture()
adb('install', sys.argv[1])
shell('wm size 1080x2160')
shell('wm density 320')
shell(f'am start -W -n {PACKAGE}/.MainActivity')
enter('رقم الموبايل', PHONE)
enter('كلمة المرور', PASSWORD)
tap('دخول')
tap('حسابي', timeout=60)
tap('جرد المستودع', move=True)
tap('المناقلات الواردة')
find('QA-SHIP-100', exact=False)
tap(f'تفاصيل مناقلة {number}')
tap('تسجيل الاستلام')
enter(f'سليم {PRODUCT_NAME}', '65')
tap('تأكيد الاستلام', move=True)
state('65:35:0:0:65:1')
find('سليم 65 · في الطريق 35', exact=False, move=True)
snapshot('first-receipt')
tap('تسجيل الاستلام', move=True)
enter(f'سليم {PRODUCT_NAME}', '31')
enter(f'تالف {PRODUCT_NAME}', '2')
enter(f'ناقص {PRODUCT_NAME}', '2')
enter('سبب الفرق أو ملاحظة الاستلام', 'FixtureCountDifference', move=True)
tap('تأكيد الاستلام', move=True)
state('96:0:2:2:96:2')
find('سليم 96 · في الطريق 0', exact=False, move=True)
snapshot('second-receipt')
(OUT / 'report.md').write_text('## Android 15 · Captain transfers\n\n'
    'The assigned Captain signed in on a native x86_64 preview. An administrator shipped 100 units. '
    'The device received 65, then 31 good units plus 2 damaged and 2 missing. '
    'The isolated database recorded exactly two receipts and 96 units in destination stock.\n', encoding='utf-8')
