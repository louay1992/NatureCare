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


def names(node):
    # RN testIDs can be raw IDs or Android package-qualified resource names.
    resource = node.get('resource-id', '')
    # An LTR order number is isolated in RTL text. Keep its exact digits and
    # marker while removing the directional controls around it.
    labels = [re.sub(r'[\u2066-\u2069]', '', node.get(k, '')) for k in ('content-desc', 'text', 'hint')]
    return labels + [resource, resource.split(':id/')[-1]]


def find(label, editable=False, move=None, exact=True, timeout=45, above=None, exclude_fields=False):
    labels = label if isinstance(label, tuple) else (label,)
    # An emulator without hardware acceleration needs longer for the same page (one time in CI).
    deadline = time.monotonic() + timeout * float(os.environ.get('ACCEPTANCE_PATIENCE', '1'))
    scroll_attempts = 0
    while time.monotonic() < deadline:
        nodes = list(dump())
        if dismiss_launcher_anr(nodes):
            continue
        for node in nodes:
            if editable and node.get('class') != 'android.widget.EditText':
                continue
            if exclude_fields and node.get('class') == 'android.widget.EditText':
                continue
            if node.get('package') != PACKAGE:
                continue
            if not any(item == name if exact else item in name for name in names(node) for item in labels):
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
            if field_id not in names(node) or node.get('class') != 'android.widget.EditText':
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


def status_chip(key):
    # The adaptive strip may hide even a common status on narrow screens.
    tap('all-statuses')
    tap('state-' + key, move='down')


def check_card(customer):
    # A compact card groups its heading for accessibility. On Android the
    # customer's Text can be hidden behind the numbered details button. Check
    # the exact fixture number and the actual name in the sheet in that case.
    assert re.fullmatch(r'[A-Za-zء-ي ]+', customer)
    number = sql(f"select order_no from public.orders where captain_id='{CAPTAIN_ID}' and customer_name='{customer}'")
    assert re.fullmatch(r'[0-9]+', number), 'Expected one assigned order for this fixture'
    button = f'تفاصيل الطلب {number}'
    find('order-' + sql(f"select id from public.orders where captain_id='{CAPTAIN_ID}' and order_no={number}"), exclude_fields=True)
    # A query in the search field is never evidence of a matching card.
    find(customer, exact=False, exclude_fields=True)
    return number


def check_identity():
    # The compact hub puts the contact line in the profile. Previously the
    # card showed the same name, province and number directly in the hub.
    try:
        find('الملف الشخصي', timeout=5)
    except AssertionError:
        find('كابتن الاختبار')
        find('محافظة الكابتن')
        find('محافظة الكابتن · ', exact=False)
        snapshot('captain-settings-identity')
        return
    tap('الملف الشخصي')
    find('كابتن الاختبار')
    find('محافظة الكابتن · ', exact=False)
    snapshot('captain-settings-identity')
    tap('إغلاق')
    find('الملف الشخصي')


def orders_motion_journey():
    tap('tab-orders')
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
        check_card('MotionFixture')
        print('Delivery query verified before changing modes.', flush=True)
        shell(f'input tap {shipping[0]} {shipping[1]}')
        check_card('زبون الشحن التجريبي')
        enter_search('shipping-search', '0933000111')
        # Feed successive taps ahead of the animation settling and verify the last choice and both search values.
        delivery = find('switch-delivery')
        shipping = find('switch-shipping')
        shell(f'input tap {delivery[0]} {delivery[1]}; input tap {shipping[0]} {shipping[1]}; input tap {delivery[0]} {delivery[1]}')
        search_field('orders-search', value='MotionFixture')
        shell(f'input tap {shipping[0]} {shipping[1]}')
        search_field('shipping-search', value='0933000111')
        tap('مسح البحث')
        check_card('زبون الشحن التجريبي')
        tap('حسابي')
        tap('open-hub')
        check_identity()
        # A clipped row can still appear in the XML. Scroll until its center clears the raised sale button.
        sale_tab_y = find('tab-sale')[1]
        tap('hub-settings', move='down', above=sale_tab_y - 180)
        find('الإشعارات وفحص الاتصال', exact=False)
        shell('input keyevent KEYCODE_BACK')
        find('رجوع إلى حسابي')
        tap('رجوع إلى حسابي')
        find(('المتبقي للإدارة', 'المتبقي لتسليمه للإدارة'))
        tap('الإشعارات')
        shell('input keyevent KEYCODE_BACK')
        tap('tab-orders')
        check_card('زبون الشحن التجريبي')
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
    check_card('زبون الشحن التجريبي')
    tap('توصيل: ', exact=False)
    tap('مسح البحث')
    print('Orders mode, RTL order, independent searches, settings, and Android back passed with motion enabled and disabled.', flush=True)


