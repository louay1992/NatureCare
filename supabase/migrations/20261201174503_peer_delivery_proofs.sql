-- Optional private delivery evidence. Attaching a file never approves or settles an asset transfer.
begin;
create table naturecare_private.peer_proofs (
 id uuid primary key, transfer_id uuid not null references naturecare_private.peer_transfers(id),
 actor_id uuid not null, request_id uuid not null, object_name text not null unique,
 file_name text not null check(length(file_name) between 1 and 120),
 mime_type text not null check(mime_type in ('image/jpeg','image/png','application/pdf')),
 size_bytes integer not null check(size_bytes between 1 and 10485760),
 created_at timestamptz not null default clock_timestamp(), confirmed_at timestamptz,
 unique(actor_id,request_id)
);
alter table naturecare_private.peer_proofs enable row level security;
revoke all on naturecare_private.peer_proofs from public,anon,authenticated;

create function naturecare_private.peer_proof_member(p_transfer uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select public.current_business_auth_id() is not null and exists(select 1 from naturecare_private.peer_transfers t
  where t.id=p_transfer and (public.is_admin() or public.my_captain_id() in(t.sender_id,t.receiver_id)))
$$;
create function public.peer_proof_intent(p_transfer uuid,p_request uuid,p_name text,p_mime text,p_size integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.current_business_auth_id(); proof naturecare_private.peer_proofs; name text:=btrim(p_name); proof_id uuid;
begin
 if not naturecare_private.peer_proof_member(p_transfer) then raise exception 'إثبات العملية غير متاح لهذا الحساب';end if;
 if p_request is null or name is null or length(name) not between 1 and 120 or name ~ '[[:cntrl:]]'
  or p_mime not in ('image/jpeg','image/png','application/pdf') or p_mime is null or p_size is null or p_size not between 1 and 10485760
  then raise exception 'اختر صورة JPEG أو PNG أو مستند PDF حتى10MB';end if;
 perform pg_advisory_xact_lock(hashtextextended('naturecare-peer-proof:'||actor||':'||p_request,0));
 select * into proof from naturecare_private.peer_proofs where actor_id=actor and request_id=p_request;
 if found then
  if proof.transfer_id<>p_transfer or proof.file_name<>name or proof.mime_type<>p_mime or proof.size_bytes<>p_size then raise exception 'مرجع المرفق مستخدم لملف آخر';end if;
 else
  -- Serialize the attachment count for this record without acquiring cash or stock locks.
  perform 1 from naturecare_private.peer_transfers where id=p_transfer for update;
  if (select count(*) from naturecare_private.peer_proofs where transfer_id=p_transfer)>=20 then raise exception 'بلغت العملية الحد الأقصى20مرفقاً';end if;
  proof_id:=gen_random_uuid();
  insert into naturecare_private.peer_proofs(id,transfer_id,actor_id,request_id,object_name,file_name,mime_type,size_bytes)
   values(proof_id,p_transfer,actor,p_request,p_transfer::text||'/'||proof_id::text,name,p_mime,p_size) returning * into proof;
 end if;
 return jsonb_build_object('id',proof.id,'bucket','captain-peer-proofs','path',proof.object_name,'confirmed',proof.confirmed_at is not null);
end $$;

create function public.peer_proof_storage_access(p_path text,p_write boolean default false) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from naturecare_private.peer_proofs p where p.object_name=p_path
  and naturecare_private.peer_proof_member(p.transfer_id)
  and case when p_write then p.actor_id=public.current_business_auth_id() and p.confirmed_at is null and p.created_at>now()-interval '24 hours'
   else p.confirmed_at is not null or p.actor_id=public.current_business_auth_id() end)
$$;

create function public.peer_proof_confirm(p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare proof naturecare_private.peer_proofs; stored boolean;
begin
 select * into proof from naturecare_private.peer_proofs where id=p_id for update;
 if proof.id is null or proof.actor_id is distinct from public.current_business_auth_id()
  or not naturecare_private.peer_proof_member(proof.transfer_id) then raise exception 'المرفق غير متاح لهذا الحساب';end if;
 if proof.confirmed_at is null then
  if to_regclass('storage.objects') is null then raise exception 'خدمة المرفقات غير متاحة في هذه البيئة';end if;
  execute 'select exists(select 1 from storage.objects where bucket_id=$1 and name=$2 and (metadata->>''size'')::bigint=$3 and metadata->>''mimetype''=$4)'
   into stored using 'captain-peer-proofs',proof.object_name,proof.size_bytes,proof.mime_type;
  if not stored then raise exception 'لم يكتمل رفع الملف المطابق؛ أعد المحاولة بنفس المرفق';end if;
  update naturecare_private.peer_proofs set confirmed_at=clock_timestamp() where id=p_id returning * into proof;
 end if;
 return jsonb_build_object('id',proof.id,'name',proof.file_name,'mime_type',proof.mime_type,'size_bytes',proof.size_bytes,
  'bucket','captain-peer-proofs','path',proof.object_name,'created_at',proof.confirmed_at);
end $$;
create function public.peer_proof_list(p_transfer uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not naturecare_private.peer_proof_member(p_transfer) then raise exception 'إثبات العملية غير متاح لهذا الحساب';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.file_name,'mime_type',p.mime_type,'size_bytes',p.size_bytes,
  'bucket','captain-peer-proofs','path',p.object_name,'created_at',p.confirmed_at) order by p.confirmed_at,p.id)
  from naturecare_private.peer_proofs p where p.transfer_id=p_transfer and p.confirmed_at is not null),'[]'::jsonb);
