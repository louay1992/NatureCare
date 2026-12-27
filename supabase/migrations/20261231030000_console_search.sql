-- The searches the console sends to the server find what is there, however it is typed.
--
-- Why: «+963 933 000 005», «٠٩٣٣٠٠٠٠٠٥», «0933-000-005», «#5», «٥» and «هبه» found nothing, although the order, its phone
-- and «هبة» are there: every search compared the typed letters with the stored ones, one by one.
--
-- What: the typed text is put in one form, not the stored rows, so a search needs no new index and reads the orders no
-- slower than before (50,000 orders: about half the time for an Arabic name, the same for a phone or a number; putting
-- every stored row in one form was 9 to 57 times slower). Five helpers, for the server only:
--   search_fold(text)     one form for a text: Arabic and Persian digits in Latin, أ إ آ ٱ as ا, ة as ه, ى and ئ as ي,
--                         ؤ as و, no tatweel, diacritics or invisible direction marks, single spaces, small letters.
--   search_text(text)     the pattern that finds that text in a stored one written in any of those forms (for «~*»).
--   search_letters(text)  its letters that have one form only, in their order (for «like»): a quick test before the
--                         pattern in a long table.
--   search_digits(text)   one form for a number: «#5» is 5; a phone loses its spaces, dashes and dots, and +963, 00963 or
--                         963 becomes 0. Null when the text is not a number.
--   search_phones(text)   the patterns that find a phone, or a part of it (for «like any»).
-- order_search_sql(text) holds the rule of the order list in one place. The 36 functions below keep their names, arguments,
-- results, permissions and grants; only the comparison changes, and what matched before still matches. (One exception: «%»
-- and «_» typed in the shipping, payment-request and incentive searches meant «anything»; they are now the sign itself, as
-- everywhere else.)
--
-- Order numbers: in the order list, its export and the quick search, fewer than 4 digits, or a leading «#», is an order
-- number only; a longer number is an order number or part of a phone. The shipping orders look in the phones for a number
-- of any length. Both as before.
--
-- A later migration that writes one of these functions in full starts from its definition after this one: an older body
-- takes the new search away without an error (tests/console-search.test.cjs then fails).
--
-- The catalogue closure is untouched. It changes no data. To go back: run the block below again with its last line read as
-- x(target, new, old, times), then drop the six functions. tests/console-search.test.cjs does it and compares every definition.

create function naturecare_private.search_fold(p_text text) returns text
language sql immutable set search_path = '' as $fn$
  select nullif(btrim(regexp_replace(regexp_replace(
    translate(lower(p_text), U&'\0660\0661\0662\0663\0664\0665\0666\0667\0668\0669\06F0\06F1\06F2\06F3\06F4\06F5\06F6\06F7\06F8\06F9أإآٱةىئیؤک' || U&'\00A0',
      '01234567890123456789ااااهيييوك '),
    -- Tatweel, diacritics and the marks that only set the direction.
    '[\u0001\u0640\u064B-\u065F\u0670\u061C\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]+', '', 'g'), '\s+', ' ', 'g')), '')
$fn$;

create function naturecare_private.search_text(p_text text) returns text
language plpgsql immutable set search_path = '' as $fn$
declare t text := left(coalesce(naturecare_private.search_fold(p_text), lower(btrim(p_text))), 120); i integer;
  marks constant text := '\u0001\u0640\u064B-\u065F\u0670\u061C\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF';
begin
  if coalesce(t, '') = '' then return null; end if;
  -- A sign is only itself, never a part of the pattern.
  t := regexp_replace(t, '([][!-/:-@\\^-`{-~])', '\\\1', 'g');
  -- A stored text may carry tatweel, diacritics or marks after any letter; chr(1) keeps their place for now.
  t := regexp_replace(t, '(\\.|[^\\ ])', '\1' || chr(1), 'g');
  for i in 0..9 loop t := replace(t, i::text, '[' || i || chr(1632 + i) || chr(1776 + i) || ']'); end loop;
  t := replace(replace(replace(replace(replace(t, 'ا', '[اأإآٱ]'), 'ه', '[هة]'), 'ي', '[يىئی]'), 'و', '[وؤ]'), 'ك', '[كک]');
  t := replace(t, ' ', '[\s\u00A0' || marks || ']+');
  return replace(t, chr(1), '[' || marks || ']*');
end $fn$;

create function naturecare_private.search_digits(p_text text) returns text
language plpgsql immutable set search_path = '' as $fn$
declare t text := translate(naturecare_private.search_fold(p_text), U&'\2010\2011\2012\2013\2014\2212', '------'); d text;
begin
  if t ~ '^#? ?[0-9]+$' then d := ltrim(t, '# ');
  elsif t ~ '^[(+]*[0-9][0-9 +()./-]*$' then d := regexp_replace(t, '\D', '', 'g');
  end if;
  -- «12-5» is an address or a code, not a phone.
  if d is null or t like '#%' or (t ~ '\D' and length(d) < 7) then return case when t like '#%' then d end; end if;
  if d ~ '^(00)?9630*[1-9][0-9]{3,}$' and (t like '%+%' or d like '00%' or d ~ '^9630?9[0-9]{8}$') then
    return '0' || regexp_replace(d, '^(00)?9630*', '');
  end if;
  return case when d ~ '^9[0-9]{8}$' then '0' || d else d end;
end $fn$;

