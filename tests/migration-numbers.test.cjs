// Every migration keeps its own version. The NatureCare agent's migration was applied to production at 20261205030000
// (#175), so that number is pinned to its exact text. The Facebook app consent migration, held for the official
// release, takes 20261205040000. The preview recorded the consent under the agent's number first: that journal row is
// re-keyed in place (scripts/preview-meta-journal.cjs), never by running the applied SQL again.
const assert = require('node:assert/strict');
const test = require('node:test');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { bootstrap } = require('./database-fixture.cjs');
const { installPeerStorageFixture } = require('./captain-peer-storage-fixture.cjs');
const {
  sourceMigrationFiles, migrationDirectory, ownerAccessFiles, productionMigrationPlan, pinnedMigrationSources,
} = require('../scripts/production-ads-plan.cjs');
const { productionReleaseState, reviewedOwnerAccessSources } = require('../scripts/production-owner-access-plan.cjs');
const { metaJournalReconcileSql } = require('../scripts/preview-meta-journal.cjs');

const agent = '20261205030000_admin_ai_preview.sql';
const consent = '20261205040000_ads_meta_app_connect.sql';
const md5 = text => createHash('md5').update(text).digest('hex');
const source = file => fs.readFileSync(path.join(migrationDirectory, file), 'utf8');
const identity = rows => rows.map(({ version, name }) => ({ version, name }));
const routines = file => [...source(file).matchAll(/create(?:\s+or\s+replace)?\s+function\s+(?:public|naturecare_private)\.([a-z0-9_]+)\s*\(/gi)]
  .map(match => match[1]);

/** A database built from these files, with a journal like Supabase's (the recorded version can differ from the file's). */
async function database(files, versionOf = file => file.slice(0, 14)) {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  await db.exec('create role authenticator');
  await bootstrap(db, {
    migrationFiles: files,
    beforeMigration: async file => { if (file.endsWith('_peer_delivery_proofs.sql')) await installPeerStorageFixture(db); },
  });
  await db.exec(`create schema supabase_migrations;
    create table supabase_migrations.schema_migrations (version text primary key, name text, statements text[])`);
  for (const file of files) {
    await db.query('insert into supabase_migrations.schema_migrations values ($1, $2, $3)', [versionOf(file), file.slice(15, -4), [source(file)]]);
  }
  return db;
}
const journal = async db => (await db.query(
  "select version, name, md5(array_to_string(statements, '')) as md5 from supabase_migrations.schema_migrations order by version")).rows;
/** What the agent's and the consent migrations built: routine bodies and settings, the attempts table, the usage table. */
async function schema(db, { rows = false } = {}) {
  const functions = (await db.query(`select n.nspname as schema, p.proname as name, pg_get_function_identity_arguments(p.oid) as args,
      md5(p.prosrc) as body, p.prosecdef as definer, p.proconfig as config${rows ? ', p.xmin::text as row_version' : ''}
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'naturecare_private') and p.proname = any($1::text[]) order by 1, 2, 3`,
  [[...routines(agent), ...routines(consent)]])).rows;
  const attempts = (await db.query(`select column_name, data_type from information_schema.columns
    where table_schema = 'naturecare_private' and table_name = 'ads_meta_attempts' order by column_name`)).rows;
  const constraints = (await db.query(`select conname, pg_get_constraintdef(oid) as definition from pg_constraint
    where conrelid = 'naturecare_private.ads_meta_attempts'::regclass order by conname`)).rows;
  const usage = (await db.query("select to_regclass('naturecare_private.admin_ai_usage_monthly') is not null as present")).rows[0].present;
  return { functions, attempts, constraints, usage };
}

test('every migration has its own version: the agent keeps 20261205030000 and the Facebook app consent takes 20261205040000', () => {
  const versions = sourceMigrationFiles.map(file => file.slice(0, 14));
  assert.equal(new Set(versions).size, versions.length);
  assert.deepEqual(sourceMigrationFiles.filter(file => /^202612050[34]0000_/.test(file)), [agent, consent]);
  const pinned = pinnedMigrationSources();
  assert.deepEqual(identity(pinned), [{ version: '20261205030000', name: 'admin_ai_preview' }]);
  // The fingerprints the two journals hold: production for the agent, the preview for the consent (text unchanged).
  assert.equal(md5(pinned[0].source), '2a74c40be36204d894f11f076858f17b');
  assert.equal(md5(source(consent)), '93cfc03aa83bcc7ca12d3471497272ae');
  const moved = sourceMigrationFiles.map(file => file === agent ? '20261205050000_admin_ai_preview.sql' : file);
  assert.throws(() => productionMigrationPlan(moved), /Pinned production migration/);
});

test('no other migration may take the agent\'s 20261205030000, even once the agent\'s file is gone', () => {
  const reused = sourceMigrationFiles.map(file => file === agent ? '20261205030000_another_change.sql' : file);
  assert.throws(() => productionMigrationPlan(reused), /Pinned production migration/);
});

test('production as it stands is accepted: the agent recorded at 20261205030000 and the Facebook app consent held', () => {
  const plan = productionMigrationPlan(sourceMigrationFiles);
  const live = identity([...plan.fullJournal, ...reviewedOwnerAccessSources()].filter(row => row.version !== '20261205040000')
    .sort((a, b) => a.version.localeCompare(b.version)));
  assert.ok(live.some(row => row.version === '20261205030000' && row.name === 'admin_ai_preview'));
  assert.deepEqual(productionReleaseState(live, plan), { adsState: 'applied', ownerAccessState: 'applied' });
  // The preview's first record of the consent under the agent's number is never a valid production journal.
  const swapped = live.map(row => row.version === '20261205030000' ? { ...row, name: 'ads_meta_app_connect' } : row);
  assert.throws(() => productionReleaseState(swapped, plan), /versions or names differ/);
});

test('a new database runs the whole chain: the agent at 20261205030000, then the Facebook app consent at 20261205040000', async () => {
  const db = await database(sourceMigrationFiles);
  try {
    const built = await schema(db);
    assert.ok(built.usage);
    for (const name of ['admin_ai_order_snapshot', 'admin_decision_detail', 'admin_ai_reserve_model_call', 'ads_meta_app_begin', 'ads_meta_app_claim']) {
      assert.ok(built.functions.some(routine => routine.name === name), name);
    }
    assert.ok(built.attempts.some(column => column.column_name === 'draft_id'));
    assert.ok(built.constraints.some(check => check.conname === 'ads_meta_attempts_surface_check' && check.definition.includes('meta_app')));
  } finally {
    await db.close();
  }
});

test('production upgrades from its current state with the Facebook app consent alone, to the schema of a new database', async () => {
  const plan = productionMigrationPlan(sourceMigrationFiles);
  const rolloutFiles = sourceMigrationFiles.filter(file => !plan.consolePermissionFiles.includes(file) && !plan.laterConsoleFiles.includes(file));
  const db = await database(rolloutFiles.filter(file => file !== consent));
  const fresh = await database(rolloutFiles);
  try {
    assert.deepEqual(productionReleaseState(identity(await journal(db)), plan), { adsState: 'applied', ownerAccessState: 'applied' });
    const before = await schema(db);
    assert.ok(!before.functions.some(routine => routine.name === 'ads_meta_app_begin'));
    // The official release: the held migration's text runs once and is recorded as written.
    await db.exec(source(consent));
    await db.query('insert into supabase_migrations.schema_migrations values ($1, $2, $3)', ['20261205040000', 'ads_meta_app_connect', [source(consent)]]);
    assert.deepEqual(productionReleaseState(identity(await journal(db)), plan), { adsState: 'applied', ownerAccessState: 'applied' });
    const after = await schema(db);
    assert.deepEqual(after, await schema(fresh));
    const agentRoutines = shot => shot.functions.filter(routine => routines(agent).includes(routine.name));
    assert.deepEqual(agentRoutines(after), agentRoutines(before));
  } finally {
    await db.close();
    await fresh.close();
  }
});

test('the preview journal is re-keyed in place: the consent moves to 20261205040000 without running again, and the agent can follow', async () => {
  // The preview today: the chain up to the consent without the owner-access or agent migrations, and the consent
  // recorded under 20261205030000.
  const plan = productionMigrationPlan(sourceMigrationFiles);
  const rolloutFiles = sourceMigrationFiles.filter(file => !plan.consolePermissionFiles.includes(file) && !plan.laterConsoleFiles.includes(file));
  const files = rolloutFiles.filter(file => file <= consent && file !== agent && !ownerAccessFiles.includes(file));
  const db = await database(files, file => file === consent ? '20261205030000' : file.slice(0, 14));
  const fresh = await database(rolloutFiles);
  try {
    const before = await schema(db, { rows: true });
    const sql = metaJournalReconcileSql();
    assert.ok(!/create|alter|drop|insert/i.test(sql.replace(/--[^\n]*/g, '')), 'the reconcile only re-keys the journal row');
    await db.exec(sql);
    const tail = async () => (await journal(db)).filter(row => row.version >= '20261205030000');
    assert.deepEqual(await tail(), [{ version: '20261205040000', name: 'ads_meta_app_connect', md5: md5(source(consent)) }]);
    // Same routine rows (not recreated), same table: the applied SQL did not run again.
    assert.deepEqual(await schema(db, { rows: true }), before);
    // Running it again changes nothing.
    await db.exec(sql);
    assert.deepEqual(await tail(), [{ version: '20261205040000', name: 'ads_meta_app_connect', md5: md5(source(consent)) }]);
    // The agent's migrations then take their own numbers on the preview, in order, and both match a new database.
    const following = rolloutFiles.filter(file => file === agent || file > consent);
    for (const file of following) {
      await db.exec(source(file));
      await db.query('insert into supabase_migrations.schema_migrations values ($1, $2, $3)', [file.slice(0, 14), file.slice(15, -4), [source(file)]]);
    }
    assert.deepEqual(identity(await tail()), [...following, consent].sort()
      .map(file => ({ version: file.slice(0, 14), name: file.slice(15, -4) })));
    assert.deepEqual((await tail()).slice(0, 2).map(row => row.version), ['20261205030000', '20261205040000']);
    assert.deepEqual(await schema(db), await schema(fresh));
  } finally {
    await db.close();
    await fresh.close();
  }
});

test('the preview re-key refuses a journal it does not recognise', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  try {
    await db.exec(`create schema supabase_migrations;
      create table supabase_migrations.schema_migrations (version text primary key, name text, statements text[])`);
    const sql = metaJournalReconcileSql();
    // Nothing recorded under either number: there is nothing to move.
    await assert.rejects(db.exec(sql), /Facebook app consent/);
    // Recorded under the old number with other text.
    await db.query('insert into supabase_migrations.schema_migrations values ($1, $2, $3)', ['20261205030000', 'ads_meta_app_connect', ['select 1']]);
    await assert.rejects(db.exec(sql), /Facebook app consent/);
    // The agent's own row under its number is never moved.
    await db.query("update supabase_migrations.schema_migrations set name = 'admin_ai_preview', statements = $1 where version = '20261205030000'", [[source(agent)]]);
    await assert.rejects(db.exec(sql), /Facebook app consent/);
    assert.deepEqual(identity(await journal(db)), [{ version: '20261205030000', name: 'admin_ai_preview' }]);
  } finally {
    await db.close();
  }
});

