const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {compare, save} = require('../scripts/perf/index-watch.cjs');

test('index watch reads metadata only, distinguishing FK prefixes, INCLUDE and predicates', async t => {
  const {PGlite} = await import('@electric-sql/pglite');
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create schema naturecare_private;
    create schema owner_private;
    create schema extensions;
    create view extensions.pg_stat_statements as
      select -8000000000000000001::bigint queryid, 10::oid userid, true toplevel,
        d.oid dbid, now() stats_since, 1::bigint calls, 240::double precision total_exec_time,
        'not-for-logs'::text query from pg_database d where datname=current_database();
    create table public.parent(a int,b int, primary key(a,b));
    create table naturecare_private.child(a int,b int,
      constraint pair foreign key(a,b) references public.parent);
    create index only_one on naturecare_private.child(a) include (b);
    create unique index unique_b on naturecare_private.child(b);
    create table owner_private.log(a int);
    create table extensions.skip(a int);
  `);
  const query = fs.readFileSync('scripts/perf/index-watch.sql','utf8');
  const read = async () => {
    await db.exec('begin read only');
    try { return (await db.query(query)).rows[0].snapshot; }
    finally { await db.exec('rollback'); }
  };
  const first = await read();
  assert.equal(first.tables,3);
  assert.equal(first.indexes,3);
  assert.equal(JSON.stringify(first).includes('not-for-logs'),false);
  assert.deepEqual(Object.keys(first.statements),['-8000000000000000001/10/true']);
  assert.deepEqual(first.findings.noPrefix,['naturecare_private.child.pair']);
  assert.deepEqual(first.findings.noPk,['naturecare_private.child','owner_private.log']);
  assert.deepEqual(first.findings.zeroScans,['naturecare_private.child.only_one']);
  await db.exec('create index partial_pair on naturecare_private.child(b,a) where a is not null');
  const second = await read();
  assert.equal(second.findings.noPrefix,undefined);
  assert.deepEqual(second.findings.partialOnly,['naturecare_private.child.pair']);
  await db.exec('create index full_pair on naturecare_private.child(b,a)');
  assert.equal((await read()).findings.partialOnly,undefined);
});

const fixture = (day, calls, total) => ({
  service:'fixture', database:'test', version:1, at:'2026-12-0'+day+'T00:00:00Z',
  track:'on', hidden:0, tables:4, indexes:2, findings:{noPrefix:['app.a.b'],zeroScans:['app.c.d']},
  statements:{'1/10/true':['2026-11-28',calls,total]},
});

test('compare stable query IDs by interval, separate resets, volume and serious findings', () => {
  const a = compare(fixture(1,1000,800000));
  assert.equal(a.report.alert,false);
  const b = compare(fixture(2,1010,801000),a.state);
  assert.equal(b.report.alert,false);
  const c = compare(fixture(3,1020,803500),b.state);
  assert.deepEqual(c.report.slow,[{id:'1/10/true',calls:10,meanMs:250,previousMs:100,regression:true}]);
  const d = fixture(4,1100,890000);
  d.statements['1/10/true'][0] = '2026-12-03';
  assert.equal(compare(d,c.state).report.rebased,1);
  assert.equal(compare(fixture(4,1029,820000),c.state).report.alert,false);
  assert.equal(compare(fixture(4,1100,890000),c.state).report.alert,true);
  const change = fixture(4,20,900);
  change.findings = {invalid:['app.invalid'],noPrefix:['app.fk'],largeNoPrefix:['app.fk']};
  const {report} = compare(change,c.state);
  assert.equal(report.alert,true);
  assert.deepEqual(report.added.noPrefix,['app.fk']);
  assert.deepEqual(report.resolved.noPrefix,['app.a.b']);
  assert.deepEqual(report.invalid,['app.invalid']);
  assert.equal(compare(change).report.alert,true);
});

test('last good snapshot survives stale, incomplete and mismatched observations', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'nc-watch-'));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const file = path.join(dir,'last.json');
  save(file,fixture(1,20,50));
  const baseline = fs.readFileSync(file,'utf8');
  for (const patch of [{hidden:1},{track:'off'},{service:'other'},{database:'other'},{at:'2025-01-01'}]) {
    assert.throws(() => save(file,{...fixture(2,40,90),...patch}));
    assert.equal(fs.readFileSync(file,'utf8'),baseline);
  }
  save(file,fixture(2,40,90));
  assert.notEqual(fs.readFileSync(file,'utf8'),baseline);
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777,0o600);
});
