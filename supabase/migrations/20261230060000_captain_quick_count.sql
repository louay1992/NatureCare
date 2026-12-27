-- A global switch for the captain's opening count. Counts compare with a frozen
-- snapshot on the device. Neither enabling it nor counting posts a stock movement.
-- The migration runner owns the transaction, including journal and rollback.

create table naturecare_private.captain_quick_count (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default true,
  revision bigint not null default 1,
  changed_by uuid,
  changed_at timestamptz not null default clock_timestamp()
);
alter table naturecare_private.captain_quick_count enable row level security;
revoke all on naturecare_private.captain_quick_count from public, anon, authenticated;
insert into naturecare_private.captain_quick_count default values;

create function public.captain_quick_count_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from naturecare_private.captain_quick_count q
    join public.captains c on c.id = public.my_captain_id()
    where q.enabled and c.active and c.warehouse_id is not null
  )
$$;

-- The warehouse directory already reads this document on load and on every
-- stock invalidation. Retain the original permission check and legacy keys.
alter function public.admin_stock_attention() rename to admin_stock_attention_before_quick_count;
revoke all on function public.admin_stock_attention_before_quick_count() from public, anon, authenticated;
create function public.admin_stock_attention() returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.admin_stock_attention_before_quick_count() ||
    jsonb_build_object('quick_count', jsonb_build_object('enabled', q.enabled, 'revision', q.revision))
  from naturecare_private.captain_quick_count q
$$;

create function public.admin_set_captain_quick_count(p_enabled boolean, p_revision bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare q naturecare_private.captain_quick_count;
begin
  if public.console_can_access('stock', true) is not true then
    raise sqlstate 'PT403' using message = 'تحتاج إلى صلاحية تعديل المخزون.';
  end if;
  if p_enabled is null then raise sqlstate 'PT400' using message = 'حدّد حالة العدّ السريع.'; end if;
  select * into strict q from naturecare_private.captain_quick_count where singleton for update;
  if q.revision is distinct from p_revision then
    raise sqlstate 'PT409' using message = 'تغيّر إعداد العدّ السريع. راجع الحالة الجديدة قبل الحفظ.';
  end if;
  if q.enabled is distinct from p_enabled then
    update naturecare_private.captain_quick_count set enabled = p_enabled,
      changed_by = auth.uid(), changed_at = clock_timestamp(), revision = revision + 1
      where singleton returning * into q;
    -- Private invalidations carry no stock data. Re-read the flag rather than
    -- downloading the complete warehouse when a global switch changes.
    perform naturecare_private.captain_signal(c.id, 'quick_count', null, q.revision)
      from public.captains c where c.active and c.warehouse_id is not null;
    perform naturecare_private.console_rt_signal('stock', 'stock', array[null::uuid]);
  end if;
  return jsonb_build_object('enabled', q.enabled, 'revision', q.revision);
end $$;

revoke all on function public.captain_quick_count_enabled(), public.admin_stock_attention(),
  public.admin_set_captain_quick_count(boolean,bigint) from public, anon, authenticated;
grant execute on function public.captain_quick_count_enabled(), public.admin_stock_attention(),
  public.admin_set_captain_quick_count(boolean,bigint) to authenticated;
