"""Verify the real updater flow on the separate QA package through a private TLS feed."""
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import shutil
import ssl
import subprocess
import sys
import time
from xml.etree import ElementTree

PACKAGE = 'net.naturecare.delivery.captain.preview'


def serve(folder, source):
    apk = folder / 'new.apk'
    with apk.open('rb') as stream:
        digest = hashlib.file_digest(stream, 'sha256').hexdigest()
    path = f'/downloads/releases/2.1.5/{digest}/delivery-captain.apk'
    feed = json.dumps({'schema': 1, 'sourceCommit': source, 'apps': {'captain': {
        'packageName': PACKAGE, 'versionName': '2.1.5', 'versionCode': 20105, 'minSdk': 24,
        'size': apk.stat().st_size, 'sha256': digest, 'notes': 'تحديث للاختبار', 'url': 'https://10.0.2.2' + path,
    }}}).encode()

    class Routes(BaseHTTPRequestHandler):
        protocol_version = 'HTTP/1.1'

        def do_GET(self):
            if self.path == '/downloads/latest.json':
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(feed)))
                self.end_headers()
                self.wfile.write(feed)
                self.wfile.flush()
            elif self.path == path:
                self.send_response(200)
                self.send_header('Content-Type', 'application/vnd.android.package-archive')
                self.send_header('Content-Length', str(apk.stat().st_size))
                self.end_headers()
                with apk.open('rb') as stream:
                    shutil.copyfileobj(stream, self.wfile)
                self.wfile.flush()
                self.log_message('Finished streaming the test APK (%d bytes)', apk.stat().st_size)
            else:
                self.send_error(404)

    server = ThreadingHTTPServer(('127.0.0.1', 443), Routes)
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(folder / 'server.crt', folder / 'server.key')
    server.socket = tls.wrap_socket(server.socket, server_side=True)
    server.serve_forever()


def adb(*args, timeout=60):
    return subprocess.check_output(['adb', *map(str, args)], text=True, stderr=subprocess.STDOUT, timeout=timeout)


def installed(version, build):
    package = adb('shell', 'dumpsys', 'package', PACKAGE)
    return bool(re.search(r'\bversionCode=' + str(build) + r'\b', package) and
                re.search(r'\bversionName=' + re.escape(version) + r'\s', package))


def look():
    try:
        path = '/sdcard/captain-updater-ui.xml'
        result = adb('shell', 'uiautomator', 'dump', path, timeout=20)
        if 'dumped to' not in result:
            return []
        return list(ElementTree.fromstring(adb('exec-out', 'cat', path)).iter('node'))
    except (ElementTree.ParseError, subprocess.SubprocessError):
        return []


def words(node):
    return ' '.join(node.get(key, '') for key in ('text', 'content-desc')).strip()


def wait_for(predicate, name, timeout=80):
    deadline = time.monotonic() + timeout
    observed = set()
    while time.monotonic() < deadline:
        nodes = look()
        if dismiss_launcher_anr(nodes):
            if name in ('تحديث جديد متاح', 'رقم الموبايل'):
                launch()
            continue
        for node in nodes:
            if predicate(node):
                return node
            if words(node):
                observed.add(words(node))
        time.sleep(1)
    raise AssertionError(f'{name} was missing. Observed: {sorted(observed)}')


def text(label, timeout=80):
    return wait_for(lambda node: label in words(node), label, timeout)


def tap(node):
    left, top, right, bottom = map(int, re.findall(r'\d+', node.attrib['bounds']))
    adb('shell', 'input', 'tap', (left + right) // 2, (top + bottom) // 2)


def dismiss_launcher_anr(nodes):
    system_dialog = [node for node in nodes if node.get('package') == 'android']
    if not any(node.get('text') == "Pixel Launcher isn't responding" for node in system_dialog):
        return False
    close = next((node for node in system_dialog if node.get('resource-id') == 'android:id/aerr_close'), None)
    if close is None:
        return False
    tap(close)
    return True


def launch():
    adb('shell', 'am', 'start', '-W', '-n', f'{PACKAGE}/.MainActivity')


def verify(folder):
    adb('install', folder / 'old.apk', timeout=95)
    assert installed('2.1.4', 20104)
    adb('shell', 'appops', 'set', PACKAGE, 'REQUEST_INSTALL_PACKAGES', 'allow')
    launch()
    wait_for(lambda node: '2.1.5' in words(node) and node.get('package') == PACKAGE,
             'the automatic 2.1.5 notice', timeout=130)
    print('The app found build 20105 automatically on startup.', flush=True)
    tap(text('تحديث الآن', timeout=110))
    print('The download was requested from the update sheet.', flush=True)
    text('تم التحقق من التحديث، جاهز للتثبيت', timeout=210)
    print('The app verified the downloaded APK and offered the install button.', flush=True)
    tap(text('تثبيت التحديث'))
    tap(wait_for(lambda node: node.get('class', '').endswith('Button') and
                 any(word.lower() in ('install', 'update') for word in words(node).split()), 'system Install button'))
    for _ in range(90):
        if installed('2.1.5', 20105):
            break
        time.sleep(1)
    assert installed('2.1.5', 20105), 'Package Manager did not apply the in-app signed update'
    print('Package Manager confirmed that build 20105 replaced build 20104.', flush=True)
    next_control = wait_for(
        lambda node: (node.get('package') == PACKAGE and 'رقم الموبايل' in words(node))
        or (node.get('package') != PACKAGE and node.get('class', '').endswith('Button')
            and node.get('text', '').lower() == 'open'),
        'installed app login or Android installer Open button',
    )
    if next_control.get('package') != PACKAGE:
        tap(next_control)
        text('رقم الموبايل')
    assert not any('تحديث جديد متاح' in words(node) for node in look())
    print('The updated app opened on Android without offering the same version again.', flush=True)


if __name__ == '__main__':
    command = sys.argv[1]
    path = Path(sys.argv[2]).resolve()
    if command == 'serve':
        serve(path, sys.argv[3])
    elif command == 'verify':
        verify(path)
    else:
        raise SystemExit('Expected serve or verify')
