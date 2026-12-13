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
