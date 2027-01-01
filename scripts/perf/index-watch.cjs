// PGSERVICE selects an existing libpq profile. No connection string on the CLI.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');

function compare(current, previous) {
  if (current?.version !== 1 || !Number.isFinite(Date.parse(current.at)) ||
      current.track !== 'on' || current.hidden !== 0 || !current.tables || !current.indexes ||
      !current.statements || !current.findings || !current.service) throw Error('Incomplete snapshot');
  if (previous && (previous.version !== current.version || current.database !== previous.database ||
      current.service !== previous.service || Date.parse(current.at) <= Date.parse(previous.at))) {
    throw Error('Mismatched or stale snapshot');
  }

  const counts = {}, added = {}, resolved = {};
  const kinds = ['invalid', 'noPk', 'noPrefix', 'largeNoPrefix', 'partialOnly', 'zeroScans'];
  for (const kind of kinds) {
    const now = new Set(current.findings[kind] || []);
    counts[kind] = now.size;
    if (!previous) continue;
    const before = new Set(previous.findings[kind] || []);
    added[kind] = [...now.difference(before)];
    resolved[kind] = [...before.difference(now)];
  }

  // Keep the last complete interval separately from the cumulative counters.
  // Eviction, per-statement resets and new queries require fresh baselines.
  const means = {}, slow = [];
  let rebased = 0;
  for (const [id, [since, calls, total]] of Object.entries(current.statements)) {
    const old = previous?.statements[id];
    if (!old || old[0] !== since || calls < old[1] || total < old[2]) {
      rebased++;
      continue;
    }
    const n = calls - old[1];
    if (n < 10) continue;
    const ms = (total - old[2]) / n;
    means[id] = ms;
    const last = previous.means[id];
    const regression = last != null && ms >= last * 1.5 && ms - last >= 100;
    if (ms >= 500 || regression) {
      slow.push({id, calls:n, meanMs:Math.round(ms), previousMs:last == null ? null : Math.round(last), regression});
    }
  }
  const alert = counts.invalid > 0 || !!(added.noPk?.length || added.noPrefix?.length ||
    added.largeNoPrefix?.length || added.partialOnly?.length || slow.length);
  const report = {at:current.at, since:previous?.at ?? null, tables:current.tables, indexes:current.indexes,
    counts, added, resolved, invalid:current.findings.invalid || [],
    databaseReset:!!previous && previous.dbReset !== current.dbReset,
    rebased, sampled:Object.keys(means).length, slow:slow.sort((a,b) => b.meanMs-a.meanMs), alert};
  return {report, state:{...current, means}};
}

// The caller holds a lock on a private directory outside the web root.
function save(file, current) {
  const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  const {report, state} = compare(current, previous);
  const pending = file + '.' + randomUUID();
  try {
    fs.writeFileSync(pending, JSON.stringify(state), {mode:0o600, flag:'wx'});
    fs.renameSync(pending, file);
  } finally { fs.rmSync(pending, {force:true}); }
  return report;
}

if (require.main === module) {
  try {
    const file = process.argv[2], service = process.env.PGSERVICE;
    if (!service || !file || !path.isAbsolute(file)) throw Error('Profile and private state path required');
    const data = execFileSync('psql', ['-XqAt', '-v', 'ON_ERROR_STOP=1',
      '-c', "begin read only; set local statement_timeout='15s'; set local lock_timeout='1s'; set local timezone='UTC'",
      '-f', path.join(__dirname, 'index-watch.sql'), '-c', 'rollback'],
      {timeout:30000, stdio:['ignore','pipe','pipe'], maxBuffer:16*1024*1024});
    const report = save(file, {...JSON.parse(data), service});
    console.log(JSON.stringify(report));
    if (report.alert) process.exitCode = 2;
  } catch {
    // Connection errors can contain credentials. Never forward stderr or the raw payload.
    console.error('Index watch failed. Check the service, statistics access and private snapshot directory.');
    process.exitCode = 1;
  }
}
module.exports = {compare, save};
