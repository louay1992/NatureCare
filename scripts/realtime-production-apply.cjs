#!/usr/bin/env node
// The six Realtime migrations for production, in production's real order (owner, 21 December 2026).
//
// Production recorded the four gallery files (20261219211500 to 20261220003000), then the six NatureCare AI files
// (20261220235500 to 20261221023000), NatureCare AI on the web (20261221120500_nature_ai_web, from #513), the daily
// initiative of #512 (20261221135500_nature_ai_initiative and 20261221135600_nature_ai_initiative_web) and the order
// review of #521 (20261221234500_nature_ai_order_review). The six
// Realtime files (20261220090000 to 20261220100300) were applied to the preview on 20 December 2026
// (docs/handoff/2026-12-20-1230-claude-preview-realtime-apply.ar.md) by one guarded script per migration; that guard
// expected the latest recorded version to be the predecessor, which is never true on production, where 20261221234500
// stays the latest. This script generates the production scripts. It never connects to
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
// The md5 inside a script only shows that the text reached the database as it left this generator (transport damage):
// whoever can edit a script can edit its md5 constants too. What proves a script is the one reviewed is the sha256 of
// the exact file, compared just before sending with the full values committed in the handoff and the plan.
//
// --rollback writes the three rollback files of docs/verification inside the same guard (one transaction, the same
// locks, timeouts, advisory lock and maintenance check), with each file's reviewed md5 pinned below and the journal state
// that part expects before it runs (team chat first, then the access_revoked push, then the captain channels), plus the
// trigger switches between the family switches and a rollback: the captains' 18 captain_rt_* triggers and the four
// access_revoked triggers, off and on. The team chat rollback deletes its four journal rows itself (an owner decision).
//
// --journal FILE is the preflight: it reads the production journal saved from list_migrations (a list of
// {version, name}, or an object holding it as `migrations`), runs the production checker on it and prints which of the
// six are recorded and which comes next. It writes nothing.
//
// Usage (dry run by default: it writes files and executes nothing):
//   node scripts/realtime-production-apply.cjs [--out DIR] [--check | --rollback] [--latest VERSION]
//   node scripts/realtime-production-apply.cjs --journal FILE [--latest VERSION]
//     --out DIR          where to write; must be outside the repository (default: <tmp>/naturecare-realtime-production)
//     --check            write check scripts instead: steps 1 to 5 only, then `rollback;` and "check passed: V" as the
//                        last result (nothing runs, nothing is recorded)
//     --rollback         write the guarded rollback scripts and the trigger switches instead
//     --journal FILE     the preflight on the saved production journal; writes nothing
//     --latest VERSION   the latest version production must hold, if a later migration reached production first; it must
//                        be a migration file of the repository numbered after 20261220100300 and outside the six
// There is no option to skip a check.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { sourceMigrationFiles, migrationDirectory, productionMigrationPlan } = require('./production-ads-plan.cjs');
const { productionReleaseState } = require('./production-owner-access-plan.cjs');

const repository = path.resolve(__dirname, '..');
// Production's latest recorded version once the order review of #521 went out (20261221234500, read on 22 December 2026).
// It was 20261221135600 (#512) before, then 20261221120500 (#513) and 20261221023000 before that; scripts generated for
// any of them refuse on today's journal.
const LATEST = '20261221234500';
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
// The rollback files of docs/verification as reviewed and tested, newest part first, with the md5 of each file.
const rollbackDirectory = path.join(repository, 'docs/verification');
const rollbackFiles = [
  { file: 'team-chat-realtime-rollback.sql', md5: '869dd73b541ece6bff0d281be45873d2',
    versions: ['20261220100000', '20261220100100', '20261220100200', '20261220100300'] },
  { file: 'marketer-access-revoked-push-rollback.sql', md5: 'be4d1fcdca7705e8bafb4144ea93d70f', versions: ['20261220093000'] },
  { file: 'captain-realtime-rollback.sql', md5: 'f626c0cb2cf03923e771e125e7d499b6', versions: ['20261220090000'] },
];
// The trigger switches: every captain_rt_* trigger of 20261220090000 and the four access_revoked triggers of 20261220093000.
const captainTriggers = [
  ['public.orders', 'captain_rt_orders_ins'], ['public.orders', 'captain_rt_orders_upd'], ['public.orders', 'captain_rt_orders_del'],
  ['public.order_items', 'captain_rt_order_items_ins'], ['public.order_items', 'captain_rt_order_items_upd'],
  ['public.order_items', 'captain_rt_order_items_del'],
  ['public.captain_payments', 'captain_rt_payments_ins'], ['public.captain_payments', 'captain_rt_payments_upd'],
  ['public.captain_payments', 'captain_rt_payments_del'],
  ['public.price_requests', 'captain_rt_prices_ins'], ['public.price_requests', 'captain_rt_prices_upd'],
  ['public.notifications', 'captain_rt_notices_ins'],
  ['public.stock', 'captain_rt_stock_ins'], ['public.stock', 'captain_rt_stock_upd'], ['public.stock', 'captain_rt_stock_del'],
  ['naturecare_private.express_contract', 'captain_rt_express_ins'], ['naturecare_private.express_contract', 'captain_rt_express_upd'],
  ['public.captains', 'captain_rt_access_upd'],
];
const accessRevokedTriggers = [
  ['public.marketer_memberships', 'nc_membership_access_revoked'], ['public.sales_teams', 'nc_team_access_revoked'],
  ['public.marketers', 'nc_marketer_record_access_revoked'],
  ['naturecare_private.access_recoveries', 'nc_recovery_access_revoked'],
];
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

