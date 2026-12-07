-- Louay, 2026-12-07 (docs/offers-variants-plan.ar.md, phase 1): two automatic catalogue rankings.
-- «وصل حديثاً»: products first published within the last new_days. The first publication is stamped once and kept when
-- a product is hidden and published again.
-- «الأكثر طلباً»: delivered pieces net of returns within the last popular_days; the top popular_count products are ranked.
-- Cancelled, fully returned and undelivered orders never count. The marketer receives the rank and the «new» flag only,
-- never sales figures or dates; the console sees the figures.
begin;
set local lock_timeout = '5s';

alter table public.products add column published_at timestamptz;

create function naturecare_private.stamp_first_publication() returns trigger
language plpgsql set search_path = '' as $$
begin
 if new.app_published and new.published_at is null then new.published_at := now(); end if;
 return new;
end $$;
revoke all on function naturecare_private.stamp_first_publication() from public, anon, authenticated;
create trigger nc_first_publication before insert or update of app_published on public.products
 for each row execute function naturecare_private.stamp_first_publication();

-- Products already published: their first publication in the commerce audit log, else their creation.
update public.products p set published_at = coalesce((
  select min(a.created_at) from public.commerce_audit_log a
  where a.entity_kind = 'products' and a.entity_id = p.id::text and a.after_data ->> 'app_published' = 'true'
    and a.before_data ->> 'app_published' is distinct from 'true'), p.created_at)
where p.app_published and p.published_at is null;

alter table public.commerce_settings
 add column new_days integer not null default 30 check (new_days between 1 and 365),
 add column popular_days integer not null default 30 check (popular_days between 1 and 365),
 add column popular_count integer not null default 12 check (popular_count between 2 and 50);

-- Delivered pieces net of returns per product inside a window.
create function naturecare_private.product_sales(p_days integer)
returns table(product_id uuid, sold bigint)
language sql stable security definer set search_path = '' as $$
 select i.product_id, sum(i.qty - i.wallet_returned_qty)::bigint
 from public.order_items i join public.orders o on o.id = i.order_id
 where o.status = 'delivered' and o.delivered_at > now() - make_interval(days => p_days)
 group by i.product_id
 having sum(i.qty - i.wallet_returned_qty) > 0
$$;

create function naturecare_private.ranking_settings() returns jsonb
language sql stable security definer set search_path = '' as $$
 select jsonb_build_object('new_days', coalesce(max(s.new_days), 30), 'popular_days', coalesce(max(s.popular_days), 30),
  'popular_count', coalesce(max(s.popular_count), 12))
 from public.commerce_settings s where s.id
$$;

