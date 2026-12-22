const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { before, test } = require('node:test');
let sync, validateApk;
before(async () => { ({ sync, validateApk } = await import('../scripts/approved-downloads.mjs')); });

function release(role, version, id, sha = 'a'.repeat(64)) {
  return {
    draft: false, prerelease: false, published_at: '2026-12-20T10:00:00Z', tag_name: role + '-v' + version,
    assets: [{ name: 'NatureCare-' + (role === 'marketer' ? 'Marketer' : 'Supervisor') + '-' + version + '.apk',
      id, size: 93000000, digest: 'sha256:' + sha, state: 'uploaded' }],
  };
}
const marketer = release('marketer', '1.9.4', 110);
const supervisor = release('supervisor', '1.1.3', 112);
const accept = async () => {};
const pair = async () => (await sync([marketer, supervisor], null, accept)).next;

test('approval orders versions numerically and ignores drafts, test builds, extra roles and non-official tags', async () => {
  const newest = release('marketer', '1.10.0', 115);
  const calls = [];
  const { next, failures } = await sync([
    { ...release('marketer', '2.0.0', 116), draft: true },
    { ...release('supervisor', '1.2.0', 117), prerelease: true },
    release('marketer', '1.22.0-beta', 118), release('supervisor', '1.101.0', 119),
    release('marketer', '2.04.0', 120), release('captain', '9.0.0', 121),
    newest, supervisor, marketer,
  ], null, async (role, candidate) => calls.push([role, candidate.tag_name]));
  assert.deepEqual(calls, [['marketer', newest.tag_name], ['supervisor', supervisor.tag_name]]);
  assert.deepEqual(failures, []);
  assert.deepEqual(Object.keys(next.apps), ['marketer', 'supervisor']);
  assert.equal(next.apps.marketer.code, 11000);
  assert.equal(next.apps.supervisor.code, 10103);
  assert.equal(next.apps.marketer.package, 'net.naturecare.marketer');
  assert.equal(next.apps.marketer.assetId, 115);
  assert.equal(next.apps.marketer.sha256, 'a'.repeat(64));
  assert.ok(!JSON.stringify(next).includes('http'));
});

test('idempotent checks never reissue approval, roll back or accept an asset replacement', async () => {
  const previous = await pair();
  const noVerify = () => assert.fail('unchanged or replaced versions never enter verification');
  const same = await sync([supervisor, marketer], previous, noVerify);
  assert.equal(same.changed, false);
  assert.deepEqual(same.failures, []);
  for (const bad of [
    release('marketer', '1.9.3', 111),
    release('marketer', '1.9.4', 113),
    release('marketer', '1.9.4', 110, 'b'.repeat(64)),
    { ...marketer, draft: true },
    { ...marketer, assets: [...marketer.assets, ...marketer.assets] },
  ]) {
    const result = await sync([bad, supervisor], previous, noVerify);
    assert.deepEqual(result.next, previous);
    assert.equal(result.failures.length, 1);
    assert.match(result.failures[0], /^marketer:/);
  }
});

test('no partial bootstrap or mismatched baseline, stale role does not block the other after bootstrap', async () => {
  await assert.rejects(sync([supervisor], null, accept), /missing/);
  await assert.rejects(sync([release('marketer', '1.9.3', 123), supervisor], null, accept), /baseline/);
  await assert.rejects(sync([marketer, supervisor], null, async () => { throw Error('certificate'); }), /certificate/);
  const previous = await pair();
  const updates = [release('supervisor', '1.1.4', 123, 'b'.repeat(64)), release('marketer', '1.9.5', 124, 'c'.repeat(64))];
  const result = await sync(updates, previous, async role => { if (role === 'marketer') throw Error('bad checksum'); });
  assert.equal(result.changed, true);
  assert.deepEqual(result.failures, ['marketer: bad checksum']);
  assert.deepEqual(result.next.apps.marketer, previous.apps.marketer);
  assert.equal(result.next.apps.supervisor.version, '1.1.4');
  assert.equal(previous.apps.supervisor.version, '1.1.3');
});

test('requires exactly the official complete asset and a valid sha256', async () => {
  const wrong = [
    { name: 'NatureCare-Supervisor-1.9.4.apk' }, { state: 'open' }, { size: 0 }, { size: 270000000 },
    { id: -1 }, { digest: 'sha256:xyz' }, { digest: 'a'.repeat(64) },
  ];
  for (const delta of wrong) {
    const altered = { ...marketer, assets: [{ ...marketer.assets[0], ...delta }] };
    await assert.rejects(sync([altered, supervisor], null, accept), /Missing or invalid/);
  }
});

