#!/usr/bin/env python3
"""Install the exact signed preview over its prior release and cold-start it.

No account login, production writes, permission grants, or OTA publication.
The EAS job supplies authenticated artifact downloads; targets pin their hashes.
"""
import hashlib
import json
import os
import pathlib
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
import zipfile

target = json.loads(pathlib.Path(sys.argv[1]).read_text())
expected_hash = os.environ.get('PREVIEW_EXPECTED_APK_SHA256', target.get('apk_sha256', ''))
assert re.fullmatch(r'[a-f0-9]{64}', expected_hash), 'Expected the independently verified APK SHA-256'
if target.get('apk_sha256'):
    assert target['apk_sha256'] == expected_hash
target['apk_sha256'] = expected_hash
out = pathlib.Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
apk, old = map(pathlib.Path, sys.argv[3:5])
pkg = target['package']
assert pkg in ('net.naturecare.marketer.preview', 'net.naturecare.delivery.captain.preview')
assert hashlib.sha256(apk.read_bytes()).hexdigest() == target['apk_sha256']
assert hashlib.sha256(old.read_bytes()).hexdigest() == target['previous_apk_sha256']
with zipfile.ZipFile(apk) as archive:
    manifest = json.loads(archive.read('assets/app.manifest'))
assert manifest['runtimeVersion'] == target['runtime']
embedded_id = manifest['id']
steps = []


def adb(*args, binary=False, check=True):
    p = subprocess.run(['adb', *args], capture_output=True, text=not binary, timeout=180)
    if check and p.returncode:
        raise RuntimeError('adb failed: ' + str(p.stderr))
    return p.stdout


def record(message):
    steps.append(message)
    print(message, flush=True)


def dump():
    adb('shell', 'rm', '-f', '/sdcard/integrated-preview-ui.xml', check=False)
    adb('shell', 'uiautomator', 'dump', '/sdcard/integrated-preview-ui.xml', check=False)
    raw = adb('exec-out', 'cat', '/sdcard/integrated-preview-ui.xml', check=False)
    if not raw.lstrip().startswith('<?xml'):
        return ET.fromstring('<hierarchy/>')
    (out / 'latest.xml').write_text(raw)
    return ET.fromstring(raw)


def wait_login(timeout=180):
    until = time.monotonic() + timeout
    while time.monotonic() < until:
        labels = [node.get(k, '') for node in dump().iter('node') for k in ('text', 'content-desc')]
        if all(any(expected in label for label in labels) for expected in ('تسجيل الدخول', embedded_id[:8], target['version'])):
            return
        time.sleep(2)
    raise AssertionError('The exact embedded preview did not render its login screen')


def screenshot(name):
    (out / (name + '.png')).write_bytes(adb('exec-out', 'screencap', '-p', binary=True))
    dump()


try:
    fixture = target['official_fixture']
    assert fixture['package'] == pkg.removesuffix('.preview')
    assert fixture['url'].startswith('https://github.com/louay1992/NatureCare/releases/download/')
    official = out.parent / 'official-coexistence-fixture.apk'
    subprocess.run(['curl', '--fail', '--location', '--silent', '--show-error', fixture['url'], '--output', str(official)], check=True, timeout=180)
    assert hashlib.sha256(official.read_bytes()).hexdigest() == fixture['sha256']
    adb('install', '-r', str(official))
    assert 'versionCode=' + str(fixture['version_code']) + ' ' in adb('shell', 'dumpsys', 'package', fixture['package'])
    record('Installed the independently pinned official package before the isolated preview')
    adb('install', '-r', str(old))
    details = adb('shell', 'dumpsys', 'package', pkg)
    assert 'versionCode=' + str(target['previous_version_code']) + ' ' in details
    record('Installed the pinned previous preview APK')
    adb('install', '-r', str(apk))
    details = adb('shell', 'dumpsys', 'package', pkg)
    assert 'versionCode=' + str(target['version_code']) + ' ' in details
    (out / 'package.txt').write_text(details)
    installed = adb('shell', 'pm', 'path', pkg).strip().removeprefix('package:')
    assert target['apk_sha256'] in adb('shell', 'sha256sum', installed)
    record('Android accepted the signed in-place upgrade to the exact new version')
    adb('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP')
    adb('shell', 'wm', 'dismiss-keyguard')
    adb('logcat', '-c')
    if pkg == 'net.naturecare.delivery.captain.preview':
        # The existing captain acceptance established that the continuously animated
        # logo prevents UIAutomator's idle dump. Use the real Android reduced-motion
        # preference, without changing application code or the distributed APK.
        for setting in ('window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'):
            adb('shell', 'settings', 'put', 'global', setting, '0')
        record('Used the system reduced-motion path for stable captain UI hierarchy capture')
    adb('shell', 'am', 'start', '-W', '-n', pkg + '/.MainActivity')
    wait_login()
    screenshot('01-upgraded-login')
    record('The embedded JavaScript rendered the new version and update UUID on the real Android UI')
    adb('shell', 'am', 'force-stop', pkg)
    adb('shell', 'am', 'start', '-W', '-n', pkg + '/.MainActivity')
    wait_login(120)
    screenshot('02-cold-start')
    record('The upgraded preview cold-started successfully a second time')
    assert 'versionCode=' + str(fixture['version_code']) + ' ' in adb('shell', 'dumpsys', 'package', fixture['package'])
    installed_official = adb('shell', 'pm', 'path', fixture['package']).strip().removeprefix('package:')
    assert fixture['sha256'] in adb('shell', 'sha256sum', installed_official)
    record('The official package remained installed at its original version beside the new preview')
    crash = adb('logcat', '-d', '-b', 'crash')
    (out / 'crash.txt').write_text(crash)
    assert not re.search(r'FATAL EXCEPTION|Fatal signal', crash), crash
    result = {'passed': True, 'target': target, 'embedded_update_id': embedded_id,
              'steps': steps, 'api': adb('shell', 'getprop', 'ro.build.version.sdk').strip(),
              'abi': adb('shell', 'getprop', 'ro.product.cpu.abilist').strip(),
              'limits': ['No signed-in data-retention claim', 'No live notification or biometric hardware test',
                         'No OTA publication; a new runtime cannot consume old-runtime updates']}
    (out / 'result.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
finally:
    screenshot('final')
    (out / 'logcat.txt').write_text(adb('logcat', '-d', check=False))
    (out / 'steps.json').write_text(json.dumps(steps, ensure_ascii=False, indent=2) + '\n')
    (out.parent / 'official-coexistence-fixture.apk').unlink(missing_ok=True)
