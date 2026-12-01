#!/usr/bin/env python3
"""Force a real Android crash, restart, and verify automatic delivery through the local Edge/SQL/dashboard API."""
import json, os, pathlib, re, subprocess, sys, time, urllib.request
from urllib.parse import urlsplit
from uuid import uuid4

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
    # The Captain acceptance APK carries the versionCode of apps/captain/app.config.js.
    root = pathlib.Path(__file__).resolve().parents[2]
    return int(subprocess.run(['node', '-p', "const c=require('./apps/captain/app.config.js');(c.expo||c).android.versionCode"],
        cwd=root, text=True, capture_output=True, timeout=30, check=True).stdout.strip())
if app == 'marketer':
    version, build = marketer_version()
    pkg = 'net.naturecare.marketer'
else:
    pkg, build = 'net.naturecare.delivery.captain.preview', captain_build()
out = pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)

def adb(*args):
    return subprocess.run(['adb', *args], text=True, capture_output=True, timeout=60, check=True).stdout

def sql(query):
    return subprocess.run(['psql', os.environ['DB_URL'], '-X', '-v', 'ON_ERROR_STOP=1', '-tAc', query], text=True, capture_output=True, timeout=30, check=True).stdout.strip()

def post(path, body, token=None, key=None):
    headers = {'apikey': key or os.environ['PUBLISHABLE_KEY'], 'content-type': 'application/json'}
    if token: headers['authorization'] = 'Bearer ' + token
    request = urllib.request.Request(api + path, data=json.dumps(body).encode(), headers=headers, method='POST')
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)

before = sql('select coalesce(max(received_at)::text,\'1970-01-01\') from naturecare_private.diagnostics_events')
adb('install', '-r', sys.argv[1])
adb('shell', 'am', 'start', '-n', pkg + '/.MainActivity')
time.sleep(8)
# am crash posts RemoteServiceException to the app's main thread. The SDK's real uncaught handler
# must save it before Android exits. No diagnostic capture/send API is invoked by this test.
adb('shell', 'am', 'crash', '--user', '0', pkg)
time.sleep(3)
adb('shell', 'am', 'start', '-n', pkg + '/.MainActivity')
deadline = time.monotonic() + 70
event = None
while time.monotonic() < deadline:
    text = sql("select json_build_object('id',id,'issue',issue_id,'payload',payload)::text from naturecare_private.diagnostics_events where app='%s' and payload->>'category'='native_crash' and received_at>'%s'::timestamptz order by received_at desc limit 1" % (app,before))
    if text:
        event = json.loads(text); break
    time.sleep(2)
assert event, 'The restarted APK must automatically deliver its native crash through the real Edge Function'
p = event['payload']
assert p['environment'] == 'acceptance' and p['platform'] == 'android' and p['build'] == build, p
if app == 'marketer':
    assert p['version'] == version, p
assert p['stack'] and p['error_type'] != 'unknown', p
assert not any(key in p for key in ['message', 'password', 'phone', 'customer', 'request', 'user']), p
# Create a dedicated synthetic reader in this isolated stack and use the exact dashboard HTTP endpoints.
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
