// Build the Netlify schema with the existing training journal, never touching the live database.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { randomUUID } = require('node:crypto');

const image = randomUUID() + '.webp', film = randomUUID() + '.mp4', story = randomUUID() + '.mp4';
const sections = ['order', 'bloom', 'apps', 'tools', 'growth', 'voices', 'help'];
const page = {
  welcome: 'مرحباً', headline: 'فرصتك الأولى', cta: 'افتحي تطبيقك', closing: 'نحن نصنع فرصاً', tail: 'لا مجرد مبيعات',
  theme: 'light', density: 'normal', motion: 'full', intro: true, lite: false, sound: true, flower: '3d',
  sections: sections.toReversed(), hidden: ['tools'], features: ['المعرض', 'الطلبات'],
  distribution: {
    marketer: {paused: false, reason: '', notes: 'نسخة جديدة'},
    supervisor: {paused: true, reason: 'صيانة', notes: ''},
  },
  promo: {enabled: true, title: 'هدية', text: 'ادخلي المعرض', action: 'apps', start: '2028-02-29T09:00', end: '2028-03-01T18:30'},
  season: {enabled: true, name: 'الربيع', background: 'neroli', music: 'garden', start: '', end: ''},
  screens: {catalog: image}, founder: {title: 'أهلًا بكِ', text: '', id: film},
  stories: [{title: 'قصّتي', text: 'رحلة تعلّم', id: story, consent: true}],
};

