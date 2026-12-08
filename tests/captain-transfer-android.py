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
        body = result.read()
        # A void RPC (set_order_status) answers 204 with no body.
        return json.loads(body) if body.strip() else None


def sql(query):
    return subprocess.check_output(['psql', DB, '-X', '-v', 'ON_ERROR_STOP=1', '-Atq', '-c', query], text=True).strip()


def fixture():
    def provision(email):
        return call('/auth/v1/admin/users', {'email': email, 'password': PASSWORD, 'email_confirm': True}, SERVICE, SERVICE)['id']

    admin, captain = provision(ADMIN), provision(CAPTAIN)
    source = sql('select id from public.warehouses where is_main')
    captain_province = str(uuid4())
    sql(f"""
        insert into public.admins(email,auth_user_id) values ('{ADMIN}','{admin}');
        insert into public.delivery_provinces(id,name) values ('{captain_province}','محافظة الكابتن');
        insert into public.warehouses(id,name,province_id) values ('{DESTINATION}','مستودع اختبار الكابتن','{captain_province}');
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


def scroll(direction):
    start, end = (815, 1630) if direction == 'up' else (1630, 815)
    shell(f'input swipe 235 {start} 235 {end} 340')


def center(node):
    bounds = [int(number) for number in re.findall(r'\d+', node.get('bounds', ''))]
    if len(bounds) != 4:
        return None
    left, top, right, bottom = bounds
    if right - left < 18 or bottom - top < 18:
        return None
    return (left + right) // 2, (top + bottom) // 2


def dismiss_launcher_anr(nodes):
    system_dialog = [node for node in nodes if node.get('package') == 'android']
    if not any(node.get('text') == "Pixel Launcher isn't responding" for node in system_dialog):
        return False
    close = next((node for node in system_dialog if node.get('resource-id') == 'android:id/aerr_close'), None)
    position = center(close) if close is not None else None
    if not position:
        return False
    x, y = position
    shell(f'input tap {x} {y}')
    shell(f'am start -W -n {PACKAGE}/.MainActivity')
    return True


def find(label, editable=False, move=None, exact=True, timeout=45, above=None):
    deadline = time.monotonic() + timeout
    scroll_attempts = 0
    while time.monotonic() < deadline:
        nodes = list(dump())
        if dismiss_launcher_anr(nodes):
            continue
        for node in nodes:
            if editable and node.get('class') != 'android.widget.EditText':
                continue
            names = [node.get(k, '') for k in ('content-desc', 'text', 'hint', 'resource-id')]
            if not any(label == name if exact else label in name for name in names):
                continue
            position = center(node)
            if position and (above is None or position[1] < above):
                return position
        if move and scroll_attempts < 5:
            scroll(move)
            scroll_attempts += 1
        time.sleep(0.5)
    raise AssertionError(f'Missing Android control: {label}')


def tap(label, **kwargs):
    x, y = find(label, **kwargs)
    shell(f'input tap {x} {y}')
    time.sleep(0.4)


def hold(label, seconds=3.4, **kwargs):
    """A long press on a hold-to-confirm control (default hold 3 s): released just after it confirms, so the finger
    is not still down when the form closes and the release cannot land on the control underneath."""
    x, y = find(label, **kwargs)
    shell(f'input swipe {x} {y} {x} {y} {int(seconds * 1000)}')
    time.sleep(1)


def enter(label, value, move=None):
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


def node_center(label, exact=False, timeout=30):
    """The centre of the first node whose description or text matches, without scrolling."""
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        for node in dump():
            names = [node.get(k, '') for k in ('content-desc', 'text')]
            if any(label == name if exact else label in name for name in names):
                position = center(node)
                if position:
                    return position
        time.sleep(0.5)
    raise AssertionError(f'Missing Android control: {label}')


def drag(start, end, millis):
    """A finger drag: down, a steady move, up (what a person does, unlike a tap or a fling)."""
    shell(f'input swipe {start[0]} {start[1]} {end[0]} {end[1]} {millis}')
    time.sleep(1.2)


def delivery_orders():
    """Two ordinary orders for this Captain, placed by the administration and started by the Captain."""
    admin = call('/auth/v1/token?grant_type=password', {'email': ADMIN, 'password': PASSWORD})['access_token']
    captain = call('/auth/v1/token?grant_type=password', {'email': CAPTAIN, 'password': PASSWORD})['access_token']
    for name in ('AlphaFixture', 'BetaFixture'):
        order = call('/rest/v1/rpc/create_order', {'p_name': name, 'p_phone': '0933000111', 'p_note': None, 'p_captain': CAPTAIN_ID,
                     'p_items': [{'product_id': PRODUCT, 'qty': 1, 'unit_price': 100}]}, admin)
        call('/rest/v1/rpc/set_order_status', {'p_order': order, 'p_status': 'in_delivery', 'p_note': None}, captain)
    assert sql(f"select count(*) from public.orders where captain_id='{CAPTAIN_ID}' and status='in_delivery'") == '2'


def motion_orders():
    province, area, company, ship, delivery = [str(uuid4()) for _ in range(5)]
    sql(f"""
        insert into public.delivery_provinces(id,name) values ('{province}','محافظة الاختبار');
        insert into public.shipping_companies(id,name) values ('{company}','شركة الشحن التجريبية');
        insert into public.delivery_areas(id,province_id,name,captain_id,delivery_fee,fulfillment_mode,shipping_company_id)
        values ('{area}','{province}','منطقة الشحن','{CAPTAIN_ID}',20,'shipping','{company}');
        insert into public.orders(id,customer_name,customer_phone,customer_address,captain_id,status,area_id,province_id,
                                  delivery_fee,items_total,list_total,total,fulfillment_warehouse_id)
        values ('{ship}','زبون الشحن التجريبي','0933000111','عنوان الاختبار','{CAPTAIN_ID}','assigned',
                '{area}','{province}',20,100,100,120,'{DESTINATION}'),
               ('{delivery}','MotionFixture','0933000222','عنوان التوصيل','{CAPTAIN_ID}','assigned',
                null,null,0,100,100,100,'{DESTINATION}');
        insert into public.order_items(order_id,product_id,qty,unit_price,list_price)
        values ('{ship}','{PRODUCT}',1,100,100), ('{delivery}','{PRODUCT}',1,100,100);
    """)


def search_field(field_id, *, focused=False, value=None, timeout=15):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        for node in dump():
            if node.get('resource-id') != field_id or node.get('class') != 'android.widget.EditText':
                continue
            if focused and node.get('focused') != 'true':
                continue
            if value is not None and node.get('text') != value:
                continue
            position = center(node)
            if position:
                return position
        time.sleep(0.3)
    raise AssertionError(f'Android input {field_id} did not reach focused={focused}, value={value!r}')


def enter_search(field_id, value):
    # A refresh or a keyboard resize can move the field between the UI dump and the tap.
    for _ in range(3):
        x, y = search_field(field_id)
        shell(f'input tap {x} {y}')
        try:
            search_field(field_id, focused=True, timeout=4)
            break
        except AssertionError:
            continue
    else:
        raise AssertionError(f'Could not focus {field_id} before typing')
    assert re.fullmatch(r'[A-Za-z0-9]+', value)
    shell(f'input text {value}')
    search_field(field_id, value=value)
    shell('input keyevent KEYCODE_BACK')
    search_field(field_id, value=value)


def orders_motion_journey():
    tap('الطلبات')
    find('orders-search')
    motion_orders()
    tap('تحديث البيانات')
    find('fresh-orders')
    delivery = find('توصيل: ', exact=False)
    shipping = find('شحن: ', exact=False)
    assert delivery[0] > shipping[0], 'Delivery belongs on the right in RTL'
    animation_scales = ('window_animation_scale', 'transition_animation_scale', 'animator_duration_scale')
    for scale in animation_scales:
        shell(f'settings put global {scale} 1')
    remote = '/sdcard/naturecare-captain-orders.mp4'
    recorder = subprocess.Popen(['adb', 'shell', 'screenrecord', '--size', '720x1600', '--bit-rate', '4000000', remote],
                                stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    try:
        time.sleep(1)
        enter_search('orders-search', 'MotionFixture')
        find('MotionFixture', exact=False)
        print('Delivery query verified before changing modes.', flush=True)
        shell(f'input tap {shipping[0]} {shipping[1]}')
        find('زبون الشحن التجريبي', exact=False)
        enter_search('shipping-search', '0933000111')
        # Feed successive taps ahead of the animation settling and verify the last choice and both search values.
        delivery = find('switch-delivery')
        shipping = find('switch-shipping')
        shell(f'input tap {delivery[0]} {delivery[1]}; input tap {shipping[0]} {shipping[1]}; input tap {delivery[0]} {delivery[1]}')
        search_field('orders-search', value='MotionFixture')
        shell(f'input tap {shipping[0]} {shipping[1]}')
        search_field('shipping-search', value='0933000111')
        tap('مسح البحث')
        find('زبون الشحن التجريبي', exact=False)
        tap('حسابي')
        tap('الإعدادات')
        find('كابتن الاختبار')
        find('محافظة الكابتن')
        find('محافظة الكابتن · ', exact=False)
        snapshot('captain-settings-identity')
        # A clipped row can still appear in the XML. Scroll until its center clears the raised sale button.
        sale_tab_y = find('tab-sale')[1]
        tap('hub-settings', move='down', above=sale_tab_y - 180)
        find('الإشعارات وفحص الاتصال', exact=False)
        shell('input keyevent KEYCODE_BACK')
        find('رجوع إلى حسابي')
        tap('رجوع إلى حسابي')
        find('المتبقي لتسليمه للإدارة')
        tap('الإشعارات')
        shell('input keyevent KEYCODE_BACK')
        tap('الطلبات')
        find('زبون الشحن التجريبي', exact=False)
    finally:
        adb('shell', 'pkill -INT screenrecord', check=False)
        recorder.communicate(timeout=20)
        recording = OUT / 'NatureCare-Captain-Android-Orders-Shipping-Settings.mp4'
        adb('pull', remote, str(recording), check=False)
        for scale in animation_scales:
            shell(f'settings put global {scale} 0')
    assert recording.is_file() and recording.stat().st_size > 10000, 'Android screen recording is missing'
    # Android's reduced-motion setting applies while the app stays open.
    tap('توصيل: ', exact=False)
    search_field('orders-search', value='MotionFixture')
    tap('شحن: ', exact=False)
    find('زبون الشحن التجريبي', exact=False)
    tap('توصيل: ', exact=False)
    tap('مسح البحث')
    print('Orders mode, RTL order, independent searches, settings, and Android back passed with motion enabled and disabled.', flush=True)


number = fixture()
adb('install', sys.argv[1])
shell(f'am start -W -n {PACKAGE}/.MainActivity')
enter('رقم الموبايل', PHONE)
enter('كلمة المرور', PASSWORD)
tap('تسجيل الدخول')
find('اليوم', timeout=60)
time.sleep(2)
# The raised «+» must show in full above the bar on Android (3.2.0 cut it at the bar's edge).
snapshot('home-bar')
orders_motion_journey()
tap('حسابي', timeout=60)
print('The Captain signed in on Android.', flush=True)
# Native regression: loading must not pass a web-only accessibility role to Android.
tap('الإعدادات')
# «جوائز المسوّقات» became «جوائز NatureCare Plus» (NatureCare Plus, 3 December 2026).
tap('جوائز NatureCare Plus')
find('لا جوائز بانتظارك الآن', timeout=60)
find('تحديث الجوائز')
snapshot('club-empty-native')
print('Club rewards opened on Android without a native accessibility role crash.', flush=True)
tap('حسابي')
# Captain 3.0.0: stock is its own bottom tab, with the incoming transfers as one of its inner tabs.
tap('المخزون')
tap('المناقلات الواردة')
find('QA-SHIP-100', exact=False)
tap(f'تفاصيل مناقلة {number}')
tap('تسجيل الاستلام')
enter(f'سليم {PRODUCT_NAME}', '65')
hold('تأكيد الاستلام بالضغط المطوّل', move='down')
state('65:35:0:0:65:1')
find('سليم 65 · في الطريق 35', exact=False, move='down')
print('Android and the database agree on the first receipt of 65 units.', flush=True)
snapshot('first-receipt')
tap('تسجيل الاستلام', move='up')
enter(f'سليم {PRODUCT_NAME}', '31')
enter(f'تالف {PRODUCT_NAME}', '2')
enter(f'ناقص {PRODUCT_NAME}', '2')
enter('سبب الفرق أو ملاحظة الاستلام', 'FixtureCountDifference', move='down')
hold('تأكيد الاستلام بالضغط المطوّل', move='down')
state('96:0:2:2:96:2')
find('سليم 96 · في الطريق 0', exact=False, move='down')
print('Android and the database agree on both receipts, 96 stock, 2 damaged and 2 missing.', flush=True)
snapshot('second-receipt')
# 3.7: the gestures that the browser cannot prove. On Android a gesture activated by hand from its own touch-down never
# started (the touch reaches it before it begins), so the basket bubble did not open and the arrange handle did not drag.
delivery_orders()
tap('الطلبات')
tap('تحديث البيانات')
tap('حالة قيد التوصيل')
x, y = node_center('سلة المنتجات · ', timeout=60)
shell(f'input tap {x} {y}')
find('سلة المنتجات', timeout=20)
snapshot('basket-open')
tap('إغلاق')
width = int(re.findall(r'(\d+)x\d+', shell('wm size'))[-1])
assert x < width / 2, 'the bubble starts on its default left side'
drag((x, y), (width - 90, max(400, y - 420)), 900)
moved = node_center('سلة المنتجات · ')
assert moved[0] > width / 2, f'the dragged bubble lands on the right side: {moved}'
snapshot('basket-moved')
print('The basket bubble opens on a tap and moves with a drag on Android.', flush=True)
hold('ترتيب يدوي، اضغط مطوّلاً ثانيتين', seconds=2.8)
find('ترتيبك', timeout=20)
first, second = node_center('اسحب لترتيب AlphaFixture'), node_center('اسحب لترتيب BetaFixture')
top, low = sorted([first, second], key=lambda point: point[1])
drag(top, (top[0], low[1] + (low[1] - top[1]) // 2), 1400)
after_top = node_center('اسحب لترتيب ' + ('BetaFixture' if top == first else 'AlphaFixture'))
assert after_top[1] < low[1] - 10, f'the dropped row changed places with its neighbour: {after_top} vs {low}'
snapshot('arrange-dragged')
# The «N تغييرات» bar reviews the moved rows, then the review sheet saves them (3.6: was a plain «حفظ»).
tap('مراجعة التغييرات')
tap('اعتماد الترتيب', timeout=20)
find('حُفظ ترتيبك', timeout=20)
print('The manual arrange handle drags a row to a new place on Android.', flush=True)
# The account and the statement as Android draws them: joined Arabic in chips and pills must not lose its last word
# («كشف القبض» once drew as «كشف»). Captured for review in the report's artifacts.
tap('حسابي')
find('المتبقي لتسليمه للإدارة', timeout=60)
time.sleep(1.5)
snapshot('account-native')
tap('كشف حساب')
find('القبض', timeout=30)
time.sleep(1)
snapshot('statement-native')
print('The account and statement screens were captured on Android.', flush=True)
(OUT / 'report.md').write_text('## Android 15 · Captain transfers\n\n'
    'The assigned Captain signed in on a native x86_64 preview. An administrator shipped 100 units. '
    'The Club rewards screen opened and displayed its empty state without a native accessibility crash. '
    'The device received 65, then 31 good units plus 2 damaged and 2 missing. '
    'The isolated database recorded exactly two receipts and 96 units in destination stock. '
    'With two orders in delivery, a tap opened the basket bubble, a drag moved it to the other side, and the '
    'manual arrange handle dragged one order past the other. The orders test checked RTL, fast switching, independent '
    'searches, settings and Android hardware back with full and reduced motion. The artifact includes the device recording.\n', encoding='utf-8')