end $$;

-- Supabase owns the storage schema. SQL-only acceptance stacks may omit it; the metadata contracts still load.
do $$begin
 if to_regclass('storage.buckets') is not null and to_regclass('storage.objects') is not null then
  execute $q$insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
   values('captain-peer-proofs','captain-peer-proofs',false,10485760,array['image/jpeg','image/png','application/pdf'])
   on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types$q$;
  execute $q$create policy nc_peer_proof_read on storage.objects for select to authenticated
   using(bucket_id='captain-peer-proofs' and public.peer_proof_storage_access(name,false))$q$;
  execute $q$create policy nc_peer_proof_insert on storage.objects for insert to authenticated
   with check(bucket_id='captain-peer-proofs' and public.peer_proof_storage_access(name,true))$q$;
  -- Restrictive guards keep this bucket private even if another bucket has a broad permissive policy.
  execute $q$create policy nc_peer_proof_read_guard on storage.objects as restrictive for select to authenticated
   using(bucket_id<>'captain-peer-proofs' or public.peer_proof_storage_access(name,false))$q$;
  execute $q$create policy nc_peer_proof_insert_guard on storage.objects as restrictive for insert to authenticated
   with check(bucket_id<>'captain-peer-proofs' or public.peer_proof_storage_access(name,true))$q$;
  execute $q$create policy nc_peer_proof_update_guard on storage.objects as restrictive for update to authenticated
   using(bucket_id<>'captain-peer-proofs') with check(bucket_id<>'captain-peer-proofs')$q$;
  execute $q$create policy nc_peer_proof_delete_guard on storage.objects as restrictive for delete to authenticated
   using(bucket_id<>'captain-peer-proofs')$q$;
  execute $q$create policy nc_peer_proof_anon_guard on storage.objects as restrictive for all to anon
   using(bucket_id<>'captain-peer-proofs') with check(bucket_id<>'captain-peer-proofs')$q$;
 end if;
end $$;
revoke all on function naturecare_private.peer_proof_member(uuid) from public,anon,authenticated;
revoke all on function public.peer_proof_intent(uuid,uuid,text,text,integer),public.peer_proof_storage_access(text,boolean),
 public.peer_proof_confirm(uuid),public.peer_proof_list(uuid) from public,anon;
grant execute on function public.peer_proof_intent(uuid,uuid,text,text,integer),public.peer_proof_storage_access(text,boolean),
 public.peer_proof_confirm(uuid),public.peer_proof_list(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