create function naturecare_private.search_phones(p_text text) returns text[]
language plpgsql immutable set search_path = '' as $fn$
declare typed text := naturecare_private.like_pattern(p_text); d text := naturecare_private.search_digits(p_text); every text;
begin
  -- What was typed, as before; «#1250» is never a phone.
  if d is null or typed like '%#%' then return array[typed]; end if;
  every := regexp_replace(naturecare_private.search_fold(p_text), '\D', '', 'g');
  return (select array_agg(distinct x) from unnest(array[typed, '%' || d || '%', '%' || every || '%',
    -- The same phone stored with the country code, and the start of one typed with it.
    case when d ~ '^09[0-9]{8}$' then '%963' || substr(d, 2) || '%' end,
    case when every ~ '^9630*[1-9][0-9]{3,}$' then '%0' || regexp_replace(every, '^9630*', '') || '%' end]) x where x is not null);
end $fn$;

create function naturecare_private.search_letters(p_text text) returns text
language sql immutable set search_path = '' as $fn$
  select '%' || regexp_replace(regexp_replace(coalesce(naturecare_private.search_fold(p_text), ''), '[^بتثجحخدذرزسشصضطظعغفقلمن]', '', 'g'), '(.)', '\1%', 'g')
$fn$;

create function naturecare_private.order_search_sql(p_text text) returns text
language plpgsql immutable set search_path = '' as $fn$
declare typed text := naturecare_private.like_pattern(p_text); d text := naturecare_private.search_digits(p_text); q text;
  plain boolean := btrim(p_text) ~ '^[0-9]{1,18}$';
begin
  if typed is null then return 'true'; end if;
  if d is null and naturecare_private.search_fold(p_text) !~ '[^a-z]' then
    -- Latin letters alone have one form.
    return format('lower(o.customer_name) like %1$L or o.customer_phone like %1$L or lower(o.customer_address) like %1$L', typed);
  elsif d is null then
    return format('(o.customer_name like %1$L and o.customer_name ~* %2$L) or o.customer_phone like %3$L or (o.customer_address like %1$L and o.customer_address ~* %2$L)',
      naturecare_private.search_letters(p_text), naturecare_private.search_text(p_text), typed);
  end if;
  q := case when length(d) <= 18 then format('o.order_no = %L::bigint', d) else 'false' end;
  if d ~ '^09[0-9]{8}$' then
    -- A full phone also finds the orders whose phone is stored in another form, by the index on norm_phone.
    q := q || format(' or o.customer_phone like %L or o.id in (select x.id from public.orders x where public.norm_phone(x.customer_phone) = %L)', typed, d);
  elsif length(d) >= 4 and typed not like '%#%' then
    -- A number shorter than 4 digits is an order number; a longer one is an order number or part of a phone.
    q := q || (select string_agg(format(' or o.customer_phone like %L', x), '') from unnest(naturecare_private.search_phones(p_text)) x);
  elsif not plain then q := q || format(' or o.customer_phone like %L', typed);
  end if;
  -- «#5» or «٥» may also be written so in a name or an address.
  return q || case when plain then '' else format(' or o.customer_name like %1$L or o.customer_address like %1$L', typed) end;
end $fn$;

revoke all on function naturecare_private.search_fold(text), naturecare_private.search_text(text), naturecare_private.search_digits(text),
  naturecare_private.search_phones(text), naturecare_private.search_letters(text), naturecare_private.order_search_sql(text) from public, anon, authenticated;

