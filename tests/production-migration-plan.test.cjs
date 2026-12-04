const assert = require('node:assert/strict');
const test = require('node:test');
const { productionMigrationPlan, assertProductionJournal } = require('../scripts/verify-subscription-production.cjs');

const previewOnlyFiles = [
  '20261204120000_ads_funding.sql',
  '20261204120100_ads_creative_storage.sql',
  '20261204120200_ads_wallet_statement.sql',
  '20261204120300_ads_order_attribution.sql',
  '20261204120400_ads_meta_connect.sql',
  '20261204120500_ads_ad_accounts.sql',
];
const productionFiles = [
  '20261125120000_subscription_setup.sql',
  '20261204110000_investment_positions.sql',
  '20261204120600_ads_funding_followup.sql',
  '20261205120000_remove_expired_requests.sql',
];
const sourceJournal = [
  { version: '20261125120000', name: 'subscription_setup' },
  { version: '20261204110000', name: 'investment_positions' },
  { version: '20261204120600', name: 'ads_funding_followup' },
  { version: '20261205120000', name: 'remove_expired_requests' },
];
const migrationFiles = [...productionFiles, ...previewOnlyFiles].reverse();

test('only the named Ads files are preview-only and later source migrations remain required', () => {
  const plan = productionMigrationPlan(migrationFiles);
  assert.deepEqual(plan.previewOnlyFiles, previewOnlyFiles);
  assert.deepEqual(plan.productionFiles, productionFiles);
  assert.deepEqual(plan.sourceJournal, sourceJournal);

  const journal = sourceJournal.map(row => ({ ...row, statements_md5: null }));
  assert.doesNotThrow(() => assertProductionJournal(journal, plan.sourceJournal));
});

test('production journal rejects a missing migration, unexpected version, or wrong name', () => {
  const plan = productionMigrationPlan(migrationFiles);
  assert.throws(() => assertProductionJournal(sourceJournal.slice(1), plan.sourceJournal), 'missing required historical migration');
  assert.throws(() => assertProductionJournal(sourceJournal.slice(0, -1), plan.sourceJournal), 'missing required future migration');
  assert.throws(() => assertProductionJournal([
    ...sourceJournal, { version: '20261206120500', name: 'unknown_migration' },
  ], plan.sourceJournal), 'unrecognized version');
  assert.throws(() => assertProductionJournal([
    ...sourceJournal.slice(0, 3), { ...sourceJournal[3], name: 'wrong_name' },
  ], plan.sourceJournal), 'wrong name for a known version');
});

test('production journal rejects every preview-only Ads row', () => {
  const plan = productionMigrationPlan(migrationFiles);
  for (const file of previewOnlyFiles) {
    const row = { version: file.slice(0, 14), name: file.slice(15, -4) };
    const journal = [...sourceJournal, row].sort((a, b) => a.version.localeCompare(b.version));
    assert.throws(() => assertProductionJournal(journal, plan.sourceJournal), file);
  }
});

test('production migration plan refuses missing preview-only source files', () => {
  for (const file of previewOnlyFiles) {
    assert.throws(() => productionMigrationPlan(migrationFiles.filter(candidate => candidate !== file)), file);
  }
});
