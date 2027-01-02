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
# A phone without the processor's help answers slowly: every wait can be made longer, and nothing else changes.
PATIENCE = float(os.environ.get('ACCEPTANCE_PATIENCE', '1'))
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
    # On a slow device a quick swipe arrives as one touch without its way, and opens the line it began on.
    shell(f'input swipe 235 {start} 235 {end} {int(340 * PATIENCE)}')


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
    deadline = time.monotonic() + timeout * PATIENCE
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
        if move and scroll_attempts < 12:
            scroll(move)
            scroll_attempts += 1
            # The way to a row far down the page takes nothing from the time allowed for it to appear.
            deadline = max(deadline, time.monotonic() + 15 * PATIENCE)
        time.sleep(0.5)
    raise AssertionError(f'Missing Android control: {label}')


def tap(label, **kwargs):
    x, y = find(label, **kwargs)
    shell(f'input tap {x} {y}')
    time.sleep(0.4)


def hold(label, seconds=3.4, **kwargs):
    """A long press on a hold-to-confirm control (default hold 3 s): released just after it confirms, so the finger
    is not still down when the form closes and the release cannot land on the control underneath. A slow phone hears of
    the finger later than of its leaving."""
    x, y = find(label, **kwargs)
    shell(f'input swipe {x} {y} {x} {y} {int((seconds + 0.6 * (PATIENCE - 1)) * 1000)}')
    time.sleep(1)


def type_text(value):
    """`input text` stamps all its letters at once, and Android drops those a slow phone has not taken ten seconds later: a few at a time."""
    for at in range(0, len(value), 4):
        shell(f'input text {value[at:at + 4]}')


def enter(label, value, move=None):
    """Types a value and sees that every letter arrived: on a slow phone a keyboard that is only opening can lose the first ones."""
    assert re.fullmatch(r'[A-Za-z0-9]+', value)
    tap(label, editable=True, move=move)
    for _ in range(3):
        type_text(value)
        time.sleep(0.3)
        held = next((node.get('text', '') for node in dump() if label in names(node) and node.get('class') == 'android.widget.EditText'), value)
        if len(held) == len(value):
            break
        shell('input keyevent KEYCODE_MOVE_END; input keyevent ' + ' '.join(['KEYCODE_DEL'] * (len(held) + 2)))
    else:
        raise AssertionError(f'{label} holds {len(held)} letters of {len(value)}')
    hide_keyboard()


def amount(label, value, move=None):
    """Writes an amount figure by figure, and sees after each one that the field still has the focus and holds exactly what was written so far.
    Nothing is touched or written a second time: a field that loses the focus while the keyboard opens is the fault this is here to find."""
    assert re.fullmatch(r'[0-9]+', value)
    tap(label, editable=True, move=move)
    holds(label)
    for end in range(1, len(value) + 1):
        type_text(value[end - 1])
        holds(label, value[:end])
    hide_keyboard()


def holds(label, text=None):
    """Only a picture taken now counts: the last one is removed first, so that a dump that failed cannot answer with what was true before."""
    deadline, seen = time.monotonic() + 15 * PATIENCE, None
    while time.monotonic() < deadline:
        adb('shell', 'rm -f /sdcard/captain-transfer-ui.xml', check=False)
        nodes = list(dump())
        field = next((node for node in nodes if label in names(node) and node.get('class') == 'android.widget.EditText'), None)
        if field is not None:
            focus = next((' '.join(names(node)) or node.get('class') for node in nodes if node.get('focused') == 'true'), 'nothing')
            seen = f"{field.get('text')!r} with the focus on {focus}"
            if field.get('focused') == 'true' and text in (None, field.get('text')):
                return
        time.sleep(0.5)
    raise AssertionError(f'{label} should have the focus and hold {text!r}: {seen}')


def state(expected):
    for _ in range(int(12 * PATIENCE)):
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


def order_of(customer):
    found = sql(f"select id from public.orders where captain_id='{CAPTAIN_ID}' and customer_name='{customer}'")
    assert re.fullmatch(r'[0-9a-f-]{36}', found), 'Expected one assigned order for this fixture'
    return found


def back():
    """The phone's own Back key."""
    shell('input keyevent KEYCODE_BACK')
    time.sleep(0.6)