// The file's own whole-line "begin;" and "commit;" go: the generated script is already one transaction.
const strip = "regexp_replace(regexp_replace(f, '(^|\\n)begin;\\n', '\\1'), '\\ncommit;(\\n|$)', '\\1')";
// The release locks of scripts/release-ads-database.cjs, shared by every generated script.
const locks = `begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
set local idle_in_transaction_session_timeout = '45s';
do $g$ begin
  if not pg_try_advisory_xact_lock(hashtextextended('owner-backup-worker', 0)) then
    raise exception 'guard: a backup or another guarded run holds the lock'; end if;
  if exists (select 1 from owner_private.runtime_state where maintenance) then
    raise exception 'guard: production maintenance is on'; end if;
end $g$;
lock table supabase_migrations.schema_migrations in share row exclusive mode;
`;
const rolloutAgg = versions => `select coalesce(string_agg(version || ' ' || coalesce(name, ''), ',' order by version), '')
    from supabase_migrations.schema_migrations where version in (${versions.map(literal).join(', ')})`;

function guardedScript(migration, rollout, latest, check) {
  const { file, version, name, source } = migration;
  const versions = rollout.map(row => literal(row.version)).join(', ');
  const expected = migration.expected.map(row => `${row.version} ${row.name}`).join(',');
  const head = `-- ${file}  md5 ${migration.md5}  ${check ? 'CHECK ONLY: runs the guards, executes and records nothing' : 'APPLY'}
-- Expects: the rollout recorded up to ${migration.expected.at(-1).version} and the latest recorded version ${latest}.
-- Generated by scripts/realtime-production-apply.cjs. One transaction; a refused guard raises "guard: …" and changes nothing.
-- The md5 below only catches damage in transit; compare the sha256 of this exact file with the committed value first.
${locks}do $g$ declare found_rollout text; begin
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
${check ? 'end $x$;\nrollback;\nselect \'check passed: ' + version + '\' as result;\n' : `  execute ${strip};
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

// One guarded script per rollback file, in the order they run. Each refuses unless the rollout journal is one its part
// expects: team chat while one to four of its versions are recorded on top of the captain and access_revoked rows; the
// access_revoked push while its row is the last of the rollout (team chat already rolled back); the captain channels
// while 20261220090000 is recorded and the access_revoked functions are gone. Each checks afterwards that its objects
// are gone, and the latest recorded version stays the same.
function rollbackScripts({ latest = LATEST, directory = rollbackDirectory } = {}) {
  const { rollout } = realtimeRollout({ latest });
  const prefix = rollout.slice(0, rollout.length - realtimeFiles.length);
  const six = rollout.slice(-realtimeFiles.length);
  const state = count => [...prefix, ...six.slice(0, count)].map(row => `${row.version} ${row.name}`).join(',');
  const allowed = [[3, 4, 5, 6], [2], [1, 2]];
  // The team chat marker is live_flush, which the signal core (20261220100000) creates: the first of its four versions,
  // so it is there in every state the team chat part accepts, down to an apply that stopped after the signal core.
  const before = [
    "if to_regclass('naturecare_private.live_flush') is null then raise exception 'guard: the team chat objects are already gone'; end if;",
    "if to_regclass('naturecare_private.live_flush') is not null then raise exception 'guard: roll back team chat first'; end if;\n" +
    "  if to_regprocedure('naturecare_private.push_access_revoked(uuid)') is null then\n" +
    "    raise exception 'guard: the access_revoked objects are already gone'; end if;",
    "if to_regprocedure('naturecare_private.push_access_revoked(uuid)') is not null then\n" +
    "    raise exception 'guard: roll back the access_revoked push first'; end if;\n" +
    "  if to_regprocedure('public.captain_live_digest()') is null then raise exception 'guard: the captain objects are already gone'; end if;",
  ];
  const after = [
    `if to_regclass('naturecare_private.live_flush') is not null or exists (select 1 from supabase_migrations.schema_migrations
    where version in (${rollbackFiles[0].versions.map(literal).join(', ')})) then raise exception 'guard: team chat is not fully rolled back'; end if;`,
    "if to_regprocedure('naturecare_private.push_access_revoked(uuid)') is not null then\n" +
    "    raise exception 'guard: the access_revoked push is not rolled back'; end if;",
    "if to_regprocedure('public.captain_live_digest()') is not null then raise exception 'guard: the captain channels are not rolled back'; end if;",
  ];
  return rollbackFiles.map((part, index) => {
    const source = fs.readFileSync(path.join(directory, part.file), 'utf8');
    const digest = md5(source);
    assert.equal(digest, part.md5, `${part.file} differs from the reviewed rollback`);
    assert.ok(!source.includes(tag), `${part.file} contains the quoting tag ${tag}`);
    const lines = source.split('\n');
    const begins = lines.filter(line => line === 'begin;').length;
    const commits = lines.filter(line => line === 'commit;').length;
    assert.ok(begins <= 1 && begins === commits, `${part.file} has unexpected transaction lines`);
    const states = allowed[index].map(state);
    const sql = `-- ${part.file}  md5 ${digest}  ROLLBACK (owner decision only)
-- Rolls back ${part.versions.join(', ')}. Expects the rollout journal to be one of:
${states.map(item => `--   ${item.split(',').slice(prefix.length).join(', ')} on top of the gallery files`).join('\n')}
-- and the latest recorded version ${latest}.${index === 0 ? '\n-- It deletes the journal rows of its four versions itself (owner decision).' : ''}
-- Generated by scripts/realtime-production-apply.cjs. One transaction; a refused guard raises "guard: …" and changes nothing.
-- The md5 below only catches damage in transit; compare the sha256 of this exact file with the committed value first.
${locks}do $g$ declare found_rollout text; begin
  found_rollout := (${rolloutAgg(rollout.map(row => row.version))});
  if found_rollout not in (${states.map(literal).join(', ')}) then
    raise exception 'guard: the rollout journal is not one this rollback expects (found %)', found_rollout; end if;
  if (select max(version) from supabase_migrations.schema_migrations) is distinct from '${latest}' then
    raise exception 'guard: the latest recorded version is not ${latest}'; end if;
  ${before[index]}
end $g$;
create temp table nc_rollback_text(t text not null) on commit drop;
insert into nc_rollback_text values (${tag}${source}${tag});
do $x$ declare f text := (select t from nc_rollback_text); begin
  if md5(f) <> '${part.md5}' then raise exception 'guard: md5 of ${part.file} differs from the reviewed file (%)', md5(f); end if;
  execute ${strip};
end $x$;
do $g$ begin
  ${after[index]}
  if (select max(version) from supabase_migrations.schema_migrations) is distinct from '${latest}' then
    raise exception 'guard: the latest recorded version changed'; end if;
end $g$;
commit;
`;
    return { order: index + 1, file: part.file, name: part.file.slice(0, -4), md5: digest, versions: part.versions,
      script: `${index + 1}-${part.file.slice(0, -4)}.rollback.sql`, sql };
  });
}

// The trigger switches, one short transaction each, checked before commit.
function killSwitchScripts() {
  const block = (title, triggers, enable) => {
    const like = triggers === captainTriggers ? "tgname like 'captain\\_rt\\_%'" :
      `tgname in (${triggers.map(([, name]) => literal(name)).join(', ')})`;
    return `-- ${title}. Generated by scripts/realtime-production-apply.cjs; run only on the owner's decision.
begin;
set local lock_timeout = '3s';
${triggers.map(([table, name]) => `alter table ${table} ${enable ? 'enable' : 'disable'} trigger ${name};`).join('\n')}
do $g$ begin
  if (select count(*) from pg_trigger where not tgisinternal and ${like} and tgenabled ${enable ? "= 'O'" : "= 'D'"}) <> ${triggers.length} then
    raise exception 'guard: not every one of the ${triggers.length} triggers is ${enable ? 'on' : 'off'}'; end if;
end $g$;
commit;
`;
  };
  return {
    'kill-captain-off': block('Captains off: the 18 captain_rt_* triggers send nothing; the apps poll', captainTriggers, false),
    'kill-captain-on': block('Captains on again', captainTriggers, true),
    'kill-access-revoked-off': block('access_revoked off: no push is queued to send-push', accessRevokedTriggers, false),
    'kill-access-revoked-on': block('access_revoked on again', accessRevokedTriggers, true),
  };
}

// The preflight: the production checker on the journal list_migrations returned, before anything is sent.
function preflight(saved, { latest = LATEST } = {}) {
  const list = Array.isArray(saved) ? saved : saved?.migrations;
  assert.ok(Array.isArray(list) && list.length && list.every(row => row && /^\d{14}$/.test(row.version) && typeof row.name === 'string'),
    'The journal must be a list of {version, name}');
  const journal = list.map(({ version, name }) => ({ version, name })).sort((a, b) => a.version.localeCompare(b.version));
  assert.equal(new Set(journal.map(row => row.version)).size, journal.length, 'A version is listed twice');
  const { migrations } = realtimeRollout({ latest });
  const files = sourceMigrationFiles.filter(file => file.slice(0, 14) <= latest);
  const state = productionReleaseState(journal, productionMigrationPlan(files));
  assert.equal(journal.at(-1).version, latest, `The latest recorded version is ${journal.at(-1).version}, not ${latest}`);
  // The checker accepts a later release that is only partly recorded; production must hold every repository file up to
  // the latest version except the six, then a prefix of the six.
  const recorded = migrations.filter(m => journal.some(row => row.version === m.version));
  const expected = [...files.filter(file => !realtimeFiles.includes(file)), ...recorded.map(m => m.file)].map(entry)
    .sort((a, b) => a.version.localeCompare(b.version));
  const key = row => `${row.version} ${row.name}`;
  const missing = expected.map(key).filter(item => !journal.map(key).includes(item));
  const unexpected = journal.map(key).filter(item => !expected.map(key).includes(item));
  assert.ok(!missing.length && !unexpected.length,
    `The production journal differs from the repository (missing: ${missing.join(', ') || 'none'}; unexpected: ${unexpected.join(', ') || 'none'})`);
  return { latest, state, recorded: recorded.map(m => m.version), next: migrations[recorded.length]?.version ?? null };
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

const sha256 = text => createHash('sha256').update(text).digest('hex');

function writeRolloutScripts({ out = path.join(os.tmpdir(), 'naturecare-realtime-production'), check = false, rollback = false,
  latest = LATEST } = {}) {
  const target = path.resolve(out);
  const relative = path.relative(repository, target);
  assert.ok(relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative),
    'The output directory must be outside the repository');
  assert.ok(!(check && rollback), 'Choose --check or --rollback, not both');
  if (rollback) {
    const back = rollbackScripts({ latest });
    const kill = killSwitchScripts();
    fs.mkdirSync(target, { recursive: true });
    const written = [...back.map(item => [item.script, item.sql]), ...Object.entries(kill).map(([key, sql]) => [`${key}.sql`, sql])];
    const files = written.map(([name, sql]) => { const file = path.join(target, name); fs.writeFileSync(file, sql); return file; });
    const manifest = path.join(target, 'manifest.json');
    fs.writeFileSync(manifest, JSON.stringify({
      mode: 'rollback', latest,
      scripts: written.map(([name, sql], index) => ({
        order: index + 1, script: name, ...(back[index] ? { file: back[index].file, md5: back[index].md5, versions: back[index].versions } : {}),
        scriptSha256: sha256(sql),
      })),
    }, null, 2) + '\n');
    return { files: [...files, manifest] };
  }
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
      script: path.basename(files[index]), scriptSha256: sha256(item.sql),
    })),
  }, null, 2) + '\n');
  return { files: [...files, manifest] };
}

