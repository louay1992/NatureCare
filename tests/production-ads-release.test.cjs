const assert = require('node:assert/strict');
const test = require('node:test');
const { bootstrap } = require('./database-fixture.cjs');
const { installPeerStorageFixture } = require('./captain-peer-storage-fixture.cjs');
const {
  sourceMigrationFiles, productionMigrationPlan, productionAdsState, reviewedAdsSources,
  assertAdsMigrationText, assertProductionAdsArtifacts,
} = require('../scripts/production-ads-plan.cjs');
const { migrationBody, assertReleaseInputs, installReviewedAds } = require('../scripts/release-ads-database.cjs');
const { productionConnectionOptions } = require('../scripts/production-postgres.cjs');

test('a production release may use only the exact main checkout and the existing project', () => {
  const sha = 'a'.repeat(40);
  const env = {
    GITHUB_REPOSITORY: 'louay1992/NatureCare', GITHUB_REF: 'refs/heads/main', GITHUB_EVENT_NAME: 'workflow_dispatch',
    GITHUB_SHA: sha, RELEASE_SOURCE_SHA: sha, RELEASE_OPERATION: 'dry-run',
  };
  assert.doesNotThrow(() => assertReleaseInputs(env, sha));
  assert.doesNotThrow(() => assertReleaseInputs({ ...env, RELEASE_OPERATION: 'apply' }, sha));
  assert.throws(() => assertReleaseInputs({ ...env, GITHUB_EVENT_NAME: 'push' }, sha), /explicit dispatch/);
  assert.throws(() => assertReleaseInputs({ ...env, GITHUB_REF: 'refs/heads/branch' }, sha), /requires main/);
  assert.throws(() => assertReleaseInputs({ ...env, RELEASE_SOURCE_SHA: 'b'.repeat(40) }, sha), /exact checked-out/);
  assert.throws(() => assertReleaseInputs({ ...env, RELEASE_OPERATION: 'other' }, sha), /Unexpected release operation/);
  const fake = encodeURIComponent('synthetic-credential');
  const config = productionConnectionOptions(`postgres://postgres.kppfaheorfkpifihjcpw:${fake}@aws-1-eu-central-1.pooler.supabase.com:5432/postgres`);
  assert.ok(config.ssl.rejectUnauthorized);
  assert.equal(config.database, 'postgres');
  assert.throws(() => productionConnectionOptions(`postgres://postgres.hhlxiiflagorbnodmhed:${fake}@aws-1-eu-central-1.pooler.supabase.com/postgres`), /Unexpected database/);
});

test('the verifier accepts only the complete pre-Ads or complete reviewed production journal', () => {
  const plan = productionMigrationPlan(sourceMigrationFiles);
  assert.equal(productionAdsState(plan.sourceJournal, plan), 'pre-ads');
  assert.equal(productionAdsState(plan.fullJournal, plan), 'applied');
  const [first] = reviewedAdsSources();
  assert.throws(() => productionAdsState([...plan.sourceJournal, first], plan), /incomplete/);
  assert.throws(() => productionAdsState(plan.fullJournal.slice(1), plan), /versions or names differ/);
  assert.throws(() => productionAdsState([...plan.fullJournal, { version: '99999999999999', name: 'unknown' }], plan), /versions or names differ/);
  assert.throws(() => assertAdsMigrationText([{ name: first.name, version: first.version, statements: [migrationBody(first.source) + '-' ] }], [first]), /differs/);
  assert.doesNotThrow(() => assertAdsMigrationText([{ name: first.name, version: first.version, statements: [first.source] }], [first]));
  assert.throws(() => migrationBody('begin;\nselect 1;'), /Unbalanced/);
});

test('a pre-Ads production database never receives the Facebook app consent migration, which builds on the Ads tables', () => {
  const plan = productionMigrationPlan(sourceMigrationFiles);
  assert.ok(!plan.productionFiles.includes('20261205030000_ads_meta_app_connect.sql'));
});

test('production with the Ads release may wait for the Facebook app consent migration until the official release', () => {
  const plan = productionMigrationPlan(sourceMigrationFiles);
  const waiting = plan.fullJournal.filter(entry => entry.version !== '20261205030000');
  assert.equal(productionAdsState(waiting, plan), 'applied');
});

test('all six Ads migrations rehearse atomically and keep the production feature disabled after commit', async () => {
  const plan = productionMigrationPlan(sourceMigrationFiles);
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  try {
    await bootstrap(db, { migrationFiles: plan.productionFiles, beforeMigration: async file => {
      if (file.endsWith('_peer_delivery_proofs.sql')) await installPeerStorageFixture(db);
    } });
    await db.exec(`create schema supabase_migrations;
      create table supabase_migrations.schema_migrations (version text primary key, name text, statements text[])`);
    for (const { version, name } of plan.sourceJournal) {
      await db.query('insert into supabase_migrations.schema_migrations values($1,$2,null)', [version, name]);
    }
    const client = { query: async (sql, params) => params ? db.query(sql, params) : (await db.exec(sql)).at(-1) };
    const current = async () => productionAdsState((await db.query('select version,name from supabase_migrations.schema_migrations order by version')).rows, plan);
    const rehearsal = await installReviewedAds(client, 'dry-run');
    assert.equal(rehearsal.beforeState, 'pre-ads');
    assert.equal(rehearsal.migrations.length, 6);
    assert.equal(rehearsal.adsEnabled, false);
    assert.equal(await current(), 'pre-ads');
    await assertProductionAdsArtifacts(client, 'pre-ads');

    const applied = await installReviewedAds(client, 'apply');
    assert.deepEqual(applied, rehearsal);
    assert.equal(await current(), 'applied');
    assert.equal((await installReviewedAds(client, 'apply')).beforeState, 'applied');
    await db.query('update naturecare_private.ads_settings set enabled=true');
    await assert.rejects(installReviewedAds(client, 'apply'), /disabled release state/);
    assert.equal((await db.query('select enabled from naturecare_private.ads_settings')).rows[0].enabled, true);
    assert.equal(await current(), 'applied');
  } finally {
    await db.close();
  }
});
