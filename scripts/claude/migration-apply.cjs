#!/usr/bin/env node
'use strict';
// Guarded SQL for applying merged migrations to the preview or to production, one transaction each. This is the method of
// the earlier applications recorded in docs/handoff/ (text of the file on main, md5 guard, journal row in the same
// transaction). It connects to no database and runs nothing: it writes scripts, and the apply-migrations skill sends them.
//
// Each script takes the release locks of scripts/release-ads-database.cjs (short timeouts, the backup worker's advisory
// lock, no maintenance, SHARE ROW EXCLUSIVE on the journal), then refuses when its version is already recorded, when the
// latest recorded version is not the expected one, or when the md5 of the text differs from the file on main. A refusal
// starts with "guard:" and changes nothing.
//
// The md5 only shows that the text arrived undamaged; the scriptSha256 of manifest.json identifies the reviewed script.
//
// Usage:
//   node scripts/claude/migration-apply.cjs --database preview|production --journal FILE [--mode check|rehearse|apply]
//     [--held V1,V2] [--statement-timeout SECONDS] [--out DIR] [--ref REF]
//     --journal   the output of list_migrations, saved: a list of {version, name}, or an object with it as `migrations`
//     --mode      check (default): the guards only; rehearse: also runs the migration, then rolls back; apply: commits
//     --held      merged versions below the latest recorded one that the owner is holding back; must name them exactly
//     --out       outside the repository (default: <tmp>/naturecare-migrations-<database>-<mode>)
//     --ref       the commit to read the files from (default: origin/main; fetch it first)
// There is no option to skip a check.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DIRECTORY, MAIN, git, migrationsAt } = require('./migrations.cjs');

const repository = path.resolve(__dirname, '../..');
const MODES = ['check', 'rehearse', 'apply'];
const tag = '$nc_migration$';
const hash = (kind, text) => createHash(kind).update(text).digest('hex');
const entry = file => ({ version: file.slice(0, 14), name: file.slice(15, -4) });
const byVersion = (a, b) => (a.version < b.version ? -1 : a.version > b.version ? 1 : 0);

function readJournal(saved) {
  const list = Array.isArray(saved) ? saved : saved?.migrations;
  assert.ok(Array.isArray(list) && list.length && list.every(row => row && /^\d{14}$/.test(row.version) && typeof row.name === 'string'),
    'The journal must be a non-empty list of {version, name}');
  const journal = list.map(({ version, name }) => ({ version, name })).sort(byVersion);
  assert.equal(new Set(journal.map(row => row.version)).size, journal.length, 'The journal lists a version twice');
  return journal;
}

/** Compares the files (base names) with the saved journal and returns what comes next, in order. */
function plan({ files, journal: saved, database, held = [] }) {
  assert.ok(['preview', 'production'].includes(database), 'The database must be preview or production');
  const journal = readJournal(saved), recorded = new Map(journal.map(row => [row.version, row.name]));
  const entries = files.map(entry).sort(byVersion), known = new Map(entries.map(row => [row.version, row.name]));
  const renamed = journal.filter(row => known.has(row.version) && known.get(row.version) !== row.name).map(row => row.version);
  assert.ok(!renamed.length, `Recorded under another name than the repository's: ${renamed.join(', ')}`);
  const unknown = journal.filter(row => !known.has(row.version)).map(row => `${row.version}_${row.name}`);
  // The preview may hold migrations of open pull requests; production never holds one the repository does not have.
  assert.ok(database === 'preview' || !unknown.length, `Production records migrations the repository does not have: ${unknown.join(', ')}`);
  const latest = journal.at(-1).version;
  const missing = entries.filter(row => !recorded.has(row.version));
  const gap = missing.filter(row => row.version < latest).map(row => row.version);
  assert.deepEqual([...held].sort(), gap,
    `Merged but not applied below the latest recorded version ${latest}: ${gap.join(', ') || 'none'}. ` +
    'These need the owner\'s decision and their own plan; --held must name exactly them');
  return { latest, unknown, gap, pending: missing.filter(row => row.version > latest) };
}

