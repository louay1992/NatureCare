const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { connectProduction } = require('./production-postgres.cjs');
const {
  sourceMigrationFiles, productionMigrationPlan, productionAdsState, reviewedAdsSources,
  assertAdsMigrationText, assertProductionAdsArtifacts,
} = require('./production-ads-plan.cjs');

function migrationBody(source) {
  const start = /^begin;\r?\n/i;
  const end = /\r?\ncommit;\s*$/i;
  assert.equal(start.test(source), end.test(source), 'Unbalanced reviewed migration transaction');
  // The release owns a single outer transaction. The journal preserves the unmodified source.
  return source.replace(start, '').replace(end, '\n');
}

function assertReleaseInputs(env, localSha) {
  assert.equal(env.GITHUB_REPOSITORY, 'louay1992/NatureCare', 'Unexpected release repository');
  assert.equal(env.GITHUB_REF, 'refs/heads/main', 'Production release requires main');
  assert.equal(env.GITHUB_EVENT_NAME, 'workflow_dispatch', 'Production release requires explicit dispatch');
  assert.ok(/^[0-9a-f]{40}$/.test(localSha) && env.GITHUB_SHA === localSha && env.RELEASE_SOURCE_SHA === localSha,
    'Release source must be the exact checked-out main commit');
  assert.ok(env.RELEASE_OPERATION === 'dry-run' || env.RELEASE_OPERATION === 'apply', 'Unexpected release operation');
}

async function protectedData(client) {
  const { rows: [snapshot] } = await client.query(`select
    (select count(*)::text from public.orders) orders,
    (select count(*)::text from auth.users) users,
    (select count(*)::text from naturecare_private.shipping_receipts) shipping_receipts,
    (select count(*)::text from naturecare_private.withdrawals) withdrawals,
    count(*)::text ledger_entries, coalesce(sum(amount),0)::text ledger_total
    from naturecare_private.ledger_entries`);
  return snapshot;
}

async function assertAdsDisabledAndEmpty(client) {
  const { rows: [status] } = await client.query(`select
    (select count(*)::int from naturecare_private.ads_settings where id and not enabled and primary_ad_account_id is null) default_disabled,
    not exists (select 1 from naturecare_private.ads_campaigns) campaigns_empty,
    not exists (select 1 from naturecare_private.ads_quotes) quotes_empty,
    not exists (select 1 from naturecare_private.ads_receipts) receipts_empty,
    not exists (select 1 from naturecare_private.ads_ad_accounts) accounts_empty,
    not exists (select 1 from naturecare_private.ledger_entries where left(kind,12)='ad_campaign_') ads_ledger_empty`);
  assert.ok(status.default_disabled === 1 && status.campaigns_empty && status.quotes_empty && status.receipts_empty
    && status.accounts_empty && status.ads_ledger_empty, 'Ads settings or records differ from the disabled release state');
}

async function lockProductionRelease(client) {
  await client.query("set local lock_timeout='3s'; set local statement_timeout='30s'; set local idle_in_transaction_session_timeout='45s'");
  const { rows: [available] } = await client.query(`select
    pg_try_advisory_xact_lock(hashtextextended('owner-backup-worker',0)) backup_idle,
    not exists(select 1 from owner_private.runtime_state where maintenance) runtime_available`);
  assert.ok(available.backup_idle && available.runtime_available, 'Production maintenance or owner backup is in progress');
  await client.query('lock table supabase_migrations.schema_migrations in share row exclusive mode');
}

async function recordReviewedMigration(client, migration) {
  await client.query(migrationBody(migration.source));
  await client.query(
    'insert into supabase_migrations.schema_migrations(version,name,statements) values($1,$2,$3::text[])',
    [migration.version, migration.name, [migration.source]],
  );
}

async function installReviewedAds(client, operation) {
  assert.ok(operation === 'dry-run' || operation === 'apply', 'Unexpected release operation');
  const plan = productionMigrationPlan(sourceMigrationFiles);
  const sources = reviewedAdsSources();
  await client.query('begin isolation level repeatable read');
  try {
    await lockProductionRelease(client);

    const { rows: journal } = await client.query('select version,name from supabase_migrations.schema_migrations order by version');
    const beforeState = productionAdsState(journal, plan);
    await assertProductionAdsArtifacts(client, beforeState);
    const before = await protectedData(client);
    if (beforeState === 'pre-ads') {
      for (const migration of sources) await recordReviewedMigration(client, migration);
    }
    const { rows: updated } = await client.query('select version,name,statements from supabase_migrations.schema_migrations order by version');
    assert.equal(productionAdsState(updated, plan), 'applied');
    assertAdsMigrationText(updated, sources);
    await assertProductionAdsArtifacts(client, 'applied');
    await assertAdsDisabledAndEmpty(client);
    const after = await protectedData(client);
    assert.ok(Object.entries(before).every(([measurement, value]) => after[measurement] === value),
      'Production records or the ledger changed during the migration');
    await client.query(operation === 'apply' ? 'commit' : 'rollback');
    return { beforeState, migrations: sources.map(({ version, name, sha }) => ({ version, name, sha })), adsEnabled: false };
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  }
}

async function main() {
  const localSha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  assertReleaseInputs(process.env, localSha);
  const client = await connectProduction(process.env.SUPABASE_DB_URL);
  try {
    const operation = process.env.RELEASE_OPERATION;
    const result = await installReviewedAds(client, operation);
    console.log(JSON.stringify({ sourceCommit: localSha, operation, ...result }));
  } finally {
    await client.end();
  }
}

if (require.main === module) main().catch(error => {
  // PostgreSQL details can contain user data. Log a code or a bounded local assertion.
  console.error('Production Ads release failed:', error.code === 'ERR_ASSERTION' ? String(error.message).split('\n')[0] : error.code || 'RELEASE_ERROR');
  process.exitCode = 1;
});

module.exports = { migrationBody, assertReleaseInputs, lockProductionRelease, recordReviewedMigration, protectedData, installReviewedAds };
