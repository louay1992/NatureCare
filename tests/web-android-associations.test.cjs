const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function check(file, role, digest) {
  const links = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(links, [{
    relation: ['delegate_permission/common.handle_all_urls'],
    target: { namespace: 'android_app', package_name: 'net.naturecare.web.' + role,
      sha256_cert_fingerprints: [digest.match(/../g).join(':')] },
  }]);
}

test('the sales association is specific to its origin, distinct from captain', () => {
  check(path.join(root, 'apps/marketer/web/android-assetlinks.json'), 'sales',
    '99F4441DE4D86F75FFD84BBD0BFE409BD1560D213BD7D3FF98F7A307E0FF9EC5');
  assert.match(read('scripts/build-marketer-web.cjs'), /web\/android-assetlinks\.json/);
  assert.deepEqual(JSON.parse(read('.well-known/assetlinks.json')).map(e => e.target.package_name), ['net.naturecare.delivery.captain']);
});

test('the shop export supplies its own exact statement with JSON headers and rejects unrelated dotfiles', t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'nc-shop-links-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  fs.cpSync(path.join(root, 'apps/customer/public'), out, { recursive: true });
  const finish = () => execFileSync(process.execPath, [path.join(root, 'apps/customer/scripts/finish-web.cjs'), out], { stdio: 'pipe' });
  finish();
  check(path.join(out, '.well-known/assetlinks.json'), 'shop',
    '9D39DC37D3E6118E89B5CAF7FC948AF825EF64E4BCBEDC43B7BB34945A274838');
  assert.match(fs.readFileSync(path.join(out, '_headers'), 'utf8'), /\/\.well-known\/assetlinks\.json\n  Content-Type: application\/json/);
  assert.equal(fs.readFileSync(path.join(out, '_redirects'), 'utf8'), '/*  /index.html  200\n');
  fs.writeFileSync(path.join(out, '.well-known/unrelated.json'), '{}');
  assert.throws(finish, /unexpected files/);
});
