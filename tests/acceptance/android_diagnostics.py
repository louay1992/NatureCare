#!/usr/bin/env python3
"""Force a real Android crash, restart, and verify automatic delivery through the local Edge/SQL/dashboard API."""
import json, os, pathlib, re, subprocess, sys, time, traceback, urllib.request
import xml.etree.ElementTree as ET
from urllib.parse import urlsplit
from uuid import uuid4


def redact(text):
    # Artifact diagnostics must not expose credentials or contact values, including in subprocess errors.
    for name, value in os.environ.items():
        if value and len(value) >= 8 and (re.search(r'KEY|TOKEN|SECRET|PASSWORD', name) or name == 'DB_URL'):
            text = text.replace(value, '[redacted]')
    text = re.sub(r'(?i)\bBearer\s+\S+|\b(?:sb_secret_|sb_publishable_)[A-Za-z0-9_-]+|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+', '[redacted]', text)
    text = re.sub(r'(?i)(password|authorization|api[_-]?key|access[_-]?token|refresh[_-]?token)(\s*[=:]\s*)[^\s,;]+', r'\1\2[redacted]', text)
    text = re.sub(r'(?i)\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|(?<!\w)(?:\+?963|00963|09)\d{8,10}\b', '[redacted]', text)
    # Keep exception types and frames; arbitrary exception messages can contain application data.
    return re.sub(r'(\b[\w.$]*(?:Exception|Error)):\s*([^\n]*)',
                  lambda match: match.group(0) if match.group(2) == 'shell-induced crash' else match.group(1) + ': [message redacted]', text)


if __name__ == '__main__' and sys.argv[1:] == ['--redact-logcat']:
    sys.stdout.write(redact(sys.stdin.read()))
    sys.exit(0)

api = os.environ['API_URL']
assert re.fullmatch(r'http://(127\.0\.0\.1|localhost):54321', api), 'Isolated acceptance server only'
assert urlsplit(os.environ['DB_URL']).hostname in ('localhost','127.0.0.1','::1'), 'Isolated database only'
app = sys.argv[3] if len(sys.argv) > 3 else 'marketer'
assert app in ('marketer','captain')
def marketer_version():
    # The marketer APK and its diagnostic metadata share this reviewed source identity.
    root = pathlib.Path(__file__).resolve().parents[2]
    config = json.loads((root / 'apps/marketer/app.json').read_text())['expo']
    return config['version'], config['android']['versionCode']

def captain_build():
    # pkg is the preview package. Read the same profile used to build its APK,
    # even though the build step's CAPTAIN_PREVIEW does not persist to this step.
    root = pathlib.Path(__file__).resolve().parents[2]
    return int(subprocess.run(['node', '-p', "const c=require('./apps/captain/app.config.js');(c.expo||c).android.versionCode"],
        cwd=root, env={**os.environ, 'CAPTAIN_PREVIEW': '1'},
        text=True, capture_output=True, timeout=30, check=True).stdout.strip())
if app == 'marketer':
    version, build = marketer_version()
    pkg = 'net.naturecare.marketer'
else:
    pkg, build = 'net.naturecare.delivery.captain.preview', captain_build()
out = pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
attempt = {'phase': 'setup', 'processes': [], 'expected': {'app': app, 'build': build, 'environment': 'acceptance'}}
before = None

def adb(*args):
    result = subprocess.run(['adb', *args], text=True, capture_output=True, timeout=60)
    # pidof exits 1 without output when the process is gone. An offline/failed adb is not process death.
    absent = args[:2] == ('shell', 'pidof') and result.returncode == 1 and not (result.stdout.strip() or result.stderr.strip())
    if result.returncode != 0 and not absent:
        raise RuntimeError('ADB command failed: ' + args[0])
    return result.stdout


def process_ids():
    value = adb('shell', 'pidof', pkg).strip()
    assert not value or re.fullmatch(r'[1-9]\d*(?:\s+[1-9]\d*)*', value), 'Unexpected process query result'
    pids = sorted(int(pid) for pid in value.split())
    state = {'phase': attempt['phase'], 'pids': pids}
    if not attempt['processes'] or attempt['processes'][-1] != state:
        attempt['processes'].append(state)
    return pids


