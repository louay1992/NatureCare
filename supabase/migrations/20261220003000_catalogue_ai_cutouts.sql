-- Keep AI work out of product saves. The queue only describes the selected immutable source.
-- No change to product_media.url, thumb_url, prices, publication or the existing ready covers.
create table naturecare_private.catalogue_cutouts (
 product_id uuid primary key references public.products(id) on delete cascade,
 source text not null,
 baseline jsonb,
 initial_review boolean not null default false,
 state text not null default 'queued' check (state in ('queued','running','review','applied','kept','failed')),
 ticket uuid unique, attempts smallint not null default 0 check (attempts between 0 and 3),
 due timestamptz not null default now(), changed timestamptz not null default now(),
 source_hash text, master_url text, card_url text, issues text[] not null default '{}',
 check ((state='running')=(ticket is not null))
);
revoke all on naturecare_private.catalogue_cutouts from public, anon, authenticated;
create index catalogue_cutouts_due on naturecare_private.catalogue_cutouts(due,product_id)
 where state in ('queued','running');

create function naturecare_private.cutout_source(p_id uuid)
returns table(media_id uuid,source text,cover jsonb)
language sql stable set search_path='' as $$
 select m.id,m.url,m.gallery_cover
 from public.product_media m join public.products p on p.id=m.product_id
 where m.product_id=p_id and m.kind='image' and p.archived_at is null
 order by (m.gallery_cover is not null) desc,(m.role='card') desc nulls last,m.position,m.id limit 1
$$;

create function naturecare_private.queue_cutout(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare m record;
begin
 select * into m from naturecare_private.cutout_source(p_id);
 if not found or m.source !~ '^https://[a-z0-9]+[.]supabase[.]co/storage/v1/object/public/catalogue-media/[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}[.](png|webp|jpg|jpeg|avif)$'
   or (m.cover is not null and (m.cover->>'mode',m.cover->>'state') is distinct from ('auto'::text,'review'::text)) then
   -- Manual cover, original, removed, or already final. Invalidate any outstanding lease.
   update naturecare_private.catalogue_cutouts q set
      state=case when q.card_url=m.cover->>'url' and q.source=m.source then 'applied' else 'kept' end,
      ticket=null,changed=clock_timestamp()
    where q.product_id=p_id and q.state is distinct from
      case when q.card_url=m.cover->>'url' and q.source=m.source then 'applied' else 'kept' end;
   return;
 end if;
 insert into naturecare_private.catalogue_cutouts as q(product_id,source,baseline)
 values(p_id,m.source,m.cover)
 on conflict(product_id) do update set source=excluded.source,baseline=excluded.baseline,
   initial_review=q.initial_review and q.source=excluded.source,
   state='queued',ticket=null,attempts=0,due=now(),changed=clock_timestamp(),
   source_hash=null,master_url=null,card_url=null,issues='{}'
 where q.source<>excluded.source or q.baseline is distinct from excluded.baseline or q.state in ('kept','applied');
end $$;

-- commerce_save_product rebuilds all media. Observe only its final selection at commit.
create function naturecare_private.cutout_media_change() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' or (tg_op='UPDATE' and old.product_id<>new.product_id) then
   perform naturecare_private.queue_cutout(old.product_id);
 end if;
 if tg_op<>'DELETE' then perform naturecare_private.queue_cutout(new.product_id); end if;
 return null;
end $$;
create constraint trigger cutout_after_media after insert or update of product_id,kind,url,position,role,gallery_cover or delete
 on public.product_media deferrable initially deferred for each row
 execute function naturecare_private.cutout_media_change();
revoke all on function naturecare_private.cutout_media_change(),naturecare_private.queue_cutout(uuid),
 naturecare_private.cutout_source(uuid) from public,anon,authenticated;

-- Backfill the live, eligible selection, never an old hard-coded list or an arbitrary secondary photo.
do $seed$
declare r record;
begin
 for r in select p.id from public.products p join public.product_categories c on c.id=p.category_id
   where c.active and p.app_published and p.active and p.archived_at is null
 loop perform naturecare_private.queue_cutout(r.id); end loop;
 -- Existing catalogue artwork may contain promotional graphics which agree across
 -- both networks. Prepare the whole first batch, but keep it for visual approval.
 update naturecare_private.catalogue_cutouts set initial_review=true;
end $seed$;

create function public.catalogue_cutout_claim() returns jsonb
language plpgsql security definer set search_path='' as $$
declare j naturecare_private.catalogue_cutouts;
begin
 update naturecare_private.catalogue_cutouts set state='failed',ticket=null,issues=array['timeout'],changed=now()
  where state='running' and due<=now() and attempts>=3;
 select * into j from naturecare_private.catalogue_cutouts
 where state in ('queued','running') and due<=now() and attempts<3
 order by due,product_id limit 1 for update skip locked;
 if not found then return null; end if;
 update naturecare_private.catalogue_cutouts set ticket=gen_random_uuid(),attempts=attempts+1,
    state='running',changed=now(),due=now()+interval '10 minutes'
  where product_id=j.product_id returning * into j;
 return jsonb_build_object('ticket',j.ticket,'source',j.source,'settings',j.baseline);
end $$;

create function public.catalogue_cutout_finish(p_ticket uuid,p_result jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare j naturecare_private.catalogue_cutouts; m record; root text; notes text[];
 card text:=p_result->>'card'; master text:=p_result->>'master'; digest text:=p_result->>'hash';
 next_state text;
begin
 -- Use the product editor's lock order. Never hold a transaction while processing an image.
 perform pg_advisory_xact_lock(61371,1);
 select * into j from naturecare_private.catalogue_cutouts
  where state='running' and ticket=p_ticket and due>now() for update;
 if not found then return 'stale'; end if;
 select * into m from naturecare_private.cutout_source(j.product_id);
 if not found or m.source<>j.source or m.cover is distinct from j.baseline then
  perform naturecare_private.queue_cutout(j.product_id);
  return 'stale';
 end if;
 if p_result->>'error' in ('processing','source','storage') then
   next_state:=case when j.attempts>=3 then 'failed' else 'queued' end;
   update naturecare_private.catalogue_cutouts set state=next_state,ticket=null,issues=array[p_result->>'error'],
     due=now()+interval '5 minutes'*j.attempts,changed=now() where product_id=j.product_id;
   return next_state;
 end if;
 root:=regexp_replace(j.source,'[^/]+$','');
 if (card ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.]webp$'
   and master ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.]webp$'
   and card<>master and j.source not in (root||card,root||master)
   and digest ~ '^[0-9a-f]{64}$' and jsonb_typeof(p_result->'issues')='array'
   and jsonb_array_length(p_result->'issues')<=10) is not true then raise exception 'invalid cutout'; end if;
 notes:=array(select jsonb_array_elements_text(p_result->'issues'));
 if exists(select 1 from unnest(notes) t where t is null or t not in ('edge','area','detail','disagree','parts','small','review'))
   then raise exception 'invalid cutout reason';end if;
 if j.initial_review and cardinality(notes)=0 then notes:=array['review'];end if;
 next_state:=case when cardinality(notes)>0 then 'review' else 'applied' end;
 if next_state='applied' then
   update public.product_media set gallery_cover=
    coalesce(j.baseline,'{"v":1,"mode":"auto","scale":100,"x":0,"y":0,"tolerance":20}'::jsonb)
      || jsonb_build_object('state','ready','url',root||card)
   where id=m.media_id and product_id=j.product_id and url=j.source and gallery_cover is not distinct from j.baseline;
   if not found then raise exception 'source changed'; end if;
 end if;
 update naturecare_private.catalogue_cutouts set state=next_state,ticket=null,changed=now(),issues=notes,
  source_hash=digest,master_url=root||master,card_url=root||card where product_id=j.product_id;
 return next_state;