-- Adds popular_rank and fresh to the products of a catalogue document, ranking only the products it holds.
create function naturecare_private.with_rankings(p_products jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
 with r as (select naturecare_private.ranking_settings() s),
 ps as (select e.p, e.ord, (e.p ->> 'id')::uuid pid from jsonb_array_elements(coalesce(p_products, '[]'::jsonb)) with ordinality e(p, ord)),
 ranked as (
  select ps.pid, row_number() over (order by so.sold desc, ps.ord) rk
  from ps join naturecare_private.product_sales((select (s ->> 'popular_days')::int from r)) so on so.product_id = ps.pid)
 select coalesce(jsonb_agg(ps.p || jsonb_build_object(
   'popular_rank', (select k.rk from ranked k where k.pid = ps.pid and k.rk <= (select (s ->> 'popular_count')::int from r)),
   'fresh', coalesce(pr.published_at > now() - make_interval(days => (select (s ->> 'new_days')::int from r)), false))
  order by ps.ord), '[]'::jsonb)
 from ps left join public.products pr on pr.id = ps.pid
$$;

-- The marketer catalogue: same products, prices and rules, plus the rank and the «new» flag.
alter function public.commerce_catalog() rename to commerce_catalog_before_rankings;
revoke all on function public.commerce_catalog_before_rankings() from public, anon, authenticated;
create function public.commerce_catalog() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.commerce_catalog_before_rankings();
begin
 return doc || jsonb_build_object('rankings', naturecare_private.ranking_settings(),
  'products', naturecare_private.with_rankings(doc -> 'products'));
end $$;

-- The console catalogue: the rank and «new» flag among the products on sale, the windows, and recent sales net of returns.
alter function public.admin_catalogue() rename to admin_catalogue_before_rankings;
revoke all on function public.admin_catalogue_before_rankings() from public, anon, authenticated;
create function public.admin_catalogue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.admin_catalogue_before_rankings(); ranked jsonb;
begin
 ranked := naturecare_private.with_rankings((select coalesce(jsonb_agg(p), '[]'::jsonb) from jsonb_array_elements(doc -> 'products') p
  join public.products pr on pr.id = (p ->> 'id')::uuid where pr.active and pr.app_published and pr.archived_at is null));
 return doc || jsonb_build_object('rankings', naturecare_private.ranking_settings(),
  'products', coalesce((select jsonb_agg(p || jsonb_build_object(
    'popular_rank', (select (x ->> 'popular_rank')::int from jsonb_array_elements(ranked) x where x ->> 'id' = p ->> 'id'),
    'fresh', coalesce((select (x ->> 'fresh')::boolean from jsonb_array_elements(ranked) x where x ->> 'id' = p ->> 'id'), false),
    'sold_30d', coalesce((select s.sold from naturecare_private.product_sales(30) s where s.product_id = (p ->> 'id')::uuid), 0))
   order by e.ord) from jsonb_array_elements(doc -> 'products') with ordinality e(p, ord)), '[]'::jsonb));
end $$;

create function public.admin_save_catalogue_rankings(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare nd integer; pd integer; pc integer;
begin
 if not public.is_admin() then raise exception 'غير مسموح: إعداد التصنيفات للإدارة'; end if;
 begin
  nd := (p ->> 'new_days')::integer; pd := (p ->> 'popular_days')::integer; pc := (p ->> 'popular_count')::integer;
 exception when others then raise exception 'قيمة غير صالحة في إعداد التصنيفات';
 end;
 if nd is null or nd not between 1 and 365 then raise exception 'أيام «وصل حديثاً» بين 1 و365'; end if;
 if pd is null or pd not between 1 and 365 then raise exception 'أيام «الأكثر طلباً» بين 1 و365'; end if;
 if pc is null or pc not between 2 and 50 then raise exception 'عدد منتجات «الأكثر طلباً» بين 2 و50'; end if;
 perform pg_catalog.pg_advisory_xact_lock(61371, 1);
 update public.commerce_settings set new_days = nd, popular_days = pd, popular_count = pc, updated_at = now() where id;
 if not found then raise exception 'احفظي حدود نسبة المشرفة أولاً'; end if;
 return naturecare_private.ranking_settings();
end $$;

revoke all on function naturecare_private.product_sales(integer), naturecare_private.ranking_settings(),
 naturecare_private.with_rankings(jsonb) from public, anon, authenticated;
revoke all on function public.commerce_catalog(), public.admin_catalogue(), public.admin_save_catalogue_rankings(jsonb) from public, anon;
grant execute on function public.commerce_catalog(), public.admin_catalogue(), public.admin_save_catalogue_rankings(jsonb) to authenticated;

-- The console section release (20261206060000-02) maps the RPC to «الكتالوج». A database rehearsed without that release
-- (tests/migration-numbers.test.cjs) keeps the RPC for full administrators only.
do $section$
begin
 if to_regclass('naturecare_private.console_rpc_access') is null then return; end if;
 insert into naturecare_private.console_rpc_access(rpc, section, write_required)
 values ('admin_save_catalogue_rankings', 'catalogue', true);
end
$section$;

notify pgrst, 'reload schema';
commit;