def wait_process(predicate, message):
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        pids = process_ids()
        if predicate(pids):
            return pids
        time.sleep(0.5)
    raise AssertionError(message)


def launch(previous=None):
    # DiagnosticsProvider initializes the native SDK before the Activity launches. Waiting for
    # launch plus a live process checks that boundary; a fixed sleep cannot establish it.
    result = adb('shell', 'am', 'start', '-W', '-n', pkg + '/.MainActivity')
    assert re.search(r'^Status:\s*ok\s*$', result, re.M), 'Android did not complete the Activity launch'
    pids = wait_process(lambda values: len(values) == 1 and values[0] != previous,
                        'The completed launch must have a live, different app process')
    return pids[0]


def crash_and_restart():
    attempt['phase'] = 'first_launch'
    old_pid = launch()
    attempt['phase'] = 'crash_exit'
    # Target exactly the observed process. Sentry's uncaught handler must finish saving before
    # the next launch; do not force-stop or kill it to make this assertion pass.
    adb('shell', 'am', 'crash', '--user', '0', str(old_pid))
    wait_process(lambda values: old_pid not in values, 'The crashed process did not exit')
    attempt['phase'] = 'restart'
    new_pid = launch(previous=old_pid)
    assert new_pid != old_pid, 'The crash test must restart a different process'

def sql(query):
    return subprocess.run(['psql', os.environ['DB_URL'], '-X', '-v', 'ON_ERROR_STOP=1', '-tAc', query], text=True, capture_output=True, timeout=30, check=True).stdout.strip()

def post(path, body, token=None, key=None):
    headers = {'apikey': key or os.environ['PUBLISHABLE_KEY'], 'content-type': 'application/json'}
    if token: headers['authorization'] = 'Bearer ' + token
    request = urllib.request.Request(api + path, data=json.dumps(body).encode(), headers=headers, method='POST')
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


def failure_evidence(error):
    attempt['error_type'] = type(error).__name__
    attempt['frames'] = [{'file': pathlib.Path(frame.filename).name, 'line': frame.lineno, 'function': frame.name}
                         for frame in traceback.extract_tb(error.__traceback__)]
    attempt['unavailable'] = []
    if not attempt.get('isolated_emulator'):
        attempt['unavailable'] = ['device evidence: emulator isolation was not established']
        (out / 'failure.json').write_text(json.dumps(attempt, indent=2))
        return
    try:
        log = adb('logcat', '-d', '-v', 'threadtime', 'AndroidRuntime:E', 'ActivityManager:I', 'ActivityTaskManager:I', 'Sentry:E', '*:S')
        (out / 'logcat.txt').write_text(redact(log))
    except Exception:
        attempt['unavailable'].append('logcat')
    try:
        adb('shell', 'rm', '-f', '/sdcard/naturecare-diagnostics.xml')
        adb('shell', 'uiautomator', 'dump', '/sdcard/naturecare-diagnostics.xml')
        tree = ET.fromstring(adb('exec-out', 'cat', '/sdcard/naturecare-diagnostics.xml'))
        for node in tree.iter():
            for field in ('text', 'content-desc', 'hint'):
                if node.get(field):
                    node.set(field, '[redacted]')
        (out / 'window.xml').write_bytes(ET.tostring(tree, encoding='utf-8', xml_declaration=True))
    except Exception:
        attempt['unavailable'].append('window')
    try:
        # A fresh, cleared acceptance installation is exercised before any account login or customer data.
        assert attempt.get('cleared_installation'), 'Do not capture retained account data'
        picture = subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True, timeout=20, check=True).stdout
        assert picture.startswith(b'\x89PNG\r\n\x1a\n')
        (out / 'screen.png').write_bytes(picture)
    except Exception:
        attempt['unavailable'].append('screenshot')
    try:
        # No payload, actor, installation, account, stack, message or authentication values are exported.
        data = sql("select coalesce(json_agg(x),'[]'::json)::text from (select app,build,payload->>'category' as category,payload->>'environment' as environment,count(*) as events,max(received_at) as last_received from naturecare_private.diagnostics_events where app='%s' and received_at>'%s'::timestamptz group by app,build,payload->>'category',payload->>'environment') x" % (app, before or '1970-01-01'))
        (out / 'event-counts.json').write_text(json.dumps(json.loads(data), indent=2))
    except Exception:
        attempt['unavailable'].append('event_counts')
    (out / 'failure.json').write_text(json.dumps(attempt, indent=2))