end $$;
revoke all on function public.catalogue_cutout_claim(),public.catalogue_cutout_finish(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.catalogue_cutout_claim(),public.catalogue_cutout_finish(uuid,jsonb) to service_role;

-- Only the matching editor can inspect a candidate. Acceptance uses the normal product save.
create function public.admin_catalogue_cutout(p_product uuid, p_retry boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare j naturecare_private.catalogue_cutouts;
begin
 if not coalesce(public.is_admin() and public.console_can_access('catalogue',true),false) then
   raise exception 'يتطلب صلاحية تعديل المعرض' using errcode='42501';end if;
 if p_retry then
   update naturecare_private.catalogue_cutouts set state='queued',attempts=0,due=now(),issues='{}',changed=now()
   where product_id=p_product and state='failed';
 end if;
 select q.* into j from naturecare_private.catalogue_cutouts q
   join naturecare_private.cutout_source(p_product) m on m.source=q.source
 where q.product_id=p_product and q.state<>'kept';
 if not found then return null; end if;
 return jsonb_build_object('state',j.state,'source',j.source,'card',j.card_url,'master',j.master_url,'issues',j.issues);
end $$;
revoke all on function public.admin_catalogue_cutout(uuid,boolean) from public,anon;
grant execute on function public.admin_catalogue_cutout(uuid,boolean) to authenticated;

-- The idle worker checks one indexed boolean before installing any imaging libraries.
create function public.catalogue_cutout_due() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from naturecare_private.catalogue_cutouts where state in ('queued','running') and due<=now())
$$;
revoke all on function public.catalogue_cutout_due() from public,anon,authenticated;
grant execute on function public.catalogue_cutout_due() to service_role;
