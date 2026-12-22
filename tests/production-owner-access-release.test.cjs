const assert = require('node:assert/strict');
const test = require('node:test');
const { bootstrap } = require('./database-fixture.cjs');
const { installPeerStorageFixture } = require('./captain-peer-storage-fixture.cjs');
const {
  sourceMigrationFiles, productionMigrationPlan, reviewedAdsSources, journalEntry,
} = require('../scripts/production-ads-plan.cjs');
const {
  productionReleaseState, reviewedOwnerAccessSources, assertOwnerAccessProtections,
} = require('../scripts/production-owner-access-plan.cjs');
const {
  installReviewedOwnerAccess, ownerAccessExpectedFunctions,
} = require('../scripts/release-owner-access-database.cjs');

const byVersion = journal => [...journal].sort((a, b) => a.version.localeCompare(b.version));

test('the gallery and Realtime rollout accepts every ordered prefix, including the pause after four', () => {
  const plan = productionMigrationPlan(sourceMigrationFiles);
  const rows = sourceMigrationFiles.map(journalEntry);
  const before = rows.filter(row => row.version <= '20261219211000');
  const staged = rows.filter(row => row.version > '20261219211000' && row.version <= '20261220100300');
  assert.equal(staged.length, 10);
  assert.equal(new Set(staged.map(row => row.version)).size, 10);
  assert.deepEqual(staged[2], { version: '20261219230000', name: 'admin_access_guard' });
  for (let count = 0; count <= staged.length; count++) {
    const journal = before.concat(staged.slice(0, count));
    assert.equal(productionReleaseState(journal, plan).ownerAccessState, 'applied', 'after ' + count);
  }
});

test('the gallery and Realtime rollout rejects gaps, duplicate rows and the obsolete admin number', () => {
  const plan = productionMigrationPlan(sourceMigrationFiles);
  const rows = sourceMigrationFiles.map(journalEntry);
  const staged = rows.filter(row => row.version > '20261219211000' && row.version <= '20261220100300');
  for (const missing of staged) {
    assert.throws(() => productionMigrationPlan(sourceMigrationFiles.filter(file => !file.startsWith(missing.version))),
      /Incomplete gallery and Realtime rollout sources/);
  }
  for (const skipped of staged.slice(0, -1)) {
    assert.throws(() => productionReleaseState(rows.filter(row => row !== skipped), plan),
      /rollout|versions or names differ/, skipped.name);
  }
  const admin = staged.find(row => row.name === 'admin_access_guard');
  const obsolete = { ...admin, version: '20261220110000' };
  for (const journal of [[...rows, admin], [...rows, obsolete], [...rows.filter(row => row !== admin), obsolete]]) {
    assert.throws(() => productionReleaseState(byVersion(journal), plan), /rollout|versions or names differ/);
  }
});

// Production's real order (owner, 21 December 2026): the four gallery files went out, then the six NatureCare AI files
// (20261220235500 to 20261221023000), NatureCare AI on the web (20261221120500), the daily initiative of #512
// (20261221135500 and 20261221135600) and the order review of #521 (20261221234500, the latest), and the six Realtime
// files follow them, each one recorded by its guarded script.
test('production after NatureCare AI accepts each prefix of the six Realtime files on top and rejects any skip within them', () => {
  const { realtimeRollout } = require('../scripts/realtime-production-apply.cjs');
  const { latest, predecessor, migrations } = realtimeRollout();
  assert.equal(latest, '20261221234500');
  assert.equal(predecessor, '20261220003000');
  const six = migrations.map(migration => migration.version);
  assert.deepEqual(six, ['20261220090000', '20261220093000', '20261220100000', '20261220100100', '20261220100200', '20261220100300']);
  const files = sourceMigrationFiles.filter(file => file.slice(0, 14) <= latest);
  const plan = productionMigrationPlan(files);
  const live = files.filter(file => !six.includes(file.slice(0, 14))).map(journalEntry);
  assert.deepEqual(live.slice(-4), [{ version: '20261221120500', name: 'nature_ai_web' },
    { version: '20261221135500', name: 'nature_ai_initiative' }, { version: '20261221135600', name: 'nature_ai_initiative_web' },
    { version: '20261221234500', name: 'nature_ai_order_review' }]);
  for (const version of [predecessor, '20261205040000', '20261220235500', '20261221002000', '20261221023000', '20261221120500', '20261221135600']) {
    assert.ok(live.some(row => row.version === version), version);
  }
  const realtime = migrations.map(({ version, name }) => ({ version, name }));
  for (let count = 0; count <= realtime.length; count++) {
    const journal = byVersion([...live, ...realtime.slice(0, count)]);
    assert.deepEqual(productionReleaseState(journal, plan), { adsState: 'applied', ownerAccessState: 'applied' }, 'after ' + count);
  }
  for (let count = 2; count <= realtime.length; count++) {
    for (let skipped = 0; skipped < count - 1; skipped++) {
      const journal = byVersion([...live, ...realtime.slice(0, count).filter((_, index) => index !== skipped)]);
      assert.throws(() => productionReleaseState(journal, plan), /rollout/, `${count} with ${realtime[skipped].name} skipped`);
    }
  }
  // Without the gallery file before them, even the first Realtime file is a gap.
  const noGallery = byVersion([...live.filter(row => row.version !== predecessor), realtime[0]]);
  assert.throws(() => productionReleaseState(noGallery, plan), /rollout/);
});

