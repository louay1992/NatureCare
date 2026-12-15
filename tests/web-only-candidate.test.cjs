const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const policy = require('../config/app-build-policy.json');

test('web-only delivery defers just the candidate for the opted-in PR and its main merge', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-web-only-'));
  const candidate = 'Build connected marketer APK';
  const number = policy.webOnlyCandidatePR;
  assert.ok(Number.isSafeInteger(number) && number > 0);
  function enabled(event, ref, payload, workflow = candidate) {
    const eventPath = path.join(dir, 'event');
    const out = path.join(dir, 'output');
    fs.writeFileSync(eventPath, JSON.stringify(payload));
    fs.writeFileSync(out, '');
    const result = spawnSync(process.execPath, [path.resolve(__dirname, '../scripts/app-build-policy.cjs')], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_OUTPUT: out, GITHUB_STEP_SUMMARY: path.join(dir, 'summary'),
        GITHUB_EVENT_NAME: event, GITHUB_REF: ref, GITHUB_EVENT_PATH: eventPath, GITHUB_WORKFLOW: workflow },
    });
    assert.equal(result.status, 0, result.stderr);
    return fs.readFileSync(out, 'utf8').trim();
  }
  const normal = 'enabled=' + policy.marketerAndroidBuildsEnabled;
  const main = 'refs/heads/main';
  const ref = 'refs/pull/' + number + '/merge';
  const merge = { head_commit: { message: 'Web delivery (#' + number + ')\n\nDetails' } };
  try {
    assert.equal(enabled('pull_request', ref, {number}), 'enabled=false');
    assert.equal(enabled('push', main, merge), 'enabled=false');
    assert.equal(enabled('pull_request', ref, {number}, 'Marketer acceptance (isolated server and Android)'), normal);
    assert.equal(enabled('pull_request', 'refs/pull/99/merge', {number:99}), normal);
    assert.equal(enabled('push', main, {head_commit:{message:'Follow-up (#99)\n\nRefs (#' + number + ')'}}), normal);
    assert.equal(enabled('workflow_dispatch', main, merge), normal);
  } finally { fs.rmSync(dir, {recursive:true, force:true}); }
});
