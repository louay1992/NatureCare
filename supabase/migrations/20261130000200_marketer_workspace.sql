alter table public.marketer_memberships add column avatar_path text;
create table naturecare_private.marketer_saved_profits (
  membership_id uuid not null references public.marketer_memberships(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  amount numeric(16,2) not null check (amount >= 0 and amount < 100000000000000),
  primary key (membership_id, product_id)
);
create table naturecare_private.marketer_phone_changes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  old_phone text not null,
  new_phone text not null unique,
  expires_at timestamptz not null
);
create table naturecare_private.marketer_home_preferences (
  membership_id uuid primary key references public.marketer_memberships(id) on delete cascade,
  cards text[] not null default '{}'
    check (cardinality(cards)<=4 and cards <@ array['orders','sales','goal','balance']::text[]),
  monthly_deliveries integer check (monthly_deliveries between 1 and 10000)
);
revoke all on naturecare_private.marketer_saved_profits, naturecare_private.marketer_phone_changes,
  naturecare_private.marketer_home_preferences from public, anon, authenticated;

create function public.marketer_home_preferences() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية نشطة'; end if;
  return coalesce((select jsonb_build_object('cards',cards,'goal',monthly_deliveries)
    from naturecare_private.marketer_home_preferences where membership_id=member),
    '{"cards":[],"goal":null}'::jsonb);
end $$;

create function public.marketer_save_home_preferences(p_cards text[], p_goal integer) returns void
language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية نشطة'; end if;
  if p_cards is null or cardinality(p_cards) <> (select count(distinct k) from unnest(p_cards) k)
  then raise exception 'راجعي اختيار البطاقات'; end if;
  insert into naturecare_private.marketer_home_preferences(membership_id,cards,monthly_deliveries)
  values(member,p_cards,p_goal)
  on conflict (membership_id) do update set cards=excluded.cards, monthly_deliveries=excluded.monthly_deliveries;
end $$;

revoke all on function public.marketer_home_preferences(), public.marketer_save_home_preferences(text[],integer)
  from public, anon;
grant execute on function public.marketer_home_preferences(), public.marketer_save_home_preferences(text[],integer)
  to authenticated;

create function public.marketer_account()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); result jsonb;
begin
  if member is null then raise exception 'يتطلب عضوية نشطة'; end if;
  select jsonb_build_object('id', m.auth_user_id, 'name', coalesce(a.name,m.name),
    'phone', coalesce(a.phone,m.phone), 'avatar_path', m.avatar_path)
  into result from public.marketer_memberships m
  left join naturecare_private.staff_accounts a on a.user_id = m.auth_user_id and a.role = 'marketer'
  where m.id = member;
  return result;
end $$;

