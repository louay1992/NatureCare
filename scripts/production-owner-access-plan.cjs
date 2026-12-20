const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {
  migrationDirectory, ownerAccessFiles, journalEntry, assertProductionJournal, productionAdsState, completeAdsJournal,
} = require('./production-ads-plan.cjs');

const reviewedDigests = [
  '9a430061ecf1a698beac887d253afb165671fa68dc83233e32e1b2674ea2812f',
  'db5010542d1a5122d4f8177f5f617868e7ddae7e70704db247f1854d756f3dfc',
];
const ownerAccessEntries = ownerAccessFiles.map(journalEntry);
const changedFunctions = [
  'is_admin', 'has_perm', 'my_access', 'activate_staff', 'trg_orders_push', 'trg_orders_push_admin',
  'reserve_scoped_subscription_admin_invite', 'complete_admin_setup', 'owner_admin_invites',
];

function productionReleaseState(journal, adsPlan) {
  const ownerRecords = journal.filter(row => ownerAccessEntries.some(entry => entry.version === row.version));
  if (ownerRecords.length === 0) {
    return { adsState: productionAdsState(journal, adsPlan), ownerAccessState: 'pending' };
  }
  assert.equal(ownerRecords.length, ownerAccessEntries.length, 'Production owner-access migration journal is incomplete');
  const permissions = (adsPlan.consolePermissionFiles ?? []).map(journalEntry);
  const recordedPermissions = journal.filter(row => permissions.some(entry => entry.version === row.version));
  if (recordedPermissions.length) {
    assert.equal(recordedPermissions.length, permissions.length, 'Production console permissions migration journal is incomplete');
  }
  // Later reporting releases stay out of historical Ads/owner rehearsals. Once
  // recorded, their reviewed identities must join the exact live journal too.
  const recorded = new Set(journal.map(row => row.version));
  const batch = (adsPlan.performanceFiles ?? []).map(journalEntry);
  const applied = batch.filter(entry => recorded.has(entry.version));
  if (applied.length) {
    assert.equal(applied.length, batch.length, 'Performance and custody migration journal is incomplete');
  }
  const rollout = (adsPlan.rolloutFiles ?? []).map(journalEntry);
  const started = rollout.filter(entry => recorded.has(entry.version));
  assert.deepEqual(started, rollout.slice(0, started.length), 'Gap in gallery and Realtime rollout');
  const reporting = (adsPlan.laterConsoleFiles ?? []).map(journalEntry).filter(entry => recorded.has(entry.version));
  const fullJournal = [
    ...completeAdsJournal(journal, adsPlan), ...ownerAccessEntries, ...(recordedPermissions.length ? permissions : []),
    ...reporting,
  ].sort((a, b) => a.version.localeCompare(b.version));
  assertProductionJournal(journal, fullJournal);
  return { adsState: 'applied', ownerAccessState: 'applied' };
}

function reviewedOwnerAccessSources(directory = migrationDirectory) {
  return ownerAccessFiles.map((file, index) => {
    const source = fs.readFileSync(path.join(directory, file), 'utf8');
    const sha = createHash('sha256').update(source).digest('hex');
    assert.equal(sha, reviewedDigests[index], 'Reviewed owner-access migration changed: ' + file);
    return { ...journalEntry(file), file, source, sha };
  });
}

async function ownerAccessFunctionSnapshot(client) {
  return (await client.query(`select n.nspname as schema, p.proname as name,
    pg_get_function_identity_arguments(p.oid) as args, md5(p.prosrc) as body_md5,
    p.prosecdef as security_definer, p.provolatile as volatility, p.proconfig as config
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'naturecare_private') and p.proname = any($1::text[])
    order by n.nspname, p.proname, pg_get_function_identity_arguments(p.oid)`, [changedFunctions])).rows;
}

async function assertOwnerAccessProtections(client, state) {
  const { rows: [checks] } = await client.query(`select
    exists(select 1 from pg_roles where rolname='authenticator'
      and 'pgrst.db_pre_request=public.enforce_subscription_request'=any(rolconfig)) request_hook,
    not has_schema_privilege('anon','owner_private','usage')
      and not has_schema_privilege('authenticated','owner_private','usage') owner_schema_protected,
    (select relrowsecurity from pg_class where oid='public.subscription_admin_invites'::regclass)
      and not has_table_privilege('anon','public.subscription_admin_invites','select,insert,update,delete')
      and not has_table_privilege('authenticated','public.subscription_admin_invites','select,insert,update,delete')
      and has_table_privilege('service_role','public.subscription_admin_invites','select')
      and has_table_privilege('service_role','public.subscription_admin_invites','update') invitations_protected,
    exists(select 1 from pg_attribute where attrelid='public.subscription_admin_invites'::regclass
      and attname='permissions' and atttypid='text[]'::regtype and not attisdropped) scope_column,
    exists(select 1 from pg_constraint where conrelid='public.subscription_admin_invites'::regclass
      and conname='subscription_admin_invites_permissions_check' and contype='c' and convalidated) scope_check,
    to_regprocedure('public.reserve_scoped_subscription_admin_invite(uuid,text,text,text[])') is not null scoped_rpc`);
  assert.ok(checks.request_hook && checks.owner_schema_protected && checks.invitations_protected,
    'Production owner, invitation or subscription protections are missing');
  if (state === 'pending') {
    assert.ok(!checks.scope_column && !checks.scope_check && !checks.scoped_rpc, 'Production has unrecorded scoped invitation schema');
    return;
  }
  assert.ok(checks.scope_column && checks.scope_check && checks.scoped_rpc, 'Production scoped invitation schema is incomplete');
  const { rows: [roles] } = await client.query(`select
    not has_function_privilege('anon','public.reserve_scoped_subscription_admin_invite(uuid,text,text,text[])','execute')
      and not has_function_privilege('authenticated','public.reserve_scoped_subscription_admin_invite(uuid,text,text,text[])','execute')
      and has_function_privilege('service_role','public.reserve_scoped_subscription_admin_invite(uuid,text,text,text[])','execute') service_only,
    not has_function_privilege('anon','public.complete_admin_setup()','execute')
      and has_function_privilege('authenticated','public.complete_admin_setup()','execute') setup_session_only,
    not has_function_privilege('anon','public.owner_admin_invites()','execute')
      and has_function_privilege('authenticated','public.owner_admin_invites()','execute') owner_rpc_session_only`);
  assert.ok(roles.service_only && roles.setup_session_only && roles.owner_rpc_session_only, 'Production invitation RPC privileges differ from reviewed roles');
}

module.exports = { productionReleaseState, reviewedOwnerAccessSources, ownerAccessFunctionSnapshot, assertOwnerAccessProtections };
