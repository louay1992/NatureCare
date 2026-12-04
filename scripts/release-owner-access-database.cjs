const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { connectProduction } = require('./production-postgres.cjs');
const {
  sourceMigrationFiles, productionMigrationPlan, reviewedAdsSources, assertAdsMigrationText, assertProductionAdsArtifacts,
} = require('./production-ads-plan.cjs');
const {
  productionReleaseState, reviewedOwnerAccessSources, ownerAccessFunctionSnapshot, assertOwnerAccessProtections,
} = require('./production-owner-access-plan.cjs');
const {
  migrationBody, assertReleaseInputs, lockProductionRelease, recordReviewedMigration, protectedData,
} = require('./release-ads-database.cjs');
const { bootstrap } = require('../tests/database-fixture.cjs');

async function ownerAccessExpectedFunctions(adsPlan, sources) {
  const { PGlite } = await import('@electric-sql/pglite');
  const expected = new PGlite();
  try {
    await bootstrap(expected, { migrationFiles: adsPlan.fullJournal.map(({ version, name }) => `${version}_${name}.sql`) });
    const pending = await ownerAccessFunctionSnapshot(expected);
    for (const migration of sources) await expected.exec(migrationBody(migration.source));
    return { pending, applied: await ownerAccessFunctionSnapshot(expected) };
  } finally {
    await expected.close();
  }
}

async function ownerAccessData(client) {
  const { rows: [snapshot] } = await client.query(`select
    (select md5(coalesce(jsonb_agg(to_jsonb(a) order by a.id)::text,'[]')) from naturecare_private.ads_settings a) ads_settings,
    (select count(*)::text from naturecare_private.ads_campaigns) ads_campaigns,
    (select count(*)::text from naturecare_private.ads_quotes) ads_quotes,
    (select count(*)::text from naturecare_private.ads_receipts) ads_receipts,
    (select count(*)::text from naturecare_private.ads_ad_accounts) ads_accounts,
    (select md5(coalesce(jsonb_agg(to_jsonb(a) order by a.email)::text,'[]')) from public.admins a) administrators,
    (select md5(coalesce(jsonb_agg(to_jsonb(o) order by o.user_id)::text,'[]')) from public.subscription_owners o) owners,
    (select md5(coalesce(jsonb_agg(jsonb_build_object('permissions', null) || to_jsonb(i) order by i.email)::text,'[]'))
       from public.subscription_admin_invites i) invitations`);
  return { ...await protectedData(client), ...snapshot };
}

async function installReviewedOwnerAccess(client, operation, expected) {
  assert.ok(operation === 'dry-run' || operation === 'apply', 'Unexpected release operation');
  const adsPlan = productionMigrationPlan(sourceMigrationFiles);
  const adsSources = reviewedAdsSources();
  const sources = reviewedOwnerAccessSources();
  const readJournal = async () => (await client.query(
    'select version,name,statements from supabase_migrations.schema_migrations order by version',
  )).rows;
  await client.query('begin isolation level repeatable read');
  try {
    await lockProductionRelease(client);
    const initialJournal = await readJournal();
    const { adsState, ownerAccessState: beforeState } = productionReleaseState(initialJournal, adsPlan);
    assert.equal(adsState, 'applied', 'Apply the six reviewed Ads migrations before releasing owner access');
    assertAdsMigrationText(initialJournal, adsSources);
    await assertProductionAdsArtifacts(client, 'applied');
    await assertOwnerAccessProtections(client, beforeState);
    assert.deepEqual(await ownerAccessFunctionSnapshot(client), expected[beforeState],
      'Production owner-access routine definitions differ from the reviewed starting state');
    const before = await ownerAccessData(client);
    if (beforeState === 'pending') {
      for (const migration of sources) await recordReviewedMigration(client, migration);
    }
    const updated = await readJournal();
    assert.equal(productionReleaseState(updated, adsPlan).ownerAccessState, 'applied');
    assertAdsMigrationText(updated, sources, 'owner-access');
    await assertOwnerAccessProtections(client, 'applied');
    assert.deepEqual(await ownerAccessFunctionSnapshot(client), expected.applied,
      'Production owner-access routine definitions differ from the reviewed deployed state');
    const after = await ownerAccessData(client);
    assert.ok(Object.entries(before).every(([measurement, value]) => after[measurement] === value),
      'Production records, Ads configuration, or the ledger changed during the migration');
    await client.query(operation === 'apply' ? 'commit' : 'rollback');
    return { beforeState, migrations: sources.map(({ version, name, sha }) => ({ version, name, sha })),
      ownerAccessFunctionsCompared: expected.applied.length, protectedDataMatches: true };
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  }
}

async function main() {
  const localSha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  assertReleaseInputs(process.env, localSha);
  const adsPlan = productionMigrationPlan(sourceMigrationFiles);
  const expected = await ownerAccessExpectedFunctions(adsPlan, reviewedOwnerAccessSources());
  const client = await connectProduction(process.env.SUPABASE_DB_URL);
  try {
    const operation = process.env.RELEASE_OPERATION;
    const result = await installReviewedOwnerAccess(client, operation, expected);
    console.log(JSON.stringify({ sourceCommit: localSha, operation, ...result }));
  } finally {
    await client.end();
  }
}

if (require.main === module) main().catch(error => {
  console.error('Production owner-access release failed:', error.code === 'ERR_ASSERTION'
    ? String(error.message).split('\n')[0] : error.code || 'RELEASE_ERROR');
  process.exitCode = 1;
});

module.exports = { ownerAccessExpectedFunctions, installReviewedOwnerAccess };
