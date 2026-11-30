#!/usr/bin/env python3
"""Force a real Android crash, restart, and verify automatic delivery through the local Edge/SQL/dashboard API."""
import json, os, pathlib, re, subprocess, sys, time, urllib.request

api = os.environ['API_URL']
assert re.fullmatch(r'http://(127\.0\.0\.1|localhost):54321', api), 'Isolated acceptance server only'
pkg = 'net.naturecare.marketer'
out = pathlib.Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)

def adb(*args):
    return subprocess.run(['adb', *args], text=True, capture_output=True, timeout=60, check=True).stdout

def sql(query):
    return subprocess.run(['psql', os.environ['DB_URL'], '-tAc', query], text=True, capture_output=True, timeout=30, check=True).stdout.strip()

def post(path, body, token=None):
    headers = {'apikey': os.environ['PUBLISHABLE_KEY'], 'content-type': 'application/json'}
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
    text = sql("select json_build_object('id',id,'issue',issue_id,'payload',payload)::text from naturecare_private.diagnostics_events where app='marketer' and payload->>'category'='native_crash' and received_at>'%s'::timestamptz order by received_at desc limit 1" % before)
    if text:
        event = json.loads(text); break
    time.sleep(2)
assert event, 'The restarted APK must automatically deliver its native crash through the real Edge Function'
p = event['payload']
assert p['environment'] == 'acceptance' and p['platform'] == 'android' and p['build'] == 10210, p
assert p['stack'] and p['error_type'] != 'unknown', p
assert not any(key in p for key in ['message', 'password', 'phone', 'customer', 'request', 'user']), p
# Grant the existing isolated admin read access, then use the exact HTTP endpoints that power the dashboard.
sql("insert into naturecare_private.diagnostics_access(user_id,can_write) select auth_user_id,false from admins where email='acceptance-admin@example.test' on conflict(user_id) do nothing")
session = post('/auth/v1/token?grant_type=password', {'email':'acceptance-admin@example.test','password':'Accept#2026'})
token = session['access_token']
directory = post('/rest/v1/rpc/diagnostics_directory', {'p_filters':{'app':'marketer','environment':'acceptance'}}, token)
assert any(row['id'] == event['issue'] for row in directory['rows']), directory
details = post('/rest/v1/rpc/diagnostics_details', {'p_issue':event['issue']}, token)
assert any(row['id'] == event['id'] for row in details['events']), details
(out / 'diagnostics.json').write_text(json.dumps({'event':event,'dashboard_total':directory['total'],'without_user_action':True}, indent=2))
(out / 'report.md').write_text('## Automatic Android diagnostics\n\nPASS: actual APK uncaught native crash → private disk queue → automatic restart delivery → local Edge Function → PostgreSQL → dashboard directory and details. No Send Report action.\n')
print('PASS: actual Android crash automatically delivered and visible through dashboard HTTP APIs')