def refresh():
    """What he does to read again: the page drawn down with a finger from the top of its list, and let go."""
    drag((540, 860), (540, 1720), int(700 * PATIENCE))
    time.sleep(1.5 * PATIENCE)


def show_state(key):
    # The strip may hide even a common state on a narrow screen: all of them stand in one window.
    tap('all-statuses')
    tap('state-' + key, move='down')


def check_card(customer):
    """His order stands in the list, with the name on its line. What is typed in the search never counts as a line."""
    line = 'order-' + order_of(customer)
    find(line)
    find(customer, exact=False, exclude_fields=True)
    return line


def search(open_id, field_id, text):
    """Opens the search of the page and types: the field takes the letters at once."""
    tap(open_id)
    find(field_id, editable=True)
    assert re.fullmatch(r'[A-Za-z0-9]+', text)
    type_text(text)
    deadline = time.monotonic() + 15 * PATIENCE
    while time.monotonic() < deadline:
        if any(field_id in names(node) and node.get('text') == text for node in dump()):
            return
        time.sleep(0.3)
    raise AssertionError(f'{field_id} does not hold {text}')


def hide_keyboard():
    keyboard = shell('dumpsys input_method')
    if any(flag in keyboard for flag in ('mInputShown=true', 'mIsInputViewShown=true', 'isInputViewShown=true', 'mImeWindowVis=3')):
        back()


