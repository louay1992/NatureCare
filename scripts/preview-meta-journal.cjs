#!/usr/bin/env node
// The preview recorded the Facebook app consent migration under 20261205030000 before the NatureCare agent's migration
// (#175, applied to production) took that number. The consent now lives at 20261205040000. This re-keys the preview's
// journal row in place: one row of supabase_migrations.schema_migrations changes its version, and the migration's SQL,
// already applied there, is never run again. It runs only when the row holds the consent's exact text, and it does
// nothing once the row has moved. Production never runs it: production has the agent at 20261205030000 and no consent.
//
// Run with no arguments to print {"query": ...} for the Supabase Management API (preview project only).
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { migrationDirectory } = require('./production-ads-plan.cjs');

const consentFile = '20261205040000_ads_meta_app_connect.sql';
const previousVersion = '20261205030000';
const version = consentFile.slice(0, 14);
const name = consentFile.slice(15, -4);

function metaJournalReconcileSql(directory = migrationDirectory) {
  const fingerprint = createHash('md5').update(fs.readFileSync(path.join(directory, consentFile), 'utf8')).digest('hex');
  return `-- Re-key the Facebook app consent's journal row from ${previousVersion} to ${version}; nothing else changes.
do $reconcile$
declare
  moved integer;
begin
  -- Already moved: the consent is recorded under its own number with its exact text, and nothing is left behind.
  if exists (select 1 from supabase_migrations.schema_migrations
      where version = '${version}' and name = '${name}' and md5(array_to_string(statements, '')) = '${fingerprint}')
    and not exists (select 1 from supabase_migrations.schema_migrations
      where version = '${previousVersion}' and name = '${name}') then
    return;
  end if;
  update supabase_migrations.schema_migrations set version = '${version}'
    where version = '${previousVersion}' and name = '${name}' and md5(array_to_string(statements, '')) = '${fingerprint}'
      and not exists (select 1 from supabase_migrations.schema_migrations where version = '${version}');
  get diagnostics moved = row_count;
  if moved <> 1 then
    raise exception 'The journal does not hold the Facebook app consent under ${previousVersion} with its exact text; nothing was changed';
  end if;
end
$reconcile$;
`;
}

module.exports = { metaJournalReconcileSql };

if (require.main === module) process.stdout.write(`${JSON.stringify({ query: metaJournalReconcileSql() })}\n`);
