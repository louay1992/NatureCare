'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const shardCount = 32;
const partner = 'tests/ads-partner-funding.test.cjs';
const slots = [...Array.from({ length: shardCount }, (_, index) => String(index + 1)), 'partner'];

function assignments(root) {
  const files = fs.readdirSync(path.join(root, 'tests'), { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.test.cjs') && !entry.name.startsWith('catalogue-'))
    .map(entry => 'tests/' + entry.name)
    .sort();
  assert.ok(files.includes(partner), 'Dedicated partner file must exist');
  const groups = new Map(slots.map(slot => [slot, []]));
  groups.get('partner').push(partner);
  files.filter(file => file !== partner).forEach((file, index) => {
    groups.get(String(1 + index % shardCount)).push(file);
  });
  assert.deepEqual([...groups.values()].flat().sort(), files);
  return groups;
}

function checkResults(groups, receipts, commit, matrixResult) {
  assert.equal(matrixResult, 'success', 'All matrix jobs must succeed');
  assert.equal(receipts.length, groups.size, 'Expected one receipt per group');
  const seen = new Set();
  for (const receipt of receipts) {
    assert.ok(groups.has(receipt.slot), 'Unknown group');
    assert.ok(!seen.has(receipt.slot), 'Duplicate group');
    assert.equal(receipt.commit, commit, 'Wrong tested commit');
    assert.equal(receipt.status, 'success', 'Unsuccessful group');
    assert.deepEqual(receipt.files, groups.get(receipt.slot), 'Changed or missing test file');
    seen.add(receipt.slot);
  }
  assert.equal(seen.size, groups.size);
}

function exerciseGate(groups, commit) {
  const good = [...groups].map(([slot, files]) => ({ slot, files, commit, status: 'success' }));
  checkResults(groups, good, commit, 'success');
  const replaceFirst = changes => [{ ...good[0], ...changes }, ...good.slice(1)];
  const failures = [
    [], good.slice(1), good.slice(0, -1), [...good, good[0]],
    [good[0], ...good.slice(0, -1)], replaceFirst({ slot: 'unrecognised' }),
    replaceFirst({ commit: 'stale-revision' }), replaceFirst({ files: [] }),
    replaceFirst({ files: [...good[0].files, partner] }),
    ...['failure', 'cancelled', 'skipped', ''].map(status => replaceFirst({ status }))
  ];
  for (const receipts of failures) assert.throws(() => checkResults(groups, receipts, commit, 'success'));
  for (const result of ['failure', 'cancelled', 'skipped', '']) {
    assert.throws(() => checkResults(groups, good, commit, result));
  }
  console.log('Gate rehearsal passed: valid results accepted and ' + (failures.length + 4) + ' invalid inputs rejected.');
}

const [mode, rootArg, expectedCommit, targetDir, slot] = process.argv.slice(2);
const root = path.resolve(rootArg);
const actualCommit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
assert.equal(actualCommit, expectedCommit);
const groups = assignments(root);

if (mode === 'run') {
  const files = groups.get(slot);
  assert.ok(files && files.length, 'Expected a populated group');
  const result = spawnSync(process.execPath, ['--test', '--test-reporter=spec', '--test-concurrency=1', ...files], {
    cwd: root, stdio: 'inherit'
  });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, 'Tests must pass before issuing a receipt');
  fs.mkdirSync(targetDir, { recursive: true });
  const receipt = { slot, files, commit: actualCommit, status: 'success' };
  fs.writeFileSync(path.join(targetDir, slot + '.json'), JSON.stringify(receipt));
} else if (mode === 'verify') {
  exerciseGate(groups, actualCommit);
  const receipts = fs.readdirSync(targetDir).map(name => JSON.parse(fs.readFileSync(path.join(targetDir, name), 'utf8')));
  checkResults(groups, receipts, actualCommit, process.env.MATRIX_RESULT);
  console.log('Verified ' + receipts.length + ' receipts and ' + receipts.flatMap(receipt => receipt.files).length + ' selected files at ' + actualCommit);
} else {
  throw Error('Unknown experiment mode');
}