test('production accepts only the exact reviewed owner-access releases in order', () => {
  const plan = productionMigrationPlan(sourceMigrationFiles);
  const sources = reviewedOwnerAccessSources();
  assert.deepEqual(productionReleaseState(plan.sourceJournal, plan), { adsState: 'pre-ads', ownerAccessState: 'pending' });
  assert.deepEqual(productionReleaseState(plan.fullJournal, plan), { adsState: 'applied', ownerAccessState: 'pending' });
  // The journal is read in version order, and later migrations follow the owner-access pair.
  const applied = byVersion([...plan.fullJournal, ...sources]);
  assert.deepEqual(productionReleaseState(applied, plan), { adsState: 'applied', ownerAccessState: 'applied' });
  assert.throws(() => productionReleaseState(applied.filter(row => row.version !== sources[1].version), plan), /journal is incomplete/);
  assert.throws(() => productionReleaseState(applied.slice(1), plan), /versions or names differ/);
  assert.throws(() => productionReleaseState([...plan.sourceJournal, ...sources], plan), /versions or names differ/);
  const wrongName = applied.map(row => row.version === sources[1].version ? { ...row, name: 'unreviewed' } : row);
  assert.throws(() => productionReleaseState(wrongName, plan), /versions or names differ/);
});

test('owner-access production may wait for the Facebook app consent migration until the official release', () => {
  const plan = productionMigrationPlan(sourceMigrationFiles);
  const applied = byVersion([...plan.fullJournal, ...reviewedOwnerAccessSources()]);
  const waiting = applied.filter(row => row.version !== '20261205040000');
  assert.deepEqual(productionReleaseState(waiting, plan), { adsState: 'applied', ownerAccessState: 'applied' });
});

test('the production journal accepts console permissions as pending or fully recorded', () => {
  const plan = productionMigrationPlan(sourceMigrationFiles);
  const baseline = [...plan.waitingJournal, ...reviewedOwnerAccessSources()];
  const permissions = plan.consolePermissionFiles.map(file => ({ version: file.slice(0, 14), name: file.slice(15, -4) }));
  const applied = { adsState: 'applied', ownerAccessState: 'applied' };
  assert.equal(permissions.length, 3);
  assert.deepEqual(productionReleaseState(byVersion(baseline), plan), applied);
  assert.throws(() => productionReleaseState(byVersion([...baseline, permissions[0]]), plan), /console permissions migration journal is incomplete/);
  assert.deepEqual(productionReleaseState(byVersion([...baseline, ...permissions]), plan), applied);
});

test('reporting releases enter the exact production journal only when recorded, with Meta consent still held', () => {
  const plan = productionMigrationPlan(sourceMigrationFiles);
  const entry = file => ({ version: file.slice(0, 14), name: file.slice(15, -4) });
  const baseline = byVersion([...plan.waitingJournal, ...reviewedOwnerAccessSources(), ...plan.consolePermissionFiles.map(entry)]);
  const reporting = plan.laterConsoleFiles.map(entry);
  assert.ok(reporting.length > 0);
  const state = { adsState: 'applied', ownerAccessState: 'applied' };
  assert.deepEqual(productionReleaseState(baseline, plan), state);
  const recorded = byVersion([...baseline, ...reporting]);
  assert.deepEqual(productionReleaseState(recorded, plan), state);
  for (const report of reporting) {
    assert.throws(() => productionReleaseState(recorded.map(row => row.version === report.version ? { ...row, name: 'unreviewed' } : row), plan), /versions or names differ/);
  }
  assert.throws(() => productionReleaseState(byVersion([...recorded, { version: '99999999999999', name: 'unknown_reporting' }]), plan), /versions or names differ/);
});

