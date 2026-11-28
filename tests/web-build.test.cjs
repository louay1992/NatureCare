const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');

test('only the captain shell ships and every offline asset matches its digest', () => {
  execFileSync(process.execPath, ['scripts/build-web.cjs']);
  const shell = JSON.parse(fs.readFileSync('dist/offline-shell-manifest.json'));
  assert.deepEqual(Object.keys(shell).sort(), ['captain', 'schema']);
  assert.ok(fs.readFileSync('dist/captain.html', 'utf8').includes(shell.captain.version));
  for (const file of shell.captain.files) {
    assert.doesNotMatch(file.url, /^\/(owner|admin|account-setup|console)/);
    assert.equal(createHash('sha256').update(fs.readFileSync('dist' + file.url)).digest('hex'), file.sha256);
  }
  for (const name of fs.readdirSync('dist')) {
    if (name !== 'admin-subscription.css') assert.doesNotMatch(name, /^(console-work|console-routes|admin[-.]|manifest-admin)/);
  }
  assert.ok(fs.existsSync('dist/owner.html'));
});
