#!/usr/bin/env node
// The six Realtime migrations for production, in production's real order (owner, 21 December 2026).
//
// Production recorded the four gallery files (20261219211500 to 20261220003000) and then the six NatureCare AI files
// (20261220235500 to 20261221023000). The six Realtime files (20261220090000 to 20261220100300) were applied to the
// preview on 20 December 2026 (docs/handoff/2026-12-20-1230-claude-preview-realtime-apply.ar.md) by one guarded script
// per migration; that guard expected the latest recorded version to be the predecessor, which is never true on
// production, where 20261221023000 stays the latest. This script generates the production scripts. It never connects to
// a database and never runs anything: the main session runs each script, one transaction each, in order, through the
// approved channel and only after the owner says so.
//
// Each generated script, inside its single transaction:
//   1. takes the release locks of scripts/release-ads-database.cjs: short lock, statement and idle timeouts, the owner
//      backup worker's advisory lock (refused while a backup runs), no maintenance, and SHARE ROW EXCLUSIVE on
//      supabase_migrations.schema_migrations;
//   2. refuses if its version is already recorded;
//   3. refuses unless the recorded gallery and Realtime rollout entries (version and name) are exactly the ones before it,
//      in order: the four gallery files, then the Realtime files before it (the first one follows 20261220003000);
//   4. refuses unless the latest recorded version is still LATEST (below; --latest changes it, see there);
//   5. refuses unless the md5 of the embedded text equals both the md5 of the repository file, computed here, and the
//      fingerprint the preview recorded (pinned below; generation itself refuses a file that differs from it);
//   6. runs the text, without the file's own whole-line `begin;` and `commit;`, and records (version, name,
//      statements = [text]) exactly as the preview did, then checks the recorded md5 and the latest version again.
// A refused guard raises an exception that starts with "guard:", and the transaction changes nothing.
//
// Usage (dry run by default: it writes files and executes nothing):
//   node scripts/realtime-production-apply.cjs [--out DIR] [--check] [--latest VERSION]
//     --out DIR          where to write; must be outside the repository (default: <tmp>/naturecare-realtime-production)
//     --check            write check scripts instead: steps 1 to 5 only, then `rollback;` (nothing runs, nothing is recorded)
//     --latest VERSION   the latest version production must hold, if a later migration reached production first; it must
//                        be a migration file of the repository numbered after 20261220100300 and outside the six
// There is no option to skip a check.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { sourceMigrationFiles, migrationDirectory, productionMigrationPlan } = require('./production-ads-plan.cjs');

const repository = path.resolve(__dirname, '..');
// Production's latest recorded version once NatureCare AI went out (owner, 21 December 2026).
const LATEST = '20261221023000';
// The md5 of each file's text as the preview recorded it on 20 December 2026; main holds the same text.
const previewFingerprints = {
  '20261220090000_captain_realtime_channels.sql': 'd48808f6090674f73790fd49d0100422',
  '20261220093000_marketer_access_revoked_push.sql': '85b2e79435304d8c29242dd5200edd74',
  '20261220100000_live_signal_core.sql': 'f11eb7391603599f60659c4fa879bcdc',
  '20261220100100_team_chat_realtime.sql': 'd242df7ef3b556cf19c7e1127736198f',
  '20261220100200_seller_live_express.sql': '666932c13b6f2d8e021416798b9fa0cf',
  '20261220100300_express_areas_next_change.sql': '917c0adb822369729ab20ebc35d3ae32',
};
const realtimeFiles = Object.keys(previewFingerprints);
const tag = '$nc_migration$';
const md5 = text => createHash('md5').update(text).digest('hex');
const entry = file => ({ version: file.slice(0, 14), name: file.slice(15, -4) });
const literal = text => `'${String(text).replace(/'/g, "''")}'`;

function assertLatest(latest) {
  assert.ok(/^\d{14}$/.test(latest), 'The latest version must be 14 digits');
  if (latest === LATEST) return;
  const file = sourceMigrationFiles.find(name => name.startsWith(latest + '_'));
  assert.ok(file && latest > '20261220100300' && !realtimeFiles.includes(file),
    'The latest version must be a repository migration numbered after the six Realtime files');
}

// The six migrations with their text, md5 and the rollout journal each one expects before it.
function realtimeRollout({ directory = migrationDirectory, latest = LATEST } = {}) {
  assertLatest(latest);
  const rollout = productionMigrationPlan(sourceMigrationFiles).rolloutFiles;
  assert.deepEqual(rollout.slice(-realtimeFiles.length), realtimeFiles, 'The rollout must end with the six Realtime files');
  const migrations = realtimeFiles.map(file => {
    const source = fs.readFileSync(path.join(directory, file), 'utf8');
    const digest = md5(source);
    assert.equal(digest, previewFingerprints[file], `${file} differs from the preview fingerprint`);
    assert.ok(!source.includes(tag), `${file} contains the quoting tag ${tag}`);
    const lines = source.split('\n');
    const begins = lines.filter(line => line === 'begin;').length;
    const commits = lines.filter(line => line === 'commit;').length;
    assert.ok(begins <= 1 && begins === commits, `${file} has unexpected transaction lines`);
    const position = rollout.indexOf(file);
    return { file, ...entry(file), source, md5: digest, expected: rollout.slice(0, position).map(entry) };
  });
  return { latest, predecessor: entry(rollout[rollout.length - realtimeFiles.length - 1]).version, rollout: rollout.map(entry), migrations };
}