test('the preview re-key leaves an already moved journal, and every mixed one, exactly as it was', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const row = (version, name, statements) => ({ version, name, statements });
  const consentAt = version => row(version, 'ads_meta_app_connect', [source(consent)]);
  const fill = async rows => {
    await db.exec('delete from supabase_migrations.schema_migrations');
    for (const entry of rows) {
      await db.query('insert into supabase_migrations.schema_migrations values ($1, $2, $3)', [entry.version, entry.name, entry.statements]);
    }
    return journal(db);
  };
  try {
    await db.exec(`create schema supabase_migrations;
      create table supabase_migrations.schema_migrations (version text primary key, name text, statements text[])`);
    const sql = metaJournalReconcileSql();
    // Already moved, with the agent at its own number (the preview once the agent follows; production after the release).
    const settled = await fill([row('20261205030000', 'admin_ai_preview', [source(agent)]), consentAt('20261205040000')]);
    await db.exec(sql);
    assert.deepEqual(await journal(db), settled);
    // Every mixed journal is refused and left as it was.
    for (const rows of [
      [consentAt('20261205030000'), consentAt('20261205040000')],
      [consentAt('20261205030000'), row('20261205040000', 'ads_meta_app_connect', ['select 1'])],
      [row('20261205040000', 'ads_meta_app_connect', ['select 1'])],
      [row('20261205030000', 'ads_meta_app_connect', ['select 1']), consentAt('20261205040000')],
      [row('20261205030000', 'ads_meta_app_connect', null)],
    ]) {
      const before = await fill(rows);
      await assert.rejects(db.exec(sql), /Facebook app consent/, JSON.stringify(identity(before)));
      assert.deepEqual(await journal(db), before);
    }
  } finally {
    await db.close();
  }
});
