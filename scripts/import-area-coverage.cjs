// Offline compiler: node scripts/import-area-coverage.cjs /private/coverage.json rehearse|apply|verify
// SQL and input contain operational rates. Keep both out of source control. No server API is installed.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const week = ['الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت','الأحد'];
const nonempty = s => typeof s === 'string' && s.trim() === s && s.length > 0;
const key = k => Number.isSafeInteger(k) && k > 0;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function prepare(plan) {
  assert.equal(plan.fees_already_converted, true);
  assert.equal(plan.currency, 'الليرة السورية الجديدة');
  const provinces = plan.governorates;
  assert.equal(provinces.length, 14);
  assert.equal(new Set(provinces.map(p=>p.province_id)).size, 14);
  assert.equal(new Set(provinces.map(p=>p.name)).size, 14);
  const rows = [], places = [], cities = new Set();
  for (const p of provinces) {
    assert.ok(nonempty(p.name) && uuid.test(p.province_id));
    const only = p.classification === 'محايدة';
    if (only) {
      assert.deepEqual(p.allowed_services,['shipping']);
      assert.equal(p.addresses.length,0);
    } else assert.ok(p.addresses.length);
    places.push({pid:p.province_id, province:p.name, only_shipping:only});
    for (const a of p.addresses) {
      assert.ok(key(a.legacy_address_id) && key(a.legacy_parent_id) && nonempty(a.name));
      assert.ok(!cities.has(a.legacy_address_id));
      cities.add(a.legacy_address_id);
      assert.ok(Number.isSafeInteger(a.delivery_fee) && a.delivery_fee > 0);
      assert.ok([null,'delivery','shipping'].includes(a.fulfillment_mode));
      assert.ok([null,'delivery'].includes(a.suggested_mode));
      const shipping = a.fulfillment_mode === 'shipping';
      assert.ok(a.carrier === null || nonempty(a.carrier));
      if (shipping) assert.ok(a.carrier && !a.delivery_days);
      if (a.coverage_scope) {
        assert.ok(nonempty(a.city));
        assert.deepEqual(a.coverage_scope,{type:'city_only',city:a.city,inherit_to_other_areas:false});
      }
      const days = a.delivery_days?.map(d=>week.indexOf(d)+1) ?? null;
      if (days) assert.ok(days.length && !days.includes(0) && new Set(days).size === days.length);
      // A missing label defaults to local delivery only in an unpublished draft.
      rows.push({k:a.legacy_address_id,b:a.legacy_parent_id,p:p.province_id,n:a.name,f:a.delivery_fee,
        s:shipping,v:a.carrier,c:a.city,r:a.route,d:days,m:a.delivery_note,o:!!a.coverage_scope});
    }
  }
  assert.equal(places.filter(p=>p.only_shipping).length,1);
  assert.equal(rows.length,270);
  assert.equal(rows.filter(r=>r.s).length,18);
  assert.equal(rows.filter(r=>r.d).length,51);
  assert.equal(rows.filter(r=>!r.s && r.v).length,9);
  return {places,rows};
}

function literal(data) {
  const json=JSON.stringify(data);
  assert.ok(!json.includes('$coverage$'));
  return '$coverage$'+json+'$coverage$::jsonb';
}

function sql(plan, mode) {
  assert.ok(['verify','apply','rehearse'].includes(mode));
  const {places,rows} = prepare(plan);
  const placesSql = `jsonb_to_recordset(${literal(places)}) as p(pid uuid,province text,only_shipping boolean)`;
  const areasSql = `jsonb_to_recordset(${literal(rows)}) as x(k int,b int,p uuid,n text,f int,s boolean,v text,
    c text,r text,d int[],m text,o boolean)`;
  const areas = `select x.k as legacy_area_id,x.b as legacy_parent_id,x.p as province_id,x.n as name,
      x.f as delivery_fee,case when x.s then 'shipping' else 'delivery' end as fulfillment_mode,
      case when x.s then co.id end as shipping_company_id,case when not x.s then co.id end as delivery_partner_id,
      x.c as coverage_city,x.r as coverage_route,x.d as delivery_days,x.m as delivery_note,x.o as city_only
    from ${areasSql}
    left join public.shipping_companies co on co.name=x.v and co.active
    where x.v is null or co.id is not null`;
  const fields = 'legacy_area_id,legacy_parent_id,province_id,name,delivery_fee,fulfillment_mode,shipping_company_id,delivery_partner_id,coverage_city,coverage_route,delivery_days,delivery_note,city_only';
  const matches = `select count(*) from expected e join public.delivery_areas a using(legacy_area_id)
    where not a.active and a.captain_id is null and a.officer_fee=0
      and to_jsonb(e) <@ to_jsonb(a) and a.delivery_days is not distinct from e.delivery_days`;
  if(mode==='verify')return `with expected as (${areas}), places as (select * from ${placesSql})
    select (${matches}) as matching_drafts,
      (select count(*) from places p join public.delivery_provinces g on g.id=p.pid and g.name=p.province
        and g.active and p.only_shipping=exists(select from naturecare_private.shipping_only_provinces sp where sp.province_id=g.id)) as matching_provinces,
      count(*) filter(where delivery_days is not null) as scheduled,
      count(shipping_company_id) as shipped,count(delivery_partner_id) as partner_delivery
    from public.delivery_areas where legacy_area_id is not null;\n`;
  return `begin;
set local lock_timeout='2s';
set local statement_timeout='15s';
select pg_advisory_xact_lock(61372,1);
lock table public.delivery_provinces, public.delivery_areas, naturecare_private.shipping_only_provinces in share row exclusive mode;
lock table public.shipping_companies in share mode;
create temp table places on commit drop as select * from ${placesSql};
create temp table expected on commit drop as ${areas};
alter table expected add primary key(legacy_area_id);
do $check$
begin
  if (select count(*) from places p join public.delivery_provinces g on g.id=p.pid and g.name=p.province and g.active
        and (p.only_shipping or not exists(select from naturecare_private.shipping_only_provinces sp where sp.province_id=g.id))) <> 14 then raise exception 'Province mismatch'; end if;
  if (select count(*) from expected) <> 270 then raise exception 'Carrier mismatch'; end if;
  if exists (select from places p join public.delivery_areas a on a.province_id=p.pid
      where p.only_shipping and a.fulfillment_mode <> 'shipping' and a.active)
    then raise exception 'Active delivery in a shipping-only province'; end if;
  if exists (select from public.delivery_areas where legacy_area_id is not null) then
    if (${matches}) <> 270 or (select count(*) from public.delivery_areas where legacy_area_id is not null) <> 270
      or exists(select from places p where p.only_shipping<>exists(select from naturecare_private.shipping_only_provinces sp where sp.province_id=p.pid))
      then raise exception 'Partial or modified import, no rows overwritten'; end if;
    return;
  end if;
  insert into naturecare_private.shipping_only_provinces(province_id)
    select pid from places where only_shipping on conflict (province_id) do nothing;
  insert into public.delivery_areas (${fields},active,captain_id,officer_fee)
    select ${fields},false,null,0 from expected order by legacy_area_id;
  if (${matches}) <> 270 then raise exception 'Incomplete area import'; end if;
end $check$;
select (${matches}) as matching_drafts;
${mode==='apply'?'commit':'rollback'};\n`;
}

module.exports={prepare,sql};
if(require.main===module)process.stdout.write(sql(JSON.parse(fs.readFileSync(process.argv[2],'utf8')),process.argv[3]));