test('release identity, package, build, environment and non-debuggable production must agree', async () => {
  const { apps } = await pair();
  const info = apps.supervisor;
  const signature = 'Number of signers: 1\nV3.0 Signer: certificate SHA-256 digest: ' + info.certificate +
    '\nVerified using v2 scheme (APK Signature Scheme v2): true\n';
  const badge = "package: name='net.naturecare.supervisor' versionCode='10103' versionName='1.1.3' platformBuildVersionName='17'";
  const xml = 'value="supervisor-production"';
  const bundle = 'kppfaheorfkpifihjcpw.supabase.co';
  validateApk(info, signature, badge, xml, bundle);
  for (const wrong of [
    { sig: signature.replace(info.certificate, apps.marketer.certificate) },
    { sig: signature.replace('signers: 1', 'signers: 2') }, { sig: signature.replace('true', 'false') },
    { badging: badge.replace('supervisor', 'marketer') }, { badging: badge.replace('10103', '10102') },
    { badging: badge.replace('1.1.3', '1.1.0') }, { badging: badge + '\napplication-debuggable' },
    { manifest: xml + ' android:testOnly' }, { manifest: xml + ' android:debuggable' },
    { manifest: 'supervisor-preview' }, { code: 'hhlxiiflagorbnodmhed.supabase.co' },
    { code: bundle + ' acceptance-only-fcm-token-never-sent-to-google' },
  ]) assert.throws(() => validateApk(info, wrong.sig || signature, wrong.badging || badge, wrong.manifest || xml, wrong.code || bundle));
});

test('publishing runs only from trusted inputs and is separate from read-only APK inspection', () => {
  const file = readFileSync('.github/workflows/approved-downloads.yml', 'utf8');
  const [verify, publish] = file.split('  publish:\n');
  assert.match(verify, /types: \[published, released\]/);
  assert.match(verify, /workflow_run\.conclusion == 'success'/);
  assert.match(verify, /ref: refs\/heads\/main/);
  assert.match(verify, /persist-credentials: false/);
  assert.doesNotMatch(verify, /contents: write/);
  assert.match(publish, /needs: verify/);
  assert.match(publish, /branch=approved-downloads/);
  assert.match(publish, /sha="\$PRIOR"/);
  assert.doesNotMatch(publish, /actions\/checkout|--force|git push|secrets\./);
});

test('manual audits reverify both signed packages but never rewrite an identical registry', async () => {
  const prior = await pair();
  const calls = [];
  const result = await sync([marketer, supervisor], prior, async role => calls.push(role), true);
  assert.deepEqual(calls, ['marketer', 'supervisor']);
  assert.deepEqual(result, { next: prior, failures: [], changed: false });
  const held = await sync([marketer, supervisor], prior, async role => {
    if (role === 'supervisor') throw Error('wrong signer');
  }, true);
  assert.deepEqual(held, { next: prior, failures: ['supervisor: wrong signer'], changed: false });
});

test('both apps advance independently, converge on a retry and refuse to republish the same bytes', async () => {
  const previous = await pair();
  const nextM = release('marketer', '1.9.5', 121, 'b'.repeat(64));
  const nextS = release('supervisor', '1.1.4', 124, 'c'.repeat(64));
  for (const role of ['marketer', 'supervisor']) {
    const candidates = [nextM, nextS, marketer, supervisor];
    const held = await sync(candidates, previous, async key => { if (key === role) throw Error('unavailable'); });
    assert.equal(held.changed, true);
    assert.deepEqual(held.next.apps[role], previous.apps[role]);
    const calls = [];
    const retry = await sync(candidates, held.next, async key => calls.push(key));
    assert.deepEqual(calls, [role]);
    assert.deepEqual(retry.failures, []);
    assert.deepEqual(Object.values(retry.next.apps).map(x => x.version), ['1.9.5', '1.1.4']);
  }
  for (const bad of [release('marketer', '1.9.5', 121), { ...nextM, published_at: '2025-01-01T00:00:00Z' }]) {
    const held = await sync([bad, supervisor], previous, () => assert.fail('invalid advance'));
    assert.equal(held.changed, false);
    assert.match(held.failures[0], /refused by the account client/);
  }
});

test('a missed tick is covered by staggered schedules and a trusted scheduled backup completion only', () => {
  const file = readFileSync('.github/workflows/approved-downloads.yml', 'utf8');
  assert.deepEqual([...file.matchAll(/cron: '([^']+)'\n +timezone: Asia\/Damascus/g)].map(m => m[1]),
    ['17 7 * * *', '37 12 * * *', '47 18 * * *']);
  for (const [path, event] of [['backup', 'schedule'], ['marketer-release', 'workflow_dispatch']]) {
    const workflow = '.github/workflows/' + path + '.yml';
    const name = readFileSync(workflow, 'utf8').match(/^name: (.*)$/m)[1];
    assert.ok(file.includes('      - ' + name + '\n'));
    assert.ok(file.includes("workflow_run.path == '" + workflow + "' &&\n      github.event.workflow_run.event == '" + event + "'"));
  }
  assert.match(file, /workflow_run.head_repository.full_name == github.repository/);
  assert.match(file, /workflow_run.head_branch == 'main'/);
  assert.match(file, /cancel-in-progress: false/);
  assert.match(file, /release.tag_name, 'marketer-v'/);
  assert.match(file, /release.tag_name, 'supervisor-v'/);
});
