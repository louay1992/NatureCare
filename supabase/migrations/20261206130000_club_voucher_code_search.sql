-- Voucher search by code (owner's decision, 6 December 2026): «إصلاح البحث برمز القسيمة، فهو يعيد قسائم أخرى حين تقع
-- أرقام الرمز داخل رقم هاتف».
--
-- club_voucher_scope (20261202120000) also matched the digits of any query of three digits or more against the
-- marketer's phone. A code such as NC-0003-01AB carries the digits 000301, so searching it returned every voucher of a
-- marketer whose phone holds them (0900000301), in the console's vouchers list and in its metrics.
--
-- Now the phone is matched only when the query is a phone: digits, with spaces and + - ( ) . at most. Anything else in
-- it (the letters of a code, a name) searches the code, the name and the title only. Nothing else changes.
begin;
set local lock_timeout = '5s';

create or replace function naturecare_private.club_voucher_scope(p_query text,p_source text) returns setof naturecare_private.marketer_goal_vouchers
language sql stable security definer set search_path='' as $$
 select v.* from naturecare_private.marketer_goal_vouchers v join public.marketer_memberships m on m.id=v.member_id
 cross join lateral(select nullif(btrim(coalesce(p_query,'')),'') q) x
 cross join lateral(select case when regexp_replace(coalesce(x.q,''),'[0-9[:space:]+().-]','','g')=''
   then regexp_replace(coalesce(x.q,''),'[^0-9]','','g') else '' end digits) d
 where(p_source is null or v.source=p_source)
  and(x.q is null or v.code ilike naturecare_private.club_like(x.q) or m.name ilike naturecare_private.club_like(x.q) or v.title ilike naturecare_private.club_like(x.q)
   or(length(d.digits)>=3 and regexp_replace(coalesce(m.phone,''),'[^0-9]','','g') like '%'||d.digits||'%'))
$$;

commit;