test('the performance and custody batch is pending or complete while Meta consent stays held', () => {
  const plan = productionMigrationPlan(sourceMigrationFiles);
  const batch = plan.performanceFiles;
  assert.equal(batch.length, 12);
  const journal = sourceMigrationFiles.filter(file => !plan.heldFiles.includes(file)).map(file => ({ version: file.slice(0, 14), name: file.slice(15, -4) }));
  const versions = new Set(batch.map(file => file.slice(0, 14)));
  const before = journal.filter(row => !versions.has(row.version));
  const state = { adsState: 'applied', ownerAccessState: 'applied' };
  assert.ok(!journal.some(row => row.version === '20261205040000'));
  assert.deepEqual(productionReleaseState(before, plan), state);
  assert.deepEqual(productionReleaseState(journal, plan), state);
  for (const version of versions) {
    assert.throws(() => productionReleaseState(journal.filter(row => row.version !== version), plan), /custody migration journal is incomplete/);
  }
});

test('owner-access release rehearse and apply with live Ads, preserving the baseline and exact journal', async () => {
  const plan = productionMigrationPlan(sourceMigrationFiles);
  const sources = reviewedOwnerAccessSources();
  const expected = await ownerAccessExpectedFunctions(plan, sources);
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const client = { query: async (sql, params) => params ? db.query(sql, params) : (await db.exec(sql)).at(-1) };
  try {
    await db.exec('create role authenticator');
    await bootstrap(db, {
      migrationFiles: plan.fullJournal.map(({ version, name }) => `${version}_${name}.sql`),
      beforeMigration: async file => {
        if (file.endsWith('_peer_delivery_proofs.sql')) await installPeerStorageFixture(db);
      },
    });
    await db.exec(`create schema supabase_migrations;
      create table supabase_migrations.schema_migrations (version text primary key, name text, statements text[]);
      update naturecare_private.ads_settings set enabled=true where id`);
    const adsText = new Map(reviewedAdsSources().map(({ version, source }) => [version, [source]]));
    for (const { version, name } of plan.fullJournal) {
      await db.query('insert into supabase_migrations.schema_migrations values($1,$2,$3)', [version, name, adsText.get(version) ?? null]);
    }
    const current = async () => (await db.query('select version,name,statements from supabase_migrations.schema_migrations order by version')).rows;
    const rehearsal = await installReviewedOwnerAccess(client, 'dry-run', expected);
    assert.equal(rehearsal.beforeState, 'pending');
    assert.equal(rehearsal.migrations.length, 2);
    assert.ok(rehearsal.protectedDataMatches);
    assert.equal(productionReleaseState(await current(), plan).ownerAccessState, 'pending');
    await assertOwnerAccessProtections(client, 'pending');

    assert.deepEqual(await installReviewedOwnerAccess(client, 'apply', expected), rehearsal);
    const rows = await current();
    assert.equal(productionReleaseState(rows, plan).ownerAccessState, 'applied');
    assert.deepEqual(rows.filter(row => sources.some(migration => migration.version === row.version)).map(row => row.statements),
      sources.map(migration => [migration.source]));
    assert.equal((await db.query('select enabled from naturecare_private.ads_settings')).rows[0].enabled, true);
    assert.equal((await installReviewedOwnerAccess(client, 'dry-run', expected)).beforeState, 'applied');
    assert.equal((await installReviewedOwnerAccess(client, 'apply', expected)).beforeState, 'applied');

    await db.query('delete from supabase_migrations.schema_migrations where version=$1', [sources[1].version]);
    await assert.rejects(installReviewedOwnerAccess(client, 'apply', expected), /journal is incomplete/);
    assert.equal((await current()).length, rows.length - 1);
  } finally {
    await db.close();
  }
});