function guardedScript(migration, rollout, latest, check) {
  const { file, version, name, source } = migration;
  const versions = rollout.map(row => literal(row.version)).join(', ');
  const expected = migration.expected.map(row => `${row.version} ${row.name}`).join(',');
  const strip = "regexp_replace(regexp_replace(f, '(^|\\n)begin;\\n', '\\1'), '\\ncommit;(\\n|$)', '\\1')";
  const head = `-- ${file}  md5 ${migration.md5}  ${check ? 'CHECK ONLY: runs the guards, executes and records nothing' : 'APPLY'}
-- Expects: the rollout recorded up to ${migration.expected.at(-1).version} and the latest recorded version ${latest}.
-- Generated by scripts/realtime-production-apply.cjs. One transaction; a refused guard raises "guard: …" and changes nothing.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
set local idle_in_transaction_session_timeout = '45s';
do $g$ begin
  if not pg_try_advisory_xact_lock(hashtextextended('owner-backup-worker', 0)) then
    raise exception 'guard: an owner backup is running'; end if;
  if exists (select 1 from owner_private.runtime_state where maintenance) then
    raise exception 'guard: production maintenance is on'; end if;
end $g$;
lock table supabase_migrations.schema_migrations in share row exclusive mode;
do $g$ declare found_rollout text; begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '${version}') then
    raise exception 'guard: ${version} is already recorded'; end if;
  select coalesce(string_agg(version || ' ' || coalesce(name, ''), ',' order by version), '') into found_rollout
    from supabase_migrations.schema_migrations where version in (${versions});
  if found_rollout <> ${literal(expected)} then
    raise exception 'guard: the rollout journal is not exactly the files before ${version} (found %)', found_rollout; end if;
  if (select max(version) from supabase_migrations.schema_migrations) is distinct from '${latest}' then
    raise exception 'guard: the latest recorded version is not ${latest}'; end if;
end $g$;
create temp table nc_apply_text(t text not null) on commit drop;
insert into nc_apply_text values (${tag}${source}${tag});
do $x$ declare f text := (select t from nc_apply_text); begin
  if md5(f) <> '${md5(source)}' then raise exception 'guard: md5 of ${version} differs from the repository file (%)', md5(f); end if;
  if md5(f) <> '${previewFingerprints[file]}' then raise exception 'guard: md5 of ${version} differs from the preview (%)', md5(f); end if;
${check ? 'end $x$;\nselect \'guard: every check passed for ' + version + '\' as result;\nrollback;\n' : `  -- The file's own whole-line "begin;" and "commit;" go: this script is already one transaction.
  execute ${strip};
end $x$;
insert into supabase_migrations.schema_migrations(version, name, statements)
  select '${version}', '${name}', array[t] from nc_apply_text;
do $g$ begin
  if (select md5(array_to_string(statements, '')) from supabase_migrations.schema_migrations where version = '${version}')
    is distinct from '${migration.md5}' then raise exception 'guard: the recorded text of ${version} differs'; end if;
  if (select max(version) from supabase_migrations.schema_migrations) is distinct from '${latest}' then
    raise exception 'guard: the latest recorded version changed'; end if;
end $g$;
commit;
`}`;
  return head;
}

function scripts(options, check) {
  const { latest, rollout, migrations } = realtimeRollout(options);
  return migrations.map(migration => {
    const sql = guardedScript(migration, rollout, latest, check);
    return { version: migration.version, name: migration.name, md5: migration.md5, sql };
  });
}
const applyScripts = (options = {}) => scripts(options, false);
const checkScripts = (options = {}) => scripts(options, true);

function writeRolloutScripts({ out = path.join(os.tmpdir(), 'naturecare-realtime-production'), check = false, latest = LATEST } = {}) {
  const target = path.resolve(out);
  const relative = path.relative(repository, target);
  assert.ok(relative.startsWith('..') || path.isAbsolute(relative), 'The output directory must be outside the repository');
  const generated = scripts({ latest }, check);
  fs.mkdirSync(target, { recursive: true });
  const files = generated.map((item, index) => {
    const file = path.join(target, `${index + 1}-${item.version}_${item.name}.${check ? 'check' : 'apply'}.sql`);
    fs.writeFileSync(file, item.sql);
    return file;
  });
  const manifest = path.join(target, 'manifest.json');
  fs.writeFileSync(manifest, JSON.stringify({
    mode: check ? 'check' : 'apply', latest, predecessor: realtimeRollout({ latest }).predecessor,
    migrations: generated.map((item, index) => ({
      order: index + 1, version: item.version, name: item.name, md5: item.md5,
      script: path.basename(files[index]), scriptSha256: createHash('sha256').update(item.sql).digest('hex'),
    })),
  }, null, 2) + '\n');
  return { files: [...files, manifest] };
}

function parse(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    if (argument === '--check') options.check = true;
    else if (argument === '--out' || argument === '--latest') {
      assert.ok(index + 1 < argv.length, `${argument} needs a value`);
      options[argument.slice(2)] = argv[++index];
    } else throw new Error(`Unknown option ${argument} (there is no option to skip a check)`);
  }
  return options;
}

if (require.main === module) {
  try {
    const { files } = writeRolloutScripts(parse(process.argv.slice(2)));
    for (const file of files) console.log(file);
  } catch (error) {
    console.error('Realtime production scripts not written:', String(error.message).split('\n')[0]);
    process.exitCode = 1;
  }
}

module.exports = { LATEST, previewFingerprints, realtimeRollout, applyScripts, checkScripts, writeRolloutScripts };