create function public.marketer_update_profile(p_name text default null, p_avatar boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.current_business_auth_id(); member uuid := naturecare_private.member_id();
  clean text := nullif(regexp_replace(btrim(p_name),'[[:space:]]+',' ','g'),'');
  picture text := case when p_avatar then uid::text || '/avatar.jpg' else null end;
begin
  if member is null or uid is null then raise exception 'يتطلب عضوية نشطة'; end if;
  if p_name is not null then
    if coalesce(char_length(clean),0) not between 2 and 120 then raise exception 'اكتبي اسماً من حرفين إلى 120 حرفاً'; end if;
    update naturecare_private.staff_accounts set name = clean where user_id = uid and role = 'marketer';
  end if;
  update public.marketer_memberships set name = coalesce(clean,name),
    avatar_path = case when p_avatar is null then avatar_path else picture end
  where id = member;
  if p_name is not null then
    update public.marketers set name = clean where id = (select marketer_id from public.marketer_memberships where id = member);
  end if;
  return public.marketer_account();
end $$;

create function public.marketer_profit_preferences() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية نشطة'; end if;
  return coalesce((select jsonb_object_agg(product_id,amount) from naturecare_private.marketer_saved_profits where membership_id=member),'{}'::jsonb);
end $$;
create function public.marketer_save_profit(p_product uuid, p_amount numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); ceiling numeric;
begin
  if member is null then raise exception 'يتطلب عضوية نشطة'; end if;
  if p_amount is null then
    delete from naturecare_private.marketer_saved_profits where membership_id=member and product_id=p_product;
    return;
  end if;
  select (p->>'max_profit')::numeric into ceiling from jsonb_array_elements(public.commerce_catalog()->'products') p
    where p->>'id' = p_product::text;
  if ceiling is null or p_amount::text in ('NaN','Infinity','-Infinity') or p_amount < 0
    or round(p_amount,2) <> p_amount or p_amount > ceiling then
    raise exception 'راجعي سقف ربح المنتج في الكتالوج';
  end if;
  insert into naturecare_private.marketer_saved_profits(membership_id,product_id,amount)
  values(member,p_product,p_amount)
  on conflict (membership_id,product_id) do update set amount = excluded.amount;
end $$;

-- The login alias changes through the Auth Admin API after password verification.
-- Its database trigger changes the operational phone in the same transaction.
create function public.marketer_prepare_phone_change(p_user uuid, p_new text) returns void
language plpgsql security definer set search_path = '' as $$
declare p_old text; pending naturecare_private.marketer_phone_changes;
begin
  if coalesce(p_new,'') !~ '^09[0-9]{8}$' then raise exception 'أدخلي رقم موبايل سورياً صالحاً'; end if;
  if not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'الوصول غير متاح'; end if;
  select a.phone into p_old from naturecare_private.staff_accounts a
  join public.marketer_memberships m on m.auth_user_id=a.user_id and m.status='approved'
  join public.marketers k on k.id=m.marketer_id and k.active
  join public.sales_teams t on t.id=m.team_id and t.active
  where a.user_id=p_user and a.role='marketer' for update of a;
  if p_old is null then raise exception 'يتطلب حساب مسوّقة فعّال'; end if;
  if naturecare_private.must_change_password(p_user) then raise exception 'غيّري كلمة المرور المؤقتة أولاً'; end if;
  if p_old = p_new then return; end if;
  perform pg_advisory_xact_lock(hashtextextended('marketer-phone:' || p_new, 0));
  if exists(select 1 from naturecare_private.staff_accounts where phone=p_new and user_id<>p_user)
    or exists(select 1 from public.captains where phone=p_new or email=p_new||'@captain.local')
    or exists(select 1 from public.marketer_memberships where phone=p_new and auth_user_id is distinct from p_user)
    or exists(select 1 from auth.users where lower(email) in
      (p_new||'@sales.naturecare.local',p_new||'@captain.local') and id<>p_user)
  then raise exception 'رقم الموبايل مستخدم في حساب آخر'; end if;
  delete from naturecare_private.marketer_phone_changes where expires_at <= now()
    and (user_id=p_user or new_phone=p_new);
  select * into pending from naturecare_private.marketer_phone_changes where user_id=p_user;
  if found and pending.new_phone <> p_new then raise exception 'هناك تغيير آخر قيد التنفيذ. حاولي بعد قليل'; end if;
  insert into naturecare_private.marketer_phone_changes(user_id,old_phone,new_phone,expires_at)
  values(p_user,p_old,p_new,now()+interval '2 minutes')
  on conflict (user_id) do update set expires_at=excluded.expires_at;
end $$;
create function naturecare_private.marketer_sync_phone() returns trigger
language plpgsql security definer set search_path = '' as $$
declare ticket naturecare_private.marketer_phone_changes; staff_phone text;
begin
  if new.email is not distinct from old.email or coalesce(new.email,'') !~ '^09[0-9]{8}@sales\.naturecare\.local$' then return new; end if;
  select phone into staff_phone from naturecare_private.staff_accounts where user_id=new.id and role='marketer' for update;
  if staff_phone is null then return new; end if;
  if lower(coalesce(old.email,'')) <> staff_phone||'@sales.naturecare.local' then
    raise exception 'هوية الدخول غير مطابقة لحساب المسوّقة';
  end if;
  select * into ticket from naturecare_private.marketer_phone_changes
  where user_id=new.id and old_phone=staff_phone and new_phone||'@sales.naturecare.local'=new.email and expires_at>now() for update;
  if not found then raise exception 'يلزم تحقق حديث لتغيير رقم الدخول'; end if;
  update naturecare_private.staff_accounts set phone=ticket.new_phone where user_id=new.id;
  update public.marketers k set phone=ticket.new_phone from public.marketer_memberships m
    where m.auth_user_id=new.id and k.id=m.marketer_id;
  update public.marketer_memberships set phone=ticket.new_phone where auth_user_id=new.id;
  delete from naturecare_private.marketer_phone_changes where user_id=new.id;
  return new;
end $$;
revoke all on function naturecare_private.marketer_sync_phone() from public,anon,authenticated;
create trigger marketer_sync_login_phone after update of email on auth.users
  for each row execute function naturecare_private.marketer_sync_phone();

create function public.marketer_order_history(p_before timestamptz default null, p_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  return coalesce((select jsonb_agg(summary order by q.created_at desc,q.id desc)
    from (select o.* from public.orders o where o.membership_id=member
      and (p_before is null or (o.created_at,o.id)<(p_before,p_id))
      order by o.created_at desc,o.id desc limit 100) q
    cross join lateral (
      select jsonb_build_object('id',q.id,'order_no',q.order_no,'status',q.status,
        'customer_name',q.customer_name,'customer_phone',q.customer_phone,'customer_address',q.customer_address,'customer_note',q.note,
        'items_total',q.items_total,'delivery_fee',q.delivery_fee,'total',q.total,'assignment_reason',q.assignment_reason,
        'created_at',q.created_at,'delivered_at',q.delivered_at,'status_at',coalesce(
          (select max(e.created_at) from public.order_events e
           where e.order_id=q.id and e.status=q.status and q.status in ('delivered','cancelled','returned')
             and coalesce(e.note,'') not like 'وافق الإداري على تعديل%'),q.status_at),
        'items',coalesce((select jsonb_agg(jsonb_build_object('product_id',i.product_id,'name',s.product_name,
          'qty',i.qty,'unit_price',i.unit_price,'profit',s.marketer_profit,'points_per_unit',c.marketer_points) order by i.id)
          from public.order_items i
          join public.order_price_snapshots s on s.item_id=i.id
          left join public.order_item_capital c on c.item_id=i.id
          where i.order_id=q.id),'[]'::jsonb),
        'adjustments',coalesce((select jsonb_agg(jsonb_build_object('amount',p.old_total-p.new_total,
          'reason',p.reason,'decided_at',p.decided_at) order by p.decided_at,p.id)
          from public.price_requests p where p.order_id=q.id and p.status='approved'),'[]'::jsonb)
      ) summary
    ) data
  ),'[]'::jsonb);
end $$;

revoke all on function public.marketer_account(), public.marketer_update_profile(text,boolean),
  public.marketer_profit_preferences(), public.marketer_save_profit(uuid,numeric),
  public.marketer_order_history(timestamptz,uuid), public.marketer_prepare_phone_change(uuid,text)
  from public,anon,authenticated;
grant execute on function public.marketer_account(), public.marketer_update_profile(text,boolean),
  public.marketer_profit_preferences(), public.marketer_save_profit(uuid,numeric),
  public.marketer_order_history(timestamptz,uuid) to authenticated;
grant execute on function public.marketer_prepare_phone_change(uuid,text) to service_role;

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
    values('marketer-avatars','marketer-avatars',false,2097152,array['image/jpeg'])
    on conflict (id) do nothing;
    execute $policy$create policy marketer_avatars_read on storage.objects for select to authenticated
      using (bucket_id='marketer-avatars' and (name=(select auth.uid())::text||'/avatar.jpg' or (select public.is_admin())))$policy$;
    execute $policy$create policy marketer_avatars_write on storage.objects for all to authenticated
      using (bucket_id='marketer-avatars' and name=(select auth.uid())::text||'/avatar.jpg')
      with check (bucket_id='marketer-avatars' and name=(select auth.uid())::text||'/avatar.jpg')$policy$;
  end if;
end $$;
