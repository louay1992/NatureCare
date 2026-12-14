const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const text=fs.readFileSync(path.join(__dirname,'../.github/workflows/supervisor-acceptance.yml'),'utf8');
const device=text.split('\n  device:\n')[1];

// NC355-127: the plan (docs/supervisor-app-plan.ar.md, stage 5) asks for the supervisor journeys on Android 11 and 15.
test('every supervisor device part runs on both an Android 11 (API 30) and an Android 15 (API 35) emulator',()=>{
  assert.ok(device,'the device job exists');
  assert.match(device,/api: \[30, 35\]/);
  assert.match(device,/fail-fast: false/);
  assert.ok(device.includes("system-images;android-${{ matrix.api }};google_apis;x86_64"));
  assert.doesNotMatch(device,/android-35;google_apis/);
  assert.ok(device.includes('name: supervisor-acceptance-${{ matrix.part }}-android-${{ matrix.api }}'),'one artifact per part and API level');
});

test('Android 12, 13 and 14 each check the invitation of a new second team without tripling the main matrix',()=>{
  const journey=fs.readFileSync(path.join(__dirname,'acceptance/supervisor_journey.py'),'utf8');
  assert.deepEqual([...device.matchAll(/part: invitation, api: (\d+)/g)].map(m=>Number(m[1])),[31,33,34]);
  assert.match(journey,/^@step\("switch to a new team,.*\("invitation",\)\)/m);
  assert.match(journey,/settings put system font_scale 1\.30/);
  assert.match(journey,/settings put global animator_duration_scale 0/);
});