/** The reason a text cannot run inside one guarded transaction, or null. */
function textProblem(source) {
  if (source.includes(tag)) return `contains the quoting tag ${tag}`;
  // The lines of the migration itself: a procedure may commit inside its dollar-quoted body. Such a line stays indented,
  // because the script takes the first whole-line begin; and commit; away (`strip` below).
  const outside = source.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|(\$(?:[A-Za-z_]\w*)?\$)([\s\S]*?)\1/g,
    (all, quote, body) => (quote && !/^(?:begin|commit);$/m.test(body) ? quote + quote : all));
  const own = outside.split('\n').filter(line => /^\s*(?:begin|commit|rollback|start\s+transaction)(?:\s+(?:work|transaction))?\s*;/i.test(line));
  if (own.length && own.join() !== 'begin;,commit;') return 'has transaction lines other than one whole-line begin; and commit;';
  const code = source.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  if (/\b(?:create|drop)\s+(?:unique\s+)?index\s+concurrently\b|\breindex\b[^;]*\bconcurrently\b|^\s*vacuum\b/im.test(code)) return 'has a statement that cannot run in a transaction';
  return null;
}

function script({ version, name, source, latest, mode, timeout }) {
  const md5 = hash('md5', source);
  const strip = "regexp_replace(regexp_replace(f, '(^|\\n)begin;\\n', '\\1'), '\\ncommit;(\\n|$)', '\\1')";
  const runs = `  execute ${strip};
end $x$;
insert into supabase_migrations.schema_migrations(version, name, statements)
  select '${version}', '${name}', array[t] from nc_apply_text;
do $g$ begin
  if (select md5(array_to_string(statements, '')) from supabase_migrations.schema_migrations where version = '${version}')
    is distinct from '${md5}' then raise exception 'guard: the recorded text of ${version} differs'; end if;
  if (select max(version) from supabase_migrations.schema_migrations) is distinct from '${version}' then
    raise exception 'guard: ${version} is not the latest recorded version'; end if;
end $g$;
`;
  const end = { check: 'end $x$;\nrollback;\n', rehearse: runs + 'rollback;\n', apply: runs + 'commit;\n' }[mode];
  const title = { check: 'CHECK ONLY: guards, nothing runs', rehearse: 'REHEARSAL: runs, then rolls everything back', apply: 'APPLY' }[mode];
  return `-- ${version}_${name}.sql  md5 ${md5}  ${title}
-- Expects ${latest} as the latest recorded version. Generated by scripts/claude/migration-apply.cjs.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '${timeout}s';
set local idle_in_transaction_session_timeout = '45s';
do $g$ begin
  if not pg_try_advisory_xact_lock(hashtextextended('owner-backup-worker', 0)) then
    raise exception 'guard: a backup or another guarded run holds the lock'; end if;
  if exists (select 1 from owner_private.runtime_state where maintenance) then
    raise exception 'guard: maintenance is on'; end if;
end $g$;
lock table supabase_migrations.schema_migrations in share row exclusive mode;
do $g$ begin
  if exists (select 1 from supabase_migrations.schema_migrations where version = '${version}') then
    raise exception 'guard: ${version} is already recorded'; end if;
  if (select max(version) from supabase_migrations.schema_migrations) is distinct from '${latest}' then
    raise exception 'guard: the latest recorded version is not ${latest}'; end if;
end $g$;
create temp table nc_apply_text(t text not null) on commit drop;
insert into nc_apply_text values (${tag}${source}${tag});
do $x$ declare f text := (select t from nc_apply_text); begin
  if md5(f) <> '${md5}' then raise exception 'guard: md5 of ${version} differs from the file on main (%)', md5(f); end if;
${end}select '${{ check: 'check passed', rehearse: 'rehearsal passed', apply: 'applied' }[mode]}: ${version}' as result;
`;
}

