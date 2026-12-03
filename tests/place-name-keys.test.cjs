const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

// Near-duplicate place names (owner, 3 December 2026): «المزة» and «المزّة» read as one area, so the database refuses the
// second one, through the console, an import or a direct request, with a message the console can show as it is.
const migration = 'supabase/migrations/20261203180000_place_name_keys.sql';

async function database() {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  // The two tables as the commerce foundation creates them, with their case-and-space uniqueness.
  await db.exec(`create table public.delivery_provinces (id uuid primary key default gen_random_uuid(),
      name text not null check (length(btrim(name)) between 1 and 100), active boolean not null default true);
    create unique index delivery_provinces_name on public.delivery_provinces(lower(btrim(name)));
    create table public.delivery_areas (id uuid primary key default gen_random_uuid(), province_id uuid not null references public.delivery_provinces(id),
      name text not null check (length(btrim(name)) between 1 and 120), active boolean not null default true);
    create unique index delivery_areas_name on public.delivery_areas(province_id,lower(btrim(name)));
    insert into delivery_provinces(id,name) values ('00000000-0000-0000-0000-000000000001','دمشق'),('00000000-0000-0000-0000-000000000002','إدلب');
    insert into delivery_areas(id,province_id,name) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','المزة');`);
  await db.exec(`create schema if not exists naturecare_private; create role anon; create role authenticated;`);
  await db.exec(fs.readFileSync(migration, 'utf8'));
  return db;
}

test('the place name key forgives what the apps\' search forgives: hamza forms, ta marbuta, alef maqsura, diacritics, digits, spaces', async () => {
  const db = await database();
  try {
    const key = async (name) => (await db.query('select public.place_name_key($1) as k', [name])).rows[0].k;
    assert.equal(await key('أإآٱ ة ى ؤ ئ'), 'اااا ه ي و ي');
    assert.equal(await key('المَزَّة'), 'المزه');
    assert.equal(await key('  المزة   ٨٦ '), 'المزه 86');
    assert.equal(await key('حيّ الـــميدان'), 'حي الميدان', 'the tatweel is only a stretch');
    assert.equal(await key('Mezzeh  Villas'), 'mezzeh villas');
    assert.equal(await key('مزة جبل'), 'مزه جبل', 'the article is part of the name: «المزة» and «مزة جبل» stay two places');
  } finally { await db.close(); }
});

const DAMASCUS = '00000000-0000-0000-0000-000000000001', IDLIB = '00000000-0000-0000-0000-000000000002';

test('an area that reads like one already in its governorate is refused in Arabic, naming the one that exists', async () => {
  const db = await database();
  try {
    for (const name of ['المزّة', 'المزه', ' المزة ', 'المَزَّة']) {
      await assert.rejects(db.query('insert into delivery_areas(province_id,name) values ($1,$2)', [DAMASCUS, name]),
        (e) => e.code === '23505' && /«المزة»/.test(e.message) && /هذه المحافظة/.test(e.message), name);
    }
    await db.query('insert into delivery_areas(province_id,name) values ($1,$2)', [IDLIB, 'المزّة']);
    await db.query('insert into delivery_areas(province_id,name) values ($1,$2)', [DAMASCUS, 'مزة جبل']);
    assert.equal((await db.query('select count(*)::int as n from delivery_areas')).rows[0].n, 3, 'the same name in another governorate, and a different name, are kept');
  } finally { await db.close(); }
});

test('renaming or moving an area into a near-duplicate is refused; editing it in place is not', async () => {
  const db = await database();
  try {
    const { rows: [moved] } = await db.query("insert into delivery_areas(province_id,name) values ($1,'المزّة') returning id", [IDLIB]);
    await assert.rejects(db.query('update delivery_areas set province_id=$1 where id=$2', [DAMASCUS, moved.id]), (e) => e.code === '23505' && /«المزة»/.test(e.message));
    const { rows: [other] } = await db.query("insert into delivery_areas(province_id,name) values ($1,'باب توما') returning id", [DAMASCUS]);
    await assert.rejects(db.query("update delivery_areas set name='المزه' where id=$1", [other.id]), (e) => e.code === '23505' && /«المزة»/.test(e.message));
    await db.query("update delivery_areas set active=false where id='10000000-0000-0000-0000-000000000001'");
    await db.query("update delivery_areas set name='المزّة' where id='10000000-0000-0000-0000-000000000001'");
  } finally { await db.close(); }
});

test('a governorate that reads like an existing one is refused too, and the indexes hold where the guard is bypassed', async () => {
  const db = await database();
  try {
    await assert.rejects(db.query("insert into delivery_provinces(name) values ('ادلب')"), (e) => e.code === '23505' && /محافظة باسم «إدلب»/.test(e.message));
    await db.query("insert into delivery_provinces(name) values ('ريف دمشق')");
    await db.exec('alter table delivery_areas disable trigger user; alter table delivery_provinces disable trigger user;');
    await assert.rejects(db.query('insert into delivery_areas(province_id,name) values ($1,$2)', [DAMASCUS, 'المزّة']), (e) => e.code === '23505');
    await assert.rejects(db.query("insert into delivery_provinces(name) values ('دمشق ')"), (e) => e.code === '23505');
  } finally { await db.close(); }
});