def run():
    global before
    # Clearing this isolated APK makes both the event provenance and pre-login screenshots unambiguous.
    assert adb('shell', 'getprop', 'ro.kernel.qemu').strip() == '1', 'Diagnostics acceptance requires a disposable emulator'
    attempt['isolated_emulator'] = True
    before = sql('select coalesce(max(received_at)::text,\'1970-01-01\') from naturecare_private.diagnostics_events')
    adb('install', '-r', sys.argv[1])
    assert adb('shell', 'pm', 'clear', pkg).strip() == 'Success', 'Could not reset the isolated acceptance installation'
    attempt['cleared_installation'] = True
    adb('logcat', '-c')
    crash_and_restart()
    attempt['phase'] = 'automatic_delivery'
    # NativeDiagnostics flushes after 1s and every 30s. Keep the existing 70s delivery window.
    deadline = time.monotonic() + 70
    event = None
    while time.monotonic() < deadline:
        text = sql("select json_build_object('id',id,'issue',issue_id,'payload',payload)::text from naturecare_private.diagnostics_events where app='%s' and payload->>'category'='native_crash' and received_at>'%s'::timestamptz order by received_at desc limit 1" % (app,before))
        if text:
            event = json.loads(text); break
        time.sleep(2)
    assert event, 'The restarted APK must automatically deliver its native crash through the real Edge Function'
    attempt['phase'] = 'event_assertions'
    p = event['payload']
    assert p['environment'] == 'acceptance' and p['platform'] == 'android' and p['build'] == build, p
    if app == 'marketer':
        assert p['version'] == version, p
    assert p['stack'] and p['error_type'] != 'unknown', p
    assert not any(key in p for key in ['message', 'password', 'phone', 'customer', 'request', 'user']), p
    # Create a dedicated synthetic reader in this isolated stack and use the exact dashboard HTTP endpoints.
    attempt['phase'] = 'dashboard'
    email, password = 'diagnostics-'+uuid4().hex+'@example.test', 'DiagnosticsAcceptance#2026'
    reader = post('/auth/v1/admin/users', {'email':email,'password':password,'email_confirm':True}, os.environ['SERVICE_KEY'], os.environ['SERVICE_KEY'])['id']
    assert re.fullmatch(r'[a-f0-9-]{36}', reader)
    sql("insert into public.admins(email,auth_user_id) values('%s','%s'); insert into naturecare_private.diagnostics_access(user_id,can_write) values('%s',false)" % (email,reader,reader))
    session = post('/auth/v1/token?grant_type=password', {'email':email,'password':password})
    token = session['access_token']
    directory = post('/rest/v1/rpc/diagnostics_directory', {'p_filters':{'app':app,'environment':'acceptance'}}, token)
    assert any(row['id'] == event['issue'] for row in directory['rows']), directory
    details = post('/rest/v1/rpc/diagnostics_details', {'p_issue':event['issue']}, token)
    assert any(row['id'] == event['id'] for row in details['events']), details
    (out / 'diagnostics.json').write_text(json.dumps({'event':event,'dashboard_total':directory['total'],'without_user_action':True}, indent=2))
    (out / 'report.md').write_text('## Automatic Android diagnostics\n\nPASS: actual APK uncaught native crash → private disk queue → automatic restart delivery → local Edge Function → PostgreSQL → dashboard directory and details. No Send Report action.\n')
    print('PASS: actual Android crash automatically delivered and visible through dashboard HTTP APIs')


if __name__ == '__main__':
    try:
        run()
    except Exception as error:
        failure_evidence(error)
        frame = attempt['frames'][-1] if attempt.get('frames') else {'file': 'android_diagnostics.py', 'line': 0}
        # Exception values can contain SQL credentials or unexpected payload data; keep only type/location.
        print('FAIL: native diagnostics phase=%s at %s:%s (%s); see redacted failure artifacts' %
              (attempt['phase'], frame['file'], frame['line'], type(error).__name__), file=sys.stderr)
        sys.exit(1)