/** Read-only questions for after the application; every row must say ok = true. */
function verification(items) {
  const rows = items.map(item => `('${item.version}', '${item.name}', '${item.md5}')`).join(', ');
  return `-- Read-only. Every row must have ok = true. Generated by scripts/claude/migration-apply.cjs.
select 'recorded ' || e.version as item, j.name is not distinct from e.name
    and md5(array_to_string(j.statements, '')) is not distinct from e.md5 as ok, null::text as detail
  from (values ${rows}) as e(version, name, md5)
  left join supabase_migrations.schema_migrations j on j.version = e.version
union all
select 'latest version', max(version) = '${items.at(-1).version}', max(version) from supabase_migrations.schema_migrations
union all
select 'row-level security on every public table', count(*) = 0, string_agg(c.relname, ', ')
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
union all
select 'search_path on every security definer function', count(*) = 0, string_agg(p.oid::regprocedure::text, ', ')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'naturecare_private', 'owner_private') and p.prosecdef
    and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) s where s like 'search\\_path=%');
`;
}

/** The scripts of every pending migration; each expects the one before it as the latest recorded version. */
function generate({ files, read, journal, database, held, mode = 'check', timeout = 30 }) {
  assert.ok(MODES.includes(mode), `The mode must be one of ${MODES.join(', ')}`);
  assert.ok(Number.isInteger(timeout) && timeout >= 5 && timeout <= 300, 'The statement timeout must be 5 to 300 seconds');
  const state = plan({ files, journal, database, held });
  let latest = state.latest;
  const items = state.pending.map(({ version, name }) => {
    const source = read(`${version}_${name}.sql`), problem = textProblem(source);
    assert.ok(!problem, `${version}_${name}.sql ${problem}`);
    const sql = script({ version, name, source, latest, mode, timeout });
    const item = { version, name, expects: latest, md5: hash('md5', source), sql, scriptSha256: hash('sha256', sql) };
    latest = version;
    return item;
  });
  return { ...state, items, verify: items.length ? verification(items) : null };
}

function parse(argv) {
  const names = { database: 'database', journal: 'journal', mode: 'mode', held: 'held', 'statement-timeout': 'timeout', out: 'out', ref: 'ref' };
  const options = {};
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index].startsWith('--') ? names[argv[index].slice(2)] : undefined;
    assert.ok(key, `Unknown option ${argv[index]} (there is no option to skip a check)`);
    assert.ok(index + 1 < argv.length, `${argv[index]} needs a value`);
    options[key] = argv[index + 1];
  }
  return options;
}

function main(argv) {
  const { database, journal, mode = 'check', held = '', timeout = '30', ref = MAIN, out } = parse(argv);
  assert.ok(database && journal, 'Both --database and --journal are needed');
  const target = path.resolve(out ?? path.join(os.tmpdir(), `naturecare-migrations-${database}-${mode}`));
  const relative = path.relative(repository, target);
  assert.ok(relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative), 'The output must be outside the repository');
  const result = generate({
    files: [...migrationsAt(repository, ref).keys()].map(file => file.slice(DIRECTORY.length)),
    read: file => git(repository, ['show', `${ref}:${DIRECTORY}${file}`]),
    journal: JSON.parse(fs.readFileSync(journal, 'utf8')), database, held: held.split(',').filter(Boolean), mode, timeout: Number(timeout),
  });
  // A script left from an earlier run must never be sent by mistake.
  if (fs.existsSync(target)) for (const name of fs.readdirSync(target)) if (/\.(?:check|rehearse|apply)\.sql$|^verify\.sql$|^manifest\.json$/.test(name)) fs.rmSync(path.join(target, name));
  fs.mkdirSync(target, { recursive: true });
  const migrations = result.items.map(({ sql, ...item }, index) => {
    const name = `${String(index + 1).padStart(2, '0')}-${item.version}_${item.name}.${mode}.sql`;
    fs.writeFileSync(path.join(target, name), sql);
    return { order: index + 1, script: name, ...item };
  });
  if (result.verify) fs.writeFileSync(path.join(target, 'verify.sql'), result.verify);
  const manifest = { database, mode, commit: git(repository, ['rev-parse', ref]).trim(), latest: result.latest, held: result.gap, unknown: result.unknown, migrations };
  fs.writeFileSync(path.join(target, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(JSON.stringify({ directory: target, ...manifest }, null, 2));
}

if (require.main === module) {
  try { main(process.argv.slice(2)); } catch (error) {
    console.error('No script written:', String(error.message).split('\n')[0]);
    process.exitCode = 1;
  }
}

module.exports = { plan, textProblem, generate };