test('download page SQL contracts on an isolated Netlify database', async t => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  t.after(() => db.close());
  const one = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
  const manage = (action, rev = null, content = null, version = null) =>
    one('select download_page.download_page_manage($1,$2,$3::jsonb,$4)', [action, rev, content === null ? null : JSON.stringify(content), version]);
  const live = () => one('select download_page.download_page_live()');
  const files = () => one('select download_page.published_files()');
  const event = (type, device, role = '', id = randomUUID()) =>
    one('select download_page.download_page_event($1,$2,$3,$4)', [type, device, role, id]);
  const dir = join(__dirname, '..', 'netlify', 'database', 'migrations');
  const migrations = readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  const target = migrations.find(f => f.endsWith('_download_page.sql'));
  assert.ok(target, 'the download page must be deployed with the Netlify migration journal');
  const apply = file => db.exec(readFileSync(join(dir, file), 'utf8'));
  for (const file of migrations.filter(f => f < target)) await apply(file);
  await db.exec(`insert into practice_accounts(id, role, name, phone, password_hash, approved)
    values(gen_random_uuid(),'marketer','تدريب','0000000959','test',true)`);
  // An ordinary managed role owns the migration. Exercise an inheriting
  // connection, not a superuser, for the whole runtime test.
  await db.exec(`create role db_migrator; create role fn_pool inherit;
    grant db_migrator to fn_pool;
    do $$begin execute format('grant create on database %I to db_migrator',current_database()); end$$;
    set role db_migrator;`);
  for (const file of migrations.filter(f => f >= target)) await apply(file);
  await db.exec('reset role; set role fn_pool');
  assert.equal(await one('select current_user'),'fn_pool');

  await t.test('no public access to drafts, analytics, media helper or administrative procedures', async () => {
    await db.exec('reset role; create role unrelated; set role unrelated');
    try {
      for (const table of ['state', 'snapshots', 'seen', 'counts']) {
        await assert.rejects(db.query('select * from download_page.' + table), {code: '42501'});
      }
      await assert.rejects(manage('read'), {code: '42501'});
      await assert.rejects(files(), {code: '42501'});
      await assert.rejects(event('visit','ios'), {code: '42501'});
    } finally { await db.exec('reset role; set role fn_pool'); }
    assert.deepEqual(await manage('read'), {revision: 0, draft: {}, live: {}, history: [], publishedAt: null, stats: []});
  });

  await t.test('only known plain content, sections, schedules, roles, assets and consented stories', async () => {
    for (const bad of [
      false, [], {headline: null}, {welcome: ' '}, {cta: 'أ'.repeat(43)}, {theme: 'purple'}, {density: 2}, {sound: 1},
      {closing: 'https://example.invalid'}, {tail: '<b>تجربة</b>'}, {features: ['javascript:alert(1)']},
      {features: Array(9).fill('أ')}, {features: [true]}, {features: {text: 'أ'}}, {features: ['']},
      {sections: sections.slice(1)}, {sections: [...sections.slice(1), 'help']}, {sections: [...sections, 'home']},
      {hidden: ['home']}, {hidden: ['apps','apps']}, {hidden: [null]},
      {distribution: {marketer: {paused: true}}}, {headline: '\n\t'},
      {distribution: {admin: {paused: true}}}, {distribution: {supervisor: {paused: 'yes'}}},
      {distribution: {marketer: {url: 'injected'}}}, {distribution: {supervisor: {version: '8.8.8'}}},
      {promo: {enabled: true, title: ''}}, {promo: {action: 'home'}}, {promo: page.promo, hidden: ['apps']},
      {season: {background: 'photo'}}, {season: {music: 'other'}}, {season: {enabled: true}},
      {promo: {start: '2027-02-29T12:00'}}, {season: {start: '2026-10-01T24:00'}},
      {season: {start: '2026-10-01T17:50', end: '2026-10-01T17:50'}},
      {promo: {start: '2026-10-02T15:00', end: '2026-10-01T15:00'}},
      {screens: {other: image}}, {screens: {catalog: film}}, {screens: {catalog: '../' + image}},
      {screens: {catalog: 'asset.jpg'}}, {screens: {catalog: null}}, {founder: {id: image, title: 'صورة'}},
      {founder: {id: film}}, {stories: [{title: 'مثال', id: film}]}, {stories: [{...page.stories[0], consent: false}]},
      {stories: [{...page.stories[0], id: image}]}, {stories: Array(7).fill(page.stories[0])},
      {constructor: {}}, {unexpected: true}, {headline: 'أ'.repeat(33000)},
    ]) {
      await assert.rejects(manage('save',0,bad), {code: 'PT400'}, JSON.stringify(bad).slice(0,120));
    }
    assert.equal((await manage('read')).revision, 0);
    assert.deepEqual(await live(), {});
    await assert.rejects(manage('other'), {code: 'PT400'});
    await assert.rejects(manage('save',0), {code: 'PT400'});
    await assert.rejects(manage('publish',0,page), {code: 'PT400'});
    await assert.rejects(manage('restore',0,null,33), {code: 'PT404'});
  });

  await t.test('save and preview do not publish, stale edits fail and rollback is another draft', async () => {
    const saved = await manage('save',0,page);
    assert.equal(saved.revision,1);
    assert.deepEqual(saved.draft,page);
    assert.deepEqual(await live(),{});
    assert.deepEqual(await files(),[]);
    for (const expected of [null,0,2]) {
      await assert.rejects(manage('save',expected,{}), {code:'PT409'});
      await assert.rejects(manage('publish',expected), {code:'PT409'});
      await assert.rejects(manage('restore',expected,null,0), {code:'PT409'});
    }
    const published = await manage('publish',1);
    assert.equal(published.revision,2);
    assert.deepEqual(await live(),page);
    assert.deepEqual((await files()).sort(),[image,film,story].sort());
    assert.deepEqual(published.history.map(h=>h.version),[1,0]);
    assert.ok(Number.isFinite(Date.parse(published.publishedAt)));
    assert.equal(published.publishedAt,published.history[0].at);
    await assert.rejects(manage('publish',2), {code:'PT409'});
    const draft = await manage('restore',2,null,0);
    assert.deepEqual(draft.draft,{});
    assert.deepEqual(await live(),page);
    assert.equal((await files()).length,3);
    assert.equal(await event('download','android','supervisor'),false);
    const rolled = await manage('publish',3);
    assert.deepEqual(rolled.live,{});
    assert.deepEqual(await files(),[]);
    assert.deepEqual(rolled.history.map(h=>h.version),[2,1,0]);
    assert.deepEqual((await manage('restore',4,null,1)).draft,page);
    assert.deepEqual(await files(),[]);
    assert.deepEqual(await live(),{});
  });

  await t.test('Damascus daily aggregates, short-lived deduplication and no visitor identity',async()=>{
    await db.exec(`set time zone 'America/Los_Angeles';
      insert into download_page.counts(day,event,device,role,total)
        values((now() at time zone 'Asia/Damascus')::date-30,'visit','web','',99),
              ((now() at time zone 'Asia/Damascus')::date-29,'visit','web','',2);
      insert into download_page.seen(day,stamp) values((now() at time zone 'Asia/Damascus')::date-1,99)`);
    const id=randomUUID();
    assert.equal(await event('visit','ios','',id),true);
    assert.equal(await event('visit','ios','',id),false);
    assert.equal(await event('access','ios','',id),true);
    assert.equal(await event('visit','ios'),true);
    assert.equal(await event('download','android','marketer'),true);
    assert.equal(await event('download','android','supervisor'),true);
    for (const args of [['visit','android','marketer'],['visit','web','',null],['download','android'],
      ['download','android','admin'],['download','ios','supervisor'],['phone','ios'],['access','unknown'],[null,'ios']]) {
      await assert.rejects(event(...args),{code:'PT400'});
    }
    const {stats,revision}=await manage('read');
    assert.equal(revision,5);
    const day=await one("select (now() at time zone 'Asia/Damascus')::date::text");
    assert.equal(stats.length,5);
    assert.equal(stats.filter(s=>s.day===day).length,4);
    assert.equal(stats.find(s=>s.event==='visit'&&s.day===day).count,2);
    assert.equal(stats.at(-1).count,2);
    assert.deepEqual(stats.filter(s=>s.event==='download').map(s=>s.role),['marketer','supervisor']);
    assert.equal(await one('select count(*)::int from download_page.seen'),5);
    assert.equal(await one('select count(*)::int from download_page.counts'),5);
    assert.equal(await one("select exists(select 1 from download_page.seen s where s::text like '%'||$1||'%')",[id]),false);
    assert.deepEqual(await live(),{});
    await assert.rejects(one('select * from practice_accounts'), {code: '42501'});
    await db.exec('reset role');
    assert.equal(await one("select name from practice_accounts where phone='0000000959'"),'تدريب');
  });

  await t.test('challenges follow save, publish, reorder, visibility and restore of older versions',async()=>{
    await db.exec('set role fn_pool');
    const order=['apps','journeys',...sections.filter(k=>k!=='apps')];
    const off={...page,sections:order,hidden:['tools','journeys']};
    const on={...off,hidden:['tools'],promo:{...page.promo,action:'journeys'}};
    for (const bad of [
      {...off,sections:order.slice(1)}, {...off,sections:[...sections,'order']},
      {...off,sections:[...sections,'journeys','journeys']}, {...off,hidden:['journeys','journeys']},
      {...off,promo:on.promo}, {...page,promo:on.promo}, {...page,hidden:['journeys']},
    ]) await assert.rejects(manage('save',5,bad),{code:'PT400'});
    assert.deepEqual((await manage('save',5,off)).draft,off);
    assert.deepEqual(await live(),{});
    assert.deepEqual((await manage('publish',6)).live,off);
    assert.deepEqual((await manage('save',7,on)).draft,on);
    assert.deepEqual(await live(),off);
    assert.deepEqual((await manage('publish',8)).live,on);
    assert.deepEqual((await manage('restore',9,null,1)).draft,page);
    assert.deepEqual(await live(),on);
    assert.deepEqual((await manage('publish',10)).live,page);
  });
});