def recovery_journey():
    """Recover in Android, then assign another cancelled order and check its actual delivery credits."""
    admin = call('/auth/v1/token?grant_type=password', {'email': ADMIN, 'password': PASSWORD})['access_token']
    captain = call('/auth/v1/token?grant_type=password', {'email': CAPTAIN, 'password': PASSWORD})['access_token']

    def provision(email):
        return call('/auth/v1/admin/users', {'email': email, 'password': PASSWORD, 'email_confirm': True}, SERVICE, SERVICE)['id']

    seller = provision('recovery-seller@example.test')
    supervisor = provision('recovery-supervisor@example.test')
    other, team, member, seller_record, first_area, second_area, product, category = (str(uuid4()) for _ in range(8))
    province = sql(f"select province_id from public.warehouses where id='{DESTINATION}'")
    sql(f"""
        insert into public.captains(id,name,phone,warehouse_id)
        values ('{other}','كابتن الإسناد الأول','0990000146','{DESTINATION}');
        insert into public.sales_teams(id,name,join_code,supervisor_auth_id,default_margin)
        values ('{team}','فريق الاسترجاع التجريبي','RECOVERY302','{supervisor}',10);
        insert into public.marketers(id,name,phone) values ('{seller_record}','مسوّقة الاسترجاع','0990000147');
        insert into public.marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status,marketer_id)
        values ('{member}','{seller}','{team}','مسوّقة الاسترجاع','0990000147','{province}','approved','{seller_record}');
        insert into public.delivery_areas(id,province_id,name,captain_id,delivery_fee)
        values ('{first_area}','{province}','منطقة الاسترجاع','{CAPTAIN_ID}',15),
               ('{second_area}','{province}','منطقة إعادة الإسناد','{other}',15);
        insert into public.product_categories(id,name) values ('{category}','أصناف اختبار الاسترجاع');
        insert into public.products(id,name,price,cost,category_id,marketer_profit_cap,app_published)
        values ('{product}','منتج اختبار الأرباح',1000,400,'{category}',200,true);
        insert into public.stock(warehouse_id,product_id,qty) values ('{DESTINATION}','{product}',12);
        insert into public.commerce_settings(id,supervisor_min,supervisor_max) values (true,0,20)
        on conflict (id) do update set supervisor_min=excluded.supervisor_min,supervisor_max=excluded.supervisor_max;
    """)
    call('/rest/v1/rpc/earnings_admin_adjust', {'p_id': str(uuid4()), 'p_user': seller, 'p_kind': 'reward',
         'p_amount': 260, 'p_reason': 'رصيد افتتاحي للاختبار'}, admin)

    def order(area, name, phone):
        args = {'p_member': member, 'p_province': province, 'p_area': area,
                'p_items': [{'product_id': product, 'qty': 1, 'profit': 100}]}
        quote = call('/rest/v1/rpc/commerce_admin_quote_order', args, admin)
        return call('/rest/v1/rpc/commerce_admin_submit_order', {
            **args, 'p_request': str(uuid4()), 'p_revision': quote['revision'],
            'p_customer': {'name': name, 'phone': phone, 'address': 'عنوان اختبار في دمشق'},
        }, admin)

    restored = order(first_area, 'استرجاع الكابتن التجريبي', '0933000146')
    reassigned = order(second_area, 'إعادة الإسناد التجريبية', '0933000147')
    for key in (restored, reassigned):
        call('/rest/v1/rpc/cancel_order', {'p_order': key, 'p_note': 'إلغاء تجريبي'}, admin)

    def details():
        return call('/rest/v1/rpc/admin_order_details', {'p_order': reassigned}, admin)

    def credits():
        return json.loads(sql(f"""select coalesce(jsonb_object_agg(role, amount), '{{}}')
            from naturecare_private.ledger_entries where order_id='{reassigned}' and kind='order_profit'"""))

    def balance(user):
        return int(sql(f"select naturecare_private.ledger_balance('{user}')::int"))

    cancelled = details()
    assert cancelled['status'] == 'cancelled' and cancelled['captain_id'] == other, cancelled
    tap('tab-orders')
    drag((540, 860), (540, 1720), 700)  # he reads again by drawing the list down
    status_chip('cancelled')
    check_card('استرجاع الكابتن التجريبي')
    remote = '/sdcard/naturecare-captain-order-recovery.mp4'
    recording = OUT / 'NatureCare-Captain-Android-Order-Recovery.mp4'
    recorder = subprocess.Popen(['adb', 'shell', 'screenrecord', '--size', '720x1600',
                                 '--bit-rate', '3000000', '--time-limit', '120', remote],
                                stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    try:
        tap('order-' + restored)
        tap('استرجاع الطلب')
        tap('أعده إلى الجديدة')
        find('order-restored', timeout=20)
        assert sql(f"select status || ':' || captain_id || ':' || (restored_at is not null) from public.orders where id='{restored}'") == f'assigned:{CAPTAIN_ID}:true'

        call('/rest/v1/rpc/admin_restore_reassign_order', {
            'p_order': reassigned, 'p_captain': CAPTAIN_ID, 'p_reason': 'موعد تجريبي مؤكد',
        }, admin)
        assigned = details()
        assert (assigned['status'], assigned['captain_id'], assigned['order_no']) == (
            'assigned', CAPTAIN_ID, cancelled['order_no'])
        call('/rest/v1/rpc/set_order_status', {'p_order': reassigned, 'p_status': 'in_delivery', 'p_note': None}, captain)
        before = {role: balance(user) for role, user in {'marketer': seller, 'supervisor': supervisor}.items()}
        assert before == {'marketer': 260, 'supervisor': 0} and credits() == {}, before
        expected = {p['role']: p['profit'] for p in details()['profits']}
        assert expected == {'marketer': 100, 'supervisor': 100}, expected
        assert all(p['balance_before'] is None and p['balance_after'] is None for p in details()['profits'])
        shell('input keyevent KEYCODE_BACK')
        drag((540, 860), (540, 1720), 700)
        status_chip('in_delivery')
        # A non-zero chip isn't enough. After the last cancelled order leaves, both the
        # sticky area header and its newly assigned card must be on screen without a scroll.
        # area-sort and area-fold buttons are not area headers. An area
        # managed by a different captain may be outside this captain's list.
        find(('area-' + second_area, 'area-none'))
        number = check_card('إعادة الإسناد التجريبية')
        assert number == str(assigned['order_no'])
        snapshot('reassigned-in-delivery')
        tap((f'تأكيد التسليم للطلب {number}', f'تم التسليم للطلب {number}', 'تم التسليم'))
        hold('confirm-delivery-hold', move='down')
        # Await the UI's receipt, then query the real ledger and read the console's own detail RPC immediately.
        find('إيصال التسليم', exact=False, timeout=30)
        delivered = details()
        assert delivered['status'] == 'delivered'
        assert credits() == expected
        for p in delivered['profits']:
            role = p['role']
            assert (p['balance_before'], p['balance_after']) == (before[role], before[role] + expected[role]), p
        assert balance(seller) == 360 and balance(supervisor) == 100
        assert sql(f"select count(*) from naturecare_private.ledger_entries where order_id='{reassigned}' and kind='order_profit'") == '2'
        (OUT / 'order-recovery-ledger.json').write_text(json.dumps({
            'order_no': delivered['order_no'], 'captain': delivered['captain_id'],
            'delivered_at': delivered['delivered_at'], 'credits': credits(), 'before': before, 'profits': delivered['profits'],
            'direct_balance': {'marketer': balance(seller), 'supervisor': balance(supervisor)},
        }, ensure_ascii=False, indent=2), encoding='utf-8')
        snapshot('order-recovery-delivered')
        print('Android recovery and reassigned delivery passed; immediate ledger and console agree: marketer 260 + 100 = 360.', flush=True)
    finally:
        adb('shell', 'pkill -INT screenrecord', check=False)
        recorder.communicate(timeout=20)
        adb('pull', remote, str(recording), check=False)
    assert recording.is_file() and recording.stat().st_size > 10000, 'Android recovery recording is missing'
    # Leave this short journey's rendered orders out of the other order-list fixture.
    tap('إغلاق', timeout=20)
    status_chip('assigned')
    call('/rest/v1/rpc/cancel_order', {'p_order': restored, 'p_note': 'إقفال طلب الاختبار'}, admin)


number = fixture()
adb('install', sys.argv[1])
shell(f'am start -W -n {PACKAGE}/.MainActivity')
enter('login-phone', PHONE)
enter('login-password', PASSWORD)
tap('login-submit')
find('dashboard-screen', timeout=60)
time.sleep(2)
# The flower must show in full over the bar on Android (3.2.0 cut the raised button at the bar's edge).
snapshot('home-bar')
recovery_journey()
orders_motion_journey()
tap('tab-account', timeout=60)
print('The Captain signed in on Android.', flush=True)
# Native regression: loading must not pass a web-only accessibility role to Android.
tap('open-hub', move='down', above=1850)
tap('hub-club-rewards', move='down')
find('club-empty', timeout=60)
find('لا هدايا بانتظارك الآن')
snapshot('club-empty-native')
print('Club rewards opened on Android without a native accessibility role crash.', flush=True)
shell('input keyevent KEYCODE_BACK')
find('hub-screen')
shell('input keyevent KEYCODE_BACK')
# The stock is a place of the bar, and what comes to him from the company is one of its parts.
tap('tab-stock')
tap('الوارد', exact=False)
tap('transfer-row-' + TRANSFER)
find('transfer-receive')
find('QA-SHIP-100', exact=False)
tap('receive-edit-' + PRODUCT)
enter('receive-later-' + PRODUCT, '35', move='down')
tap('receive-line-save')
tap('receive-review')
find('transfer-review')
hold('transfer-receive-hold', move='down')
state('65:35:0:0:65:1')
find('transfer-receive-open', timeout=30)
print('Android and the database agree on the first receipt of 65 units.', flush=True)
snapshot('first-receipt')
tap('transfer-receive-open')
tap('receive-match-' + PRODUCT)
# What he has matched leaves the list of what is left; he opens it again under the good ones.
tap('سليم، 1')
tap('receive-edit-' + PRODUCT)
enter('receive-damaged-' + PRODUCT, '2', move='down')
enter('receive-missing-' + PRODUCT, '2', move='down')
tap('receive-line-save')
tap('receive-review')
find('31')
# A difference without its reason is never sent: the press points at the field instead.
hold('transfer-receive-hold', move='down')
state('65:35:0:0:65:1')
enter('receive-note', 'FixtureCountDifference', move='down')
hold('transfer-receive-hold', move='down')
state('96:0:2:2:96:2')
find('transfer-result', timeout=30)
print('Android and the database agree on both receipts, 96 stock, 2 damaged and 2 missing.', flush=True)
snapshot('second-receipt')
shell('input keyevent KEYCODE_BACK')
# 3.7: the gestures that the browser cannot prove. On Android a gesture activated by hand from its own touch-down never
# started (the touch reaches it before it begins), so the basket bubble did not open and the arrange handle did not drag.
delivery_orders()
tap('tab-orders')
tap('تحديث البيانات')
status_chip('in_delivery')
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
try:
    find('orders-amount', timeout=5)
except AssertionError:
    hold('ترتيب يدوي، اضغط مطوّلاً ثانيتين', seconds=2.8)
else:
    tap('orders-amount')
    tap('ترتيب يدوي')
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
find(('المتبقي للإدارة', 'المتبقي لتسليمه للإدارة'), timeout=60)
time.sleep(1.5)
snapshot('account-native')
tap('كشف حساب')
find(('كشف القبض', 'القبض'), timeout=30)
time.sleep(1)
snapshot('statement-native')
print('The account and statement screens were captured on Android.', flush=True)
# Exercise the exact ACTION_VIEW links used by Android without any real push or account.
# Use two existing fixture orders so a replay of the first tap cannot pass the warm check.
for launch, customer, route in [
    ('cold', 'AlphaFixture', 'naturecare-captain:///captain.html'),
    ('warm', 'BetaFixture', 'https://naturecare-operations.netlify.app/captain.html'),
    ('canonical', 'AlphaFixture', 'https://naturecare-operations.netlify.app/captain'),
]:
    order_id = sql(f"select id from public.orders where captain_id='{CAPTAIN_ID}' and customer_name='{customer}'")
    assert re.fullmatch(r'[0-9a-f-]{36}', order_id)
    if launch == 'cold':
        shell(f'am force-stop {PACKAGE}')
    else:
        shell('input keyevent KEYCODE_HOME')
        time.sleep(1)
    url = f'{route}?order={order_id}&notification=1'
    shell(f"am start -W -a android.intent.action.VIEW -f 0x24000000 -n {PACKAGE}/.MainActivity -d '{url}'")
    find('تفاصيل الطلب', timeout=60)
    find(customer, timeout=30)
    snapshot('external-order-' + launch)
    tap('إغلاق')
    time.sleep(1)
    assert not any('Unmatched Route' in (n.get('text') or '') for n in dump())
    print('External notification opened the assigned order: ' + launch, flush=True)

(OUT / 'report.md').write_text('## Android 15 · Captain transfers\n\n'
    'Cold and warm notification links opened the exact assigned orders, including the legacy HTML route. '
    'The assigned Captain signed in on a native x86_64 preview. An administrator shipped 100 units. '
    'The Club rewards screen opened and displayed its empty state without a native accessibility crash. '
    'An order was recovered in Android. Another was reassigned by the administration and delivered in Android. '
    'The ledger and console immediately agreed on two credits, including marketer 260 + 100 = 360. '
    'The device received 65, then 31 good units plus 2 damaged and 2 missing. '
    'The isolated database recorded exactly two receipts and 96 units in destination stock. '
    'With two orders in delivery, a tap opened the basket bubble, a drag moved it to the other side, and the '
    'manual arrange handle dragged one order past the other. The orders test checked RTL, fast switching, independent '
    'searches, settings and Android hardware back with full and reduced motion. The artifact includes the device recording.\n', encoding='utf-8')