function parse(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    if (argument === '--check') options.check = true;
    else if (argument === '--rollback') options.rollback = true;
    else if (argument === '--out' || argument === '--latest' || argument === '--journal') {
      assert.ok(index + 1 < argv.length, `${argument} needs a value`);
      options[argument.slice(2)] = argv[++index];
    } else throw new Error(`Unknown option ${argument} (there is no option to skip a check)`);
  }
  return options;
}

if (require.main === module) {
  let preflightRun = false;
  try {
    const options = parse(process.argv.slice(2));
    if (options.journal) {
      preflightRun = true;
      assert.ok(!options.out && !options.check && !options.rollback, 'The preflight writes nothing: use --journal with --latest only');
      const result = preflight(JSON.parse(fs.readFileSync(options.journal, 'utf8')), { latest: options.latest ?? LATEST });
      console.log(JSON.stringify(result, null, 2));
    } else {
      const { files } = writeRolloutScripts(options);
      for (const file of files) console.log(file);
    }
  } catch (error) {
    console.error(preflightRun ? 'Realtime preflight refused:' : 'Realtime production scripts not written:',
      String(error.message).split('\n')[0]);
    process.exitCode = 1;
  }
}

module.exports = {
  LATEST, previewFingerprints, realtimeRollout, applyScripts, checkScripts, rollbackScripts, killSwitchScripts, preflight,
  writeRolloutScripts,
};