def orders_motion_journey():
    tap('tab-orders')
    find('orders-page')
    motion_orders()
    # Drawing the list down brings what is new into it at once.
    refresh()
    check_card('MotionFixture')
    delivery, shipping = find('mode-delivery'), find('mode-shipping')
    assert delivery[0] > shipping[0], 'Delivery belongs on the right in RTL'
    animation_scales = ('window_animation_scale', 'transition_animation_scale', 'animator_duration_scale')
    for scale in animation_scales:
        shell(f'settings put global {scale} 1')
    remote = '/sdcard/naturecare-captain-orders.mp4'
    recorder = subprocess.Popen(['adb', 'shell', 'screenrecord', '--size', '720x1600', '--bit-rate', '4000000', remote],
                                stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    try:
        time.sleep(1)
        search('orders-find', 'orders-search', 'MotionFixture')
        check_card('MotionFixture')
        hide_keyboard()
        tap('أغلق البحث')
        print('Delivery query verified before changing modes.', flush=True)
        tap('mode-shipping')
        find('shipping-screen')
        parcel = 'shipping-order-' + order_of('زبون الشحن التجريبي')
        search('shipping-search-open', 'shipping-search', '0933000111')
        find('زبون الشحن التجريبي', exact=False, exclude_fields=True)
        hide_keyboard()
        tap('رجوع إلى الشحن')
        # Successive touches ahead of the change settling: the last choice is the one that stands.
        delivery, shipping = find('mode-delivery'), find('mode-shipping')
        shell(f'input tap {delivery[0]} {delivery[1]}')
        delivery, shipping = find('mode-delivery'), find('mode-shipping')
        shell(f'input tap {shipping[0]} {shipping[1]}; input tap {delivery[0]} {delivery[1]}; input tap {shipping[0]} {shipping[1]}')
        find('shipping-screen')
        tap('tab-account')
        tap('open-hub', move='down', above=1850)
        tap('store-card', move='down')
        find('profile-screen')
        find('كابتن الاختبار')
        find('محافظة الكابتن', exact=False)
        snapshot('captain-settings-identity')
        back()
        tap('hub-preferences', move='down')
        find('preferences-screen')
        back()
        find('hub-screen')
        back()
        find('account-screen')
        tap('notifications-button')
        find('notifications-screen')
        back()
        tap('tab-orders')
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
    tap('mode-delivery')
    find('orders-page')
    tap('mode-shipping')
    find('shipping-screen')
    tap('mode-delivery')
    find('orders-page')
    print('Orders mode, RTL order, both searches, settings, and Android back passed with motion enabled and disabled.', flush=True)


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
    find('orders-page')
    refresh()
    show_state('cancelled')
    check_card('استرجاع الكابتن التجريبي')
    remote = '/sdcard/naturecare-captain-order-recovery.mp4'
    recording = OUT / 'NatureCare-Captain-Android-Order-Recovery.mp4'
    recorder = subprocess.Popen(['adb', 'shell', 'screenrecord', '--size', '720x1600',
                                 '--bit-rate', '3000000', '--time-limit', '120', remote],
                                stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    try:
        tap('order-' + restored)
        find('order-page')
        tap('order-act')
        tap('أعده إلى الجديدة')
        # What stays on the page says it; the passing word may be gone before a slow phone is read.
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
        back()
        find('orders-page')
        refresh()
        show_state('in_delivery')
        # A figure on the state is not enough: after the last cancelled order leaves, both the head of the area and the
        # line of the newly assigned order must be on screen without a scroll. An area managed by a different captain
        # may be outside this captain's list.
        find(('area-' + second_area, 'area-none'))
        line = check_card('إعادة الإسناد التجريبية')
        assert line == 'order-' + reassigned
        snapshot('reassigned-in-delivery')
        tap(line)
        find('order-page')
        tap('order-act')
        hold('confirm-delivery-hold', move='down')
        # Await the UI's receipt, then query the real ledger and read the console's own detail RPC immediately.
        find('delivery-done', timeout=30)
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
    back()
    find('orders-page')
    show_state('assigned')
    call('/rest/v1/rpc/cancel_order', {'p_order': restored, 'p_note': 'إقفال طلب الاختبار'}, admin)


number = fixture()
adb('install', sys.argv[1])
adb('shell', 'pm', 'grant', PACKAGE, 'android.permission.POST_NOTIFICATIONS', check=False)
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
back()
find('hub-screen')
back()
# The stock is a place of the bar, and what comes to him from the company is one of its parts.
tap('tab-stock')
tap('الوارد', exact=False)
tap('transfer-row-' + TRANSFER)
find('transfer-receive')
find('QA-SHIP-100', exact=False)
tap('receive-edit-' + PRODUCT)
amount('receive-later-' + PRODUCT, '35', move='down')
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
amount('receive-damaged-' + PRODUCT, '2', move='down')
amount('receive-missing-' + PRODUCT, '2', move='down')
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
back()
# The gestures that the browser cannot prove. On Android a gesture activated by hand from its own touch-down never started
# (the touch reaches it before it begins): the long touch on an order, the flower of the bar, and the row he drags.
delivery_orders()
tap('tab-orders')
refresh()
show_state('in_delivery')
alpha, beta = order_of('AlphaFixture'), order_of('BetaFixture')
hold('order-' + alpha, seconds=0.9)
find('order-menu')
snapshot('order-menu')
back()
find('orders-page')
tap('bar-flower')
find('pocket')
snapshot('bags-open')
back()
find('orders-page')
print('A long touch opens the menu of an order, and the flower opens the bags, on Android.', flush=True)
tap('orders-view')
tap('view-arrange', move='down')
find('arrange-screen')
first, second = find('area-grip-' + alpha), find('area-grip-' + beta)
top, low = sorted([first, second], key=lambda point: point[1])
drag(top, (top[0], low[1] + (low[1] - top[1]) // 2), 1400)
after_top = find('area-grip-' + (beta if top == first else alpha))
assert after_top[1] < low[1] - 10, f'the dropped row changed places with its neighbour: {after_top} vs {low}'
find('arrange-undo')
snapshot('arrange-dragged')
tap('arrange-close')
print('The arrange handle drags a row to a new place on Android.', flush=True)
# The account and the statement as Android draws them: joined Arabic must not lose its last word («كشف القبض» once drew as
# «كشف»). Captured for review in the report's artifacts.
shell(f'am force-stop {PACKAGE}')
shell(f'am start -W -n {PACKAGE}/.MainActivity')
find('tab-account', timeout=60)
# The bar can be read while the opening still lies over it; a touch then belongs to the opening.
time.sleep(3 * PATIENCE)
tap('tab-account')
find('custody-card', timeout=60)
time.sleep(1.5)
snapshot('account-native')
tap('open-hub', move='down', above=1850)
tap('hub-statement', move='down')
find('statement-screen', timeout=30)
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
    find('order-page', timeout=60)
    find(customer, exact=False, timeout=30)
    snapshot('external-order-' + launch)
    back()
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
    'With two orders in delivery, a long touch opened the menu of one, the flower opened the bags, and the arrange '
    'handle dragged one order past the other. The orders test checked RTL, fast switching, both searches, settings and '
    'Android hardware back with full and reduced motion. The artifact includes the device recording.\n', encoding='utf-8')