do $migration$
declare r record; src text;
begin
  -- The edits of one function stand together: its first one reads it, its last one writes it.
  for r in select y.*, lag(y.target) over (order by y.n) is distinct from y.target as first, lead(y.target) over (order by y.n) is distinct from y.target as last
    from (select x.*, row_number() over () n from (values
    -- Orders: the list, its count and its export.
    ('naturecare_private.order_filter_sql(jsonb)',
$old$  pat text; k text; col text; rest jsonb;
begin
$old$,
$new$  k text; col text; rest jsonb; team text := substring(naturecare_private.search_fold(f ->> 'team') from '^#? ?([0-9]+)$');
begin
  -- A team typed as «#7» or «٧» is team 7. A join code may be digits alone, so none of them is read as a phone.
  if team is not null then f := f || pg_catalog.jsonb_build_object('team', team); end if;
$new$, 1),
    ('naturecare_private.order_filter_sql(jsonb)',
$old$  if s is not null then
    pat := naturecare_private.like_pattern(s);
    if s ~ '^[0-9]{1,18}$' then
      -- A number shorter than 4 digits is an order number; a longer one is an order number or part of a phone.
      q := q || case when pg_catalog.length(s) < 4 then pg_catalog.format(' and o.order_no = %L::bigint', s)
        else pg_catalog.format(' and (o.order_no = %L::bigint or o.customer_phone like %L)', s, pat) end;
    else
      q := q || pg_catalog.format(' and (lower(o.customer_name) like %1$L or o.customer_phone like %1$L or lower(coalesce(o.customer_address, '''')) like %1$L)', pat);
    end if;
  end if;
$old$,
$new$  if s is not null then q := q || ' and (' || naturecare_private.order_search_sql(s) || ')'; end if;
$new$, 1),
    ('naturecare_private.order_filter_sql(jsonb)',
$old$pg_catalog.format(' and (lower(m.name) like %1$L or m.phone like %1$L)', naturecare_private.like_pattern(f ->> 'marketer')) else '' end || '))';
  end if;
$old$,
$new$pg_catalog.format(' and (m.name ~* %L or m.phone like any (%L::text[]))',
          naturecare_private.search_text(f ->> 'marketer'), naturecare_private.search_phones(f ->> 'marketer')) else '' end || '))';
  end if;
  -- The patterns are made once here, not again for every order.
  if rest ? 'marketer' then rest := rest || pg_catalog.jsonb_build_object('marketer_text', naturecare_private.search_text(f ->> 'marketer'),
    'marketer_phones', naturecare_private.search_phones(f ->> 'marketer')); end if;
$new$, 1),
    ('naturecare_private.order_matches_before_personal(orders, jsonb)',
$old$declare s text := nullif(btrim(coalesce(f ->> 'search', '')), ''); pat text; local_created date; local_delivered date;$old$,
$new$declare s text := nullif(btrim(coalesce(f ->> 'search', '')), ''); found boolean; local_created date; local_delivered date;$new$, 1),
    ('naturecare_private.order_matches_before_personal(orders, jsonb)',
$old$    pat := naturecare_private.like_pattern(s);
    -- A number shorter than 4 digits is an order number; a longer one is an order number or part of a phone.
    if s ~ '^[0-9]{1,18}$' then
      if not (o.order_no = s::bigint or (length(s) >= 4 and coalesce(o.customer_phone, '') like pat)) then return false; end if;
    elsif not (lower(o.customer_name) like pat or coalesce(o.customer_phone, '') like pat or lower(coalesce(o.customer_address, '')) like pat) then
      return false;
    end if;
$old$,
$new$    -- The rule of the order list itself, asked about this one order.
    execute 'select ' || naturecare_private.order_search_sql(s) || ' from (select ($1).*) o' into found using o;
    if found is not true then return false; end if;
$new$, 1),
    ('naturecare_private.order_matches_before_personal(orders, jsonb)',
$old$lower(m.name) like naturecare_private.like_pattern(f ->> 'marketer')
        or m.phone like naturecare_private.like_pattern(f ->> 'marketer'))) then return false; end if;$old$,
$new$m.name ~* coalesce(f ->> 'marketer_text', naturecare_private.search_text(f ->> 'marketer'))
        or exists (select 1 from jsonb_array_elements_text(coalesce(f -> 'marketer_phones', to_jsonb(naturecare_private.search_phones(f ->> 'marketer')))) p where m.phone like p))) then return false; end if;$new$, 1),
    ('naturecare_private.order_matches_before_payment(orders, jsonb)',
$old$not(lower(a.name) like naturecare_private.like_pattern(f->>'marketer') or a.phone like naturecare_private.like_pattern(f->>'marketer')) then return false; end if;$old$,
$new$not(a.name ~* coalesce(f->>'marketer_text',naturecare_private.search_text(f->>'marketer'))
  or exists(select 1 from jsonb_array_elements_text(coalesce(f->'marketer_phones',to_jsonb(naturecare_private.search_phones(f->>'marketer')))) p where a.phone like p)) then return false; end if;$new$, 1),
    -- The quick search. What it returns is unchanged here.
    ('public.admin_search(text)',
$old$pat text; num bigint;
begin$old$,
$new$pat text; ph text[]; num bigint; digits text := naturecare_private.search_digits(p_query);
  typed text := naturecare_private.like_pattern(p_query); letters text := naturecare_private.search_letters(p_query);
  latin boolean := lower(btrim(p_query)) !~ '[^a-z]';
begin$new$, 1),
    ('public.admin_search(text)',
$old$if length(q) < 2 and q !~ '^[0-9]+$' then$old$,
$new$if length(q) < 2 and digits is null then$new$, 1),
    ('public.admin_search(text)',
$old$  pat := naturecare_private.like_pattern(q);
  num := case when q ~ '^[0-9]{1,18}$' then q::bigint end;
$old$,
$new$  pat := naturecare_private.search_text(q); ph := naturecare_private.search_phones(q);
  num := case when length(digits) <= 18 then digits::bigint end;
$new$, 1),
    ('public.admin_search(text)',
$old$where o.order_no = num or (length(q) >= 4 and o.customer_phone like pat) or lower(o.customer_name) like pat
$old$,
$new$where o.order_no = num or (length(q) >= 4 and o.customer_phone like any (case when digits ~ '^09[0-9]{8}$' then array[typed] else ph end))
        or case when digits is not null then o.customer_name like typed when latin then lower(o.customer_name) like typed
          else o.customer_name like letters and o.customer_name ~* pat end
        or o.id in (select y.id from public.orders y where digits ~ '^09[0-9]{8}$' and public.norm_phone(y.customer_phone) = digits)
$new$, 1),
    ('public.admin_search(text)',
$old$where lower(p.name) like pat or exists (select 1 from unnest(p.tags) t where lower(t) like pat)$old$,
$new$where p.name ~* pat or exists (select 1 from unnest(p.tags) t where t ~* pat)$new$, 1),
    ('public.admin_search(text)',
$old$where lower(c.name) like pat or coalesce(c.phone, '') like pat$old$,
$new$where c.name ~* pat or c.phone like any (ph)$new$, 1),
    ('public.admin_search(text)',
$old$where lower(m.name) like pat or m.phone like pat$old$,
$new$where m.name ~* pat or m.phone like any (ph)$new$, 1),
    ('public.admin_search(text)',
$old$(lower(a.name) like pat or a.phone like pat)$old$,
$new$(a.name ~* pat or a.phone like any (ph))$new$, 1),
    ('public.admin_search(text)',
$old$or lower(t.name) like pat or lower(t.join_code) like pat$old$,
$new$or t.name ~* pat or t.join_code ~* pat$new$, 1),
    -- Users and teams.
    ('naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer)',
$old$declare pat text := naturecare_private.like_pattern(p_search);$old$,
$new$declare pat text := naturecare_private.search_text(p_search); ph text[] := naturecare_private.search_phones(p_search);$new$, 1),
    ('naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer)',
$old$lower(c.name) like pat or coalesce(c.phone, '') like pat or lower(coalesce(c.email, '')) like pat$old$,
$new$c.name ~* pat or c.phone like any (ph) or c.email ~* pat or c.email like any (ph)$new$, 2),
    ('naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer)',
$old$lower(m.name) like pat or m.phone like pat or lower(coalesce(t.name, '')) like pat or lower(coalesce(t.join_code, '')) like pat$old$,
$new$m.name ~* pat or m.phone like any (ph) or t.name ~* pat or t.join_code ~* pat$new$, 2),
    ('naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer)',
$old$lower(naturecare_private.person_name(l.id)) like pat or coalesce(naturecare_private.login_phone(l.id), '') like pat$old$,
$new$naturecare_private.person_name(l.id) ~* pat or naturecare_private.login_phone(l.id) like any (ph)$new$, 1),
    ('naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer)',
$old$lower(l.name) like pat or coalesce(l.phone, '') like pat$old$,
$new$l.name ~* pat or l.phone like any (ph)$new$, 1),
    ('public.admin_marketers_without_team(text, integer, integer)',
$old$  pat text := naturecare_private.like_pattern(p_search);$old$,
$new$  pat text := naturecare_private.search_text(p_search); ph text[] := naturecare_private.search_phones(p_search);$new$, 1),
    ('public.admin_marketers_without_team(text, integer, integer)',
$old$lower(name) like pat or phone like pat$old$,
$new$name ~* pat or phone like any (ph)$new$, 1),
    ('public.admin_team_directory(jsonb, integer, integer)',
$old$  pat text := naturecare_private.like_pattern(f ->> 'search');
  num bigint := case when btrim(coalesce(f ->> 'search', '')) ~ '^[0-9]{1,18}$' then btrim(f ->> 'search')::bigint end;$old$,
$new$  pat text := naturecare_private.search_text(f ->> 'search'); digits text := naturecare_private.search_digits(f ->> 'search');
  num bigint := case when length(digits) <= 18 then digits::bigint end;$new$, 1),
    ('public.admin_team_directory(jsonb, integer, integer)',
$old$lower(t.name) like pat or lower(t.join_code) like pat$old$,
$new$t.name ~* pat or t.join_code ~* pat$new$, 1),
    -- Stock, invoices, shipping, exchanges and the transfers between captains.
    ('public.admin_inventory_page_before_packs(uuid, text, uuid, text, text, integer, integer)',
$old$  low integer;
begin$old$,
$new$  low integer; rx text := naturecare_private.search_text(left(p_search,120));
begin$new$, 1),
    ('public.admin_inventory_page_before_packs(uuid, text, uuid, text, text, integer, integer)',
$old$strpos(lower(p.name),q) > 0$old$,
$new$p.name ~* rx$new$, 1),
    ('public.inventory_invoice_page(uuid, text, text, integer)',
$old$  q text := lower(left(btrim(coalesce(p_search,'')),120));$old$,
$new$  q text := lower(left(btrim(coalesce(p_search,'')),120));
  rx text := naturecare_private.search_text(left(p_search,120)); num text := naturecare_private.search_digits(left(p_search,120));$new$, 1),
    ('public.inventory_invoice_page(uuid, text, text, integer)',
$old$invoice_no::text = ltrim(q,'#') or strpos(lower(reference),q) > 0
        or strpos(lower(source),q) > 0 or strpos(lower(warehouse_name),q) > 0)$old$,
$new$invoice_no::text = num or reference ~* rx
        or source ~* rx or warehouse_name ~* rx)$new$, 1),
    ('public.inventory_invoice_products(text)',
$old$admin boolean := public.is_admin();
begin$old$,
$new$admin boolean := public.is_admin();
  rx text := naturecare_private.search_text(left(p_search,120));
begin$new$, 1),
    ('public.inventory_invoice_products(text)',
$old$strpos(lower(name),q) > 0$old$,
$new$name ~* rx$new$, 1),
    ('public.admin_shipping_orders(jsonb)',
$old$  off integer := greatest(coalesce((f->>'offset')::integer, 0), 0); total bigint; rows jsonb;$old$,
$new$  off integer := greatest(coalesce((f->>'offset')::integer, 0), 0); total bigint; rows jsonb;
  rx text := naturecare_private.search_text(f->>'search'); ph text[] := naturecare_private.search_phones(f->>'search');
  num text := naturecare_private.search_digits(f->>'search'); code text := naturecare_private.search_fold(f->>'search');$new$, 1),
    ('public.admin_shipping_orders(jsonb)',
$old$o.order_no::text = q or o.customer_name ilike '%' || q || '%' or o.customer_phone like '%' || q || '%'$old$,
$new$o.order_no::text = num or o.customer_name ~* rx or o.customer_phone like any (ph)
          or o.id in (select y.id from public.orders y where num ~ '^09[0-9]{8}$' and public.norm_phone(y.customer_phone) = num)$new$, 2),
    ('public.admin_shipping_orders(jsonb)',
$old$lower(o.waybill_no) = lower(q)$old$,
$new$lower(o.waybill_no) in (lower(q), code)$new$, 2),
    ('naturecare_private.exchange_products(orders, text, integer, boolean)',
$old$(position(lower(q) in lower(p.name))>0 or p.barcode=q or p.id::text=q)$old$,
$new$(btrim(coalesce(q,''))='' or p.name~*(select naturecare_private.search_text(q)) or p.barcode in (q,(select naturecare_private.search_digits(q))) or p.id::text=q)$new$, 1),
    ('naturecare_private.peer_matching(jsonb, uuid, boolean)',
$old$and(coalesce(p_filters->>'search','')='' or position(lower(left(btrim(p_filters->>'search'),120)) in lower(t.sender_name||' '||t.receiver_name||' '||t.transfer_no||' '||case when t.kind='cash' then 'NC-CASH-' else 'NC-STOCK-' end||t.transfer_no))>0)$old$,
$new$and(coalesce(btrim(p_filters->>'search'),'')='' or t.transfer_no::text=(select naturecare_private.search_digits(left(p_filters->>'search',120)))
  or(t.sender_name||' '||t.receiver_name||' '||t.transfer_no||' '||case when t.kind='cash' then 'NC-CASH-' else 'NC-STOCK-' end||t.transfer_no)~*(select naturecare_private.search_text(left(p_filters->>'search',120))))$new$, 1),
    ('public.peer_stock_request_page(jsonb, integer)',
$old$query text:=left(btrim(coalesce(p_filters->>'search','')),120);$old$,
$new$query text:=left(btrim(coalesce(p_filters->>'search','')),120);
 rx text:=naturecare_private.search_text(left(p_filters->>'search',120)); num text:=naturecare_private.search_digits(left(p_filters->>'search',120));$new$, 1),
    ('public.peer_stock_request_page(jsonb, integer)',
$old$position(lower(query) in lower(r.requester_name||' '||r.provider_name||' NC-REQ-'||r.request_no))>0)$old$,
$new$r.request_no::text=num or(r.requester_name||' '||r.provider_name||' NC-REQ-'||r.request_no)~*rx)$new$, 1),
    -- Money, incentives, vouchers and the custody checks.
    ('public.admin_financial_people(text, text, integer)',
$old$ pat text := naturecare_private.like_pattern(left(p_search,120));$old$,
$new$ pat text := naturecare_private.search_text(left(p_search,120)); ph text[] := naturecare_private.search_phones(left(p_search,120));$new$, 1),
    ('public.admin_financial_people(text, text, integer)',
$old$lower(p.name) like pat or coalesce(p.phone,'') like pat
        or lower(p.team) like pat or lower(p.team_code) like pat$old$,
$new$p.name ~* pat or p.phone like any (ph)
        or p.team ~* pat or p.team_code ~* pat$new$, 1),
    ('public.admin_captain_payment_requests(jsonb, integer, integer)',
$old$  off integer := greatest(coalesce(p_offset, 0), 0);
begin$old$,
$new$  off integer := greatest(coalesce(p_offset, 0), 0);
  rx text := naturecare_private.search_text(f->>'q'); num text := naturecare_private.search_digits(f->>'q');
begin$new$, 1),
    ('public.admin_captain_payment_requests(jsonb, integer, integer)',
$old$c.name ilike '%' || q || '%' or coalesce(r.note, '') ilike '%' || q || '%' or r.request_no::text = ltrim(q, '#')$old$,
$new$c.name ~* rx or r.note ~* rx or r.request_no::text = num$new$, 1),
    ('public.admin_incentive_board(text, uuid, text, integer, integer)',
$old$  q text := nullif(btrim(coalesce(p_query, '')), '');$old$,
$new$  q text := naturecare_private.search_text(p_query); ph text[] := naturecare_private.search_phones(p_query);$new$, 1),
    ('public.admin_incentive_board(text, uuid, text, integer, integer)',
$old$c.name ilike '%' || q || '%' or c.phone like '%' || q || '%'$old$,
$new$c.name ~* q or c.phone like any (ph)$new$, 1),
    ('public.admin_club_members(text, uuid, integer, integer)',
$old$digits text;lim int$old$,
$new$digits text;rx text:=naturecare_private.search_text(p_query);ph text[]:=naturecare_private.search_phones(p_query);lim int$new$, 1),
    ('public.admin_club_members(text, uuid, integer, integer)',
$old$ digits:=regexp_replace(coalesce(q,''),'[^0-9]','','g');$old$,
$new$ digits:=regexp_replace(coalesce(naturecare_private.search_fold(q),''),'[^0-9]','','g');$new$, 1),
    ('public.admin_club_members(text, uuid, integer, integer)',
$old$m.name ilike naturecare_private.club_like(q) or t.name ilike naturecare_private.club_like(q)
    or(length(digits)>=3 and regexp_replace(coalesce(m.phone,''),'[^0-9]','','g') like '%'||digits||'%')$old$,
$new$m.name ~* rx or t.name ~* rx
    or(length(digits)>=3 and regexp_replace(coalesce(m.phone,''),'[^0-9]','','g') like any(ph||('%'||digits||'%')))$new$, 1),
    ('naturecare_private.club_voucher_scope(text, text)',
$old$  cross join lateral(select nullif(btrim(coalesce(p_query,'')),'') q) x
  cross join lateral(select case when regexp_replace(coalesce(x.q,''),'[0-9[:space:]+().-]','','g')=''
    then regexp_replace(coalesce(x.q,''),'[^0-9]','','g') else '' end digits) d
$old$,
$new$  -- Read once for the whole list, not once for every voucher.
  cross join (select nullif(btrim(coalesce(p_query,'')),'') q,naturecare_private.search_text(p_query) rx,naturecare_private.search_phones(p_query) ph,
    case when naturecare_private.search_fold(p_query)~'^[0-9 +().-]*$' then regexp_replace(naturecare_private.search_fold(p_query),'[^0-9]','','g') else '' end digits offset 0) x
$new$, 1),
    ('naturecare_private.club_voucher_scope(text, text)',
$old$v.code ilike naturecare_private.club_like(x.q)
      or coalesce(m.name,a.name) ilike naturecare_private.club_like(x.q)
      or v.title ilike naturecare_private.club_like(x.q)
      or (length(d.digits)>=3 and regexp_replace(coalesce(m.phone,a.phone,''),'[^0-9]','','g') like '%'||d.digits||'%'))$old$,
$new$v.code ~* x.rx
      or coalesce(m.name,a.name) ~* x.rx
      or v.title ~* x.rx
      or (length(x.digits)>=3 and regexp_replace(coalesce(m.phone,a.phone,''),'[^0-9]','','g') like any(x.ph||('%'||x.digits||'%'))))$new$, 1),
    ('public.admin_custody_audit_report(uuid, text, text, integer)',
$old$pat text:=naturecare_private.like_pattern(left(p_search,120));$old$,
$new$pat text:=naturecare_private.search_text(left(p_search,120));$new$, 1),
    ('public.admin_custody_audit_report(uuid, text, text, integer)',
$old$lower(value->>'name')like pat$old$,
$new$value->>'name'~*pat$new$, 1),
    ('public.admin_custody_followup_assignees(text)',
$old$pat text:=naturecare_private.like_pattern(left(nullif(btrim(p_search),''),120));$old$,
$new$pat text:=naturecare_private.search_text(left(p_search,120));$new$, 1),
    ('public.admin_custody_followup_assignees(text)',
$old$lower(name)like pat$old$,
$new$name~*pat$new$, 1),
    ('public.admin_custody_followup_list(text, text, boolean, boolean, integer)',
$old$pat text:=naturecare_private.like_pattern(left(nullif(btrim(p_search),''),120));$old$,
$new$pat text:=naturecare_private.search_text(left(p_search,120));$new$, 1),
    ('public.admin_custody_followup_list(text, text, boolean, boolean, integer)',
$old$lower(j->>'captain_name')like pat$old$,
$new$j->>'captain_name'~*pat$new$, 1),
    ('public.admin_profitability_report(jsonb)',
$old$pat text;
$old$,
$new$pat text;num text:=naturecare_private.search_digits(left(p->>'search',120));
$new$, 1),
    ('public.admin_profitability_report(jsonb)',
$old$ pat:=naturecare_private.like_pattern(left(p->>'search',120));$old$,
$new$ pat:=naturecare_private.search_text(left(p->>'search',120));$new$, 1),
    ('public.admin_profitability_report(jsonb)',
$old$lower(l.product_name) like pat or l.order_no::text like pat$old$,
$new$l.product_name ~* pat or l.order_no::text ~* pat or l.order_no::text = num$new$, 1),
    ('public.admin_profitability_report(jsonb)',
$old$lower(coalesce(pr.name,'')) like pat$old$,
$new$pr.name ~* pat$new$, 1),
    -- Investment.
    ('public.invest_admin_campaigns(jsonb, integer)',
$old$q text := lower(btrim(coalesce(f ->> 'q', '')));$old$,
$new$q text := lower(coalesce(naturecare_private.search_fold(f ->> 'q'), '')); rx text := naturecare_private.search_text(f ->> 'q');$new$, 1),
    ('public.invest_admin_campaigns(jsonb, integer)',
$old$strpos(lower(c.title), q) > 0$old$,
$new$c.title ~* rx$new$, 1),
    ('public.invest_admin_campaigns(jsonb, integer)',
$old$strpos(lower(coalesce(g.name, '')), q) > 0$old$,
$new$g.name ~* rx$new$, 1),
    ('public.invest_admin_deposits(jsonb, integer)',
$old$q text := lower(btrim(coalesce(f ->> 'q', '')));$old$,
$new$q text := lower(coalesce(naturecare_private.search_fold(f ->> 'q'), '')); rx text := naturecare_private.search_text(f ->> 'q'); ph text[] := naturecare_private.search_phones(f ->> 'q');$new$, 1),
    ('public.invest_admin_deposits(jsonb, integer)',
$old$strpos(lower(coalesce(s.name, '')), q) > 0$old$,
$new$s.name ~* rx$new$, 1),
    ('public.invest_admin_deposits(jsonb, integer)',
$old$strpos(coalesce(s.phone, ''), q) > 0$old$,
$new$s.phone like any (ph)$new$, 1),
    ('public.invest_admin_deposits(jsonb, integer)',
$old$strpos(lower(coalesce(d.contact_name, '')), q) > 0$old$,
$new$d.contact_name ~* rx$new$, 1),
    ('public.invest_admin_deposits(jsonb, integer)',
$old$strpos(coalesce(d.contact_phone, ''), q) > 0$old$,
$new$d.contact_phone like any (ph)$new$, 1),
    ('public.invest_admin_deposits(jsonb, integer)',
$old$strpos(lower(coalesce(d.reference, '')), q) > 0$old$,
$new$d.reference ~* rx$new$, 1),
    ('public.invest_admin_deposits(jsonb, integer)',
$old$strpos(lower(coalesce(d.verified_reference, '')), q) > 0$old$,
$new$d.verified_reference ~* rx$new$, 1),
    ('public.invest_admin_log(jsonb, integer)',
$old$q text := lower(btrim(coalesce(f ->> 'q', '')));$old$,
$new$q text := lower(coalesce(naturecare_private.search_fold(f ->> 'q'), '')); rx text := naturecare_private.search_text(f ->> 'q');$new$, 1),
    ('public.invest_admin_log(jsonb, integer)',
$old$strpos(lower(coalesce(z.j ->> 'reference', '')), q) > 0$old$,
$new$z.j ->> 'reference' ~* rx$new$, 1),
    ('public.invest_admin_log(jsonb, integer)',
$old$strpos(lower(coalesce(z.j ->> 'actor_name', '')), q) > 0$old$,
$new$z.j ->> 'actor_name' ~* rx$new$, 1),
    ('public.invest_admin_log(jsonb, integer)',
$old$strpos(lower(coalesce(z.j ->> 'note', '')), q) > 0$old$,
$new$z.j ->> 'note' ~* rx$new$, 1),
    ('public.invest_admin_log(jsonb, integer)',
$old$strpos(lower(coalesce(z.j ->> 'label', '')), q) > 0$old$,
$new$z.j ->> 'label' ~* rx$new$, 1),
    ('public.invest_admin_positions(jsonb, integer)',
$old$q text := lower(btrim(coalesce(f ->> 'q', '')));$old$,
$new$q text := lower(coalesce(naturecare_private.search_fold(f ->> 'q'), '')); rx text := naturecare_private.search_text(f ->> 'q'); ph text[] := naturecare_private.search_phones(f ->> 'q');$new$, 1),
    ('public.invest_admin_positions(jsonb, integer)',
$old$strpos(lower(coalesce(a.name, '')), q) > 0$old$,
$new$a.name ~* rx$new$, 1),
    ('public.invest_admin_positions(jsonb, integer)',
$old$strpos(coalesce(a.phone, ''), q) > 0$old$,
$new$a.phone like any (ph)$new$, 1),
    ('public.invest_admin_positions(jsonb, integer)',
$old$strpos(lower(coalesce(g.name, '')), q) > 0$old$,
$new$g.name ~* rx$new$, 1),
    ('public.invest_admin_products(jsonb, integer)',
$old$q text := lower(btrim(coalesce(f ->> 'q', '')));$old$,
$new$q text := lower(coalesce(naturecare_private.search_fold(f ->> 'q'), '')); rx text := naturecare_private.search_text(f ->> 'q');$new$, 1),
    ('public.invest_admin_products(jsonb, integer)',
$old$strpos(lower(p.name), q) > 0$old$,
$new$p.name ~* rx$new$, 1),
    ('public.invest_admin_sales(jsonb, integer)',
$old$q text := lower(btrim(coalesce(f ->> 'q', '')));$old$,
$new$q text := lower(coalesce(naturecare_private.search_fold(f ->> 'q'), '')); rx text := naturecare_private.search_text(f ->> 'q');$new$, 1),
    ('public.invest_admin_sales(jsonb, integer)',
$old$strpos(lower(coalesce(g.name, '')), q) > 0$old$,
$new$g.name ~* rx$new$, 1),
    ('public.invest_admin_sales(jsonb, integer)',
$old$strpos(lower(coalesce(a.name, '')), q) > 0$old$,
$new$a.name ~* rx$new$, 1),
    ('public.invest_admin_transfers(jsonb, integer)',
$old$q text := lower(btrim(coalesce(f ->> 'q', '')));$old$,
$new$q text := lower(coalesce(naturecare_private.search_fold(f ->> 'q'), '')); rx text := naturecare_private.search_text(f ->> 'q'); ph text[] := naturecare_private.search_phones(f ->> 'q');$new$, 1),
    ('public.invest_admin_transfers(jsonb, integer)',
$old$strpos(lower(coalesce(s.name, '')), q) > 0$old$,
$new$s.name ~* rx$new$, 1),
    ('public.invest_admin_transfers(jsonb, integer)',
$old$strpos(coalesce(s.phone, ''), q) > 0$old$,
$new$s.phone like any (ph)$new$, 1),
    ('public.invest_admin_wallets(jsonb, integer)',
$old$q text := lower(btrim(coalesce(p_filters ->> 'q', '')));$old$,
$new$q text := lower(coalesce(naturecare_private.search_fold(p_filters ->> 'q'), '')); rx text := naturecare_private.search_text(p_filters ->> 'q'); ph text[] := naturecare_private.search_phones(p_filters ->> 'q');$new$, 1),
    ('public.invest_admin_wallets(jsonb, integer)',
$old$strpos(lower(coalesce(s.name, '')), q) > 0$old$,
$new$s.name ~* rx$new$, 1),
    ('public.invest_admin_wallets(jsonb, integer)',
$old$strpos(coalesce(s.phone, ''), q) > 0$old$,
$new$s.phone like any (ph)$new$, 1),
    -- The audit log, diagnostics, backups, telecom and the advertising partners.
    ('public.admin_audit(jsonb, integer, integer)',
$old$pat text := naturecare_private.like_pattern(f ->> 'search');$old$,
$new$pat text := naturecare_private.search_text(f ->> 'search');$new$, 1),
    ('public.admin_audit(jsonb, integer, integer)',
$old$lower(coalesce((select coalesce(nullif(ad.name, ''), ad.email) from public.admins ad where ad.auth_user_id = x.id), naturecare_private.person_name(x.id))) like pat$old$,
$new$coalesce((select coalesce(nullif(ad.name, ''), ad.email) from public.admins ad where ad.auth_user_id = x.id), naturecare_private.person_name(x.id)) ~* pat$new$, 1),
    ('public.admin_audit(jsonb, integer, integer)',
$old$'النظام' like pat$old$,
$new$'النظام' ~* pat$new$, 1),
    ('public.admin_audit(jsonb, integer, integer)',
$old$lower(coalesce(a.after_data ->> 'name', a.before_data ->> 'name', a.after_data ->> 'customer_name', '')) like pat$old$,
$new$coalesce(a.after_data ->> 'name', a.before_data ->> 'name', a.after_data ->> 'customer_name') ~* pat$new$, 1),
    ('public.diagnostics_directory(jsonb, integer)',
$old$lower(i.error_type||' '||i.error_code||' '||i.operation||' '||i.latest_version) like naturecare_private.like_pattern(lower(left(p_filters->>'search',120)))$old$,
$new$(i.error_type||' '||i.error_code||' '||i.operation||' '||i.latest_version) ~* (select naturecare_private.search_text(left(p_filters->>'search',120)))$new$, 1),
    ('public.owner_backup_dashboard(text, integer, text, text, text)',
$old$q text:=left(lower(btrim(coalesce(p_query,''))),100);$old$,
$new$q text:=left(lower(btrim(coalesce(p_query,''))),100); rx text:=naturecare_private.search_text(left(p_query,100));$new$, 1),
    ('public.owner_backup_dashboard(text, integer, text, text, text)',
$old$strpos(lower(object_key||' '||coalesce(sha256,'')||' '||to_char(created_at at time zone 'Asia/Damascus','YYYY-MM-DD HH24:MI')),q)>0$old$,
$new$(object_key||' '||coalesce(sha256,'')||' '||to_char(created_at at time zone 'Asia/Damascus','YYYY-MM-DD HH24:MI'))~*rx$new$, 1),
    ('public.owner_backup_dashboard(text, integer, text, text, text)',
$old$strpos(lower(concat_ws(' ',j.id,j.object_key,j.result->>'object_key',j.error_code,
        to_char(j.created_at at time zone 'Asia/Damascus','YYYY-MM-DD HH24:MI'))),q)>0$old$,
$new$concat_ws(' ',j.id,j.object_key,j.result->>'object_key',j.error_code,
        to_char(j.created_at at time zone 'Asia/Damascus','YYYY-MM-DD HH24:MI'))~*rx$new$, 1),
    ('public.telecom_panel(uuid, jsonb)',
$old$q text:=nullif(btrim(p_filters->>'q'),'');$old$,
$new$q text:=nullif(btrim(p_filters->>'q'),''); rx text:=naturecare_private.search_text(p_filters->>'q'); num text:=naturecare_private.search_digits(p_filters->>'q');$new$, 1),
    ('public.telecom_panel(uuid, jsonb)',
$old$right(t.phone,4)=q or$old$,
$new$right(t.phone,4) in (q,num) or$new$, 1),
    ('public.telecom_panel(uuid, jsonb)',
$old$(strpos(t.full_name,q)>0 or t.transfer_no::text=q)$old$,
$new$(t.full_name~*rx or t.transfer_no::text in (q,num))$new$, 1),
    ('public.ads_partner_settlement_workspace(jsonb)',
$old$f_q text := lower(nullif(btrim(coalesce(f->>'q', '')), ''));$old$,
$new$f_q text := naturecare_private.search_text(f->>'q');$new$, 1),
    ('public.ads_partner_settlement_workspace(jsonb)',
$old$strpos(lower(concat_ws(' ', t.scenario, t.meta_invoice_ref, t.partner_invoice_ref, t.account_id,
            (select c.title from naturecare_private.ads_campaigns c where c.id = t.campaign_id))), f_q) > 0$old$,
$new$concat_ws(' ', t.scenario, t.meta_invoice_ref, t.partner_invoice_ref, t.account_id,
            (select c.title from naturecare_private.ads_campaigns c where c.id = t.campaign_id)) ~* f_q$new$, 1)
    ) x(target, old, new, times)) y order by y.n loop
    if r.first then src := pg_get_functiondef(r.target::regprocedure); end if;
    if (length(src) - length(replace(src, r.old, ''))) / length(r.old) <> r.times then
      raise exception 'unexpected definition of %: %', r.target, r.old;
    end if;
    src := replace(src, r.old, r.new);
    if r.last then execute src; end if;
  end loop;
end $migration$;

notify pgrst, 'reload schema';
