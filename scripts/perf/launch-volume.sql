-- Extra simulated history for catalogue-seed.sql. Only run in the disposable harness.
begin;
set local session_replication_role = replica;
insert into naturecare_private.withdrawals(id,user_id,amount,fee,area_id,captain_id,status,delivered_by_captain,requested_at)
select md5('withdrawal'||i)::uuid,md5('mu'||(1+i%5400))::uuid,100000,5000,md5('area'||(1+i%140))::uuid,
 md5('cap'||(1+i%40))::uuid,case when i%19=0 then 'pending' else 'paid' end,
 case when i%19<>0 then md5('cap'||(1+i%40))::uuid end, now()-i*interval '28 minutes'
from generate_series(1,18250) i;
insert into naturecare_private.pickup_events(withdrawal_id,kind,created_at)
select w.id,case when j=1 then 'request' else 'paid' end,w.requested_at+j*interval '1 hour'
from naturecare_private.withdrawals w cross join generate_series(1,2) j where j=1 or w.status='paid';
insert into public.price_requests(id,order_id,reason,status,old_total,new_total,decided_at)
select md5('price'||i)::uuid,md5('o'||(i*10))::uuid,'fixture',case when i%4=0 then 'rejected' else 'approved' end,
 53000,52000,now()-i*interval '33 minutes' from generate_series(1,15000) i;
insert into public.order_price_snapshots(item_id,product_name,admin_price,supervisor_margin,marketer_price,marketer_profit,profit_cap,cost,team_id,membership_id,supervisor_auth_id)
select i.id,p.name,20000,10,22000,3000,5000,5000,o.origin_team_id,o.membership_id,md5('supu2')::uuid
from public.orders o join public.order_items i on i.order_id=o.id join public.products p on p.id=i.product_id
where o.membership_id=md5('mm1')::uuid;
update public.orders set tracking_updated_at=status_at where captain_id=md5('cap1')::uuid;
set local session_replication_role = origin;
insert into naturecare_private.catalogue_changes(kind) values ('g');
commit;
analyze;
