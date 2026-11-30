const test = require('node:test');
const assert = require('node:assert/strict');
const record = require('../docs/marketer-audit-status.json');
const { validateAudit } = require('../scripts/verify-marketer-design-gate.cjs');

test('the release gate counts whole implemented rows and retains the unfinished audit', () => {
  const counts = validateAudit(record);
  assert.ok(counts.implemented >= 25);
  assert.equal(counts.implemented + counts.partial + counts.pending, 112);
});
test('24 implemented rows and partial work cannot pass the release gate', () => {
  const altered = structuredClone(record);
  altered.items.filter(item => item.status === 'implemented').slice(24).forEach(item => item.status = 'partial');
  assert.throws(() => validateAudit(altered), /only 24/);
});
test('the design gate rejects duplicate rows or lowering the owner minimum', () => {
  const altered = structuredClone(record);
  altered.items[1].id = altered.items[0].id;
  assert.throws(() => validateAudit(altered), /IDs must be unique/);
  altered.items[1].id = 'M002';
  altered.minimum_implemented_before_update = 1;
  assert.throws(() => validateAudit(altered), /at least 25/);
});
test('a row without code and executable verification cannot count as implemented', () => {
  const altered = structuredClone(record);
  altered.items.find(item => item.status === 'implemented').evidence = [];
  assert.throws(() => validateAudit(altered), /acceptance evidence/);
});
