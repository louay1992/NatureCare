// All reads use the authenticated apps' RPCs and the actual migration chain (PGlite).
const test = require("node:test");
const assert = require("node:assert/strict");
const { company, id } = require("./goals-fixture.cjs");

test("Sales 8.0 scopes by current positions, separates private sales, and pages team orders", async () => {
  const c = await company("smq");
  const { db, call, raw, teams } = c;
  const uid = role => c.who(role).uid;
  const identity = role => call(role, "select sales_workspace_identity()");
  const scope = (role, days = 30) => call(role, "select sales_workspace_metrics($1)", [days]);
  const orders = (role, state = "all", team = null, search = null, cursor = null) =>
    call(role, "select sales_workspace_orders(30,$1,$2,$3,$4,$5,$6)",
      [state, team, search, cursor?.asOf ?? null, cursor?.at ?? null, cursor?.id ?? null]);
  try {
    await db.exec("set role anon");
    await assert.rejects(c.one("select sales_workspace_identity()"), /permission denied/);
    await assert.rejects(c.one("select sales_workspace_metrics()"), /permission denied/);
    await assert.rejects(c.one("select sales_workspace_orders()"), /permission denied/);
    await c.as("sup");
    await assert.rejects(c.one("select * from naturecare_private.sales_workspace_teams($1,'general')", [uid("manager")]), /permission denied/);

    // Directory role alone (legacy manager/deputy), other apps and an unrelated team grant no privilege.
    for (const owner of ["manager", "deputy", "admin", "cap1"]) {
      assert.equal(await identity(owner), null);
      assert.equal(await scope(owner), null);
      await assert.rejects(orders(owner), e => e.code === "42501");
    }
    const initial = await identity("sup");
    assert.equal(initial.role,"supervisor");
    assert.equal(initial.ownTeam.id, teams.A);
    assert.equal(initial.teamCount, 1);
    assert.equal((await call("sup", "select sales_workspace_scope()")).role, "supervisor", "legacy scope remains unambiguous");
    assert.deepEqual((await scope("sup")).teams.map(t => t.id), [teams.A]);
    await assert.rejects(scope("sup", 91), /٩٠/);
    await assert.rejects(orders("sup", "unknown"), /راجعي/);

    await c.marketer("member", id(151), id(251), "Mira", "0933000261", teams.A, "sup");
    assert.equal(await scope("member"), null);
    const lines = [{ product_id: id(1), qty: 3, profit: 2 }, { product_id: id(4), qty: 2, profit: 2 }];
    const sold = await c.place("member", id(302), lines);
    await c.deliver(sold);
    const ctx = await call("admin", "select order_return_context($1)", [sold]);
    const pick = [{ item_id: (await raw("select id from order_items where order_id=$1 and product_id=$2", [sold,id(1)]))[0].id, qty: 1 }];
    await call("admin", "select order_return_submit($1,$2,$3,$4::jsonb,$5,true)",
      [id(401),sold,ctx.revision,JSON.stringify(pick),"إعادة قطعة من الطلب"]);
    const old = await c.sell("member",id(303));
    await raw("update orders set created_at=now()-interval '42 days',delivered_at=now()-interval '41 days' where id=$1", [old]);
    const waiting = await c.place("member",id(304),lines);
    await raw("update orders set created_at=now()-interval '120 days' where id=$1", [waiting]);
    const recent = await c.place("member",id(305),lines);
    const cancelled = await c.place("member",id(306),lines);
    await raw("update orders set status='cancelled' where id=$1", [cancelled]);
    const personal = JSON.stringify([{product_id:id(1),qty:1,profit:2}]);
    const q = await call("sup","select supervisor_quote_sale($1,$2,$3::jsonb)",[c.province,c.area,personal]);
    const mine = await call("sup","select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb)",[
      id(307), q.revision, c.province, c.area, JSON.stringify({name:"Adel",phone:"0933111111",address:"Mazza street 1"}), personal]);
    await c.deliver(mine);

    // Current profile links and an explicit team assignment are both required for the general's indirect read.
    const senior = uid("manager"), line = uid("supB");
    await raw("insert into naturecare_private.sales_profiles (user_id,assigned_by) values ($1,$2)", [senior,uid("admin")]);
    await raw("update sales_teams set manager_id=$1 where id=$2",[senior,teams.B]);
    await call("manager","select sales_promote_supervisor($1,$2)",[teams.B,line]);
    await raw("update sales_teams set manager_id=$1,deputy_id=$2 where id=$3",[line,senior,teams.A]);
    const own = id(404);
    await raw("insert into sales_teams(id,name,join_code,supervisor_auth_id,default_margin,active) values ($1,'Own','WOWN2027',$2,10,true)", [own,senior]);
    await raw(`insert into sales_teams(name,join_code,manager_id,default_margin,active)
       select 'الفريق ألف وأربعمائة وخمسة وسبعون '||n,'WKSP'||(5000+n),$1,10,n<=97 from generate_series(1,98) n`,[senior]);
    await raw(`insert into naturecare_private.team_challenges(id,sponsor_id,team_id,title,metric,target,prize,
        join_closes_at,starts_at,ends_at,state,published_at)
      select gen_random_uuid(),$1,$2,'نشاط','orders',10,1000,now(),now(),now()+interval '2 days',
        st,case when st<>'draft' then now()-interval '1 hour' end from unnest(array['draft','open','cancelled']) st`,[uid("sup"),teams.A]);

    const general = await identity("manager");
    assert.equal(general.role,"general");
    assert.equal(general.teamCount,100);
    assert.equal(general.ownTeam.id,own);
    assert.equal((await identity("supB")).role,"manager");
    const directory = await scope("manager");
    assert.equal(directory.teams.length,100);
    assert.equal(new Set(directory.teams.map(t=>t.id)).size,100);
    const team = directory.teams.find(t=>t.id===teams.A);
    assert.equal(team.kind,"via");
    assert.equal(team.managerId,line);
    assert.equal(team.supervisorId,uid("sup"));
    assert.equal(directory.teams.find(t=>t.id===own).kind,"own");
    assert.equal(directory.teams.find(t=>t.id===teams.B).kind,"direct");
    assert.equal(directory.teams.at(-1).members,0);
    assert.deepEqual(directory.teams.at(-1).current.products,[]);
    const deputy = (await scope("supB")).teams;
    assert.deepEqual(deputy.map(t=>[t.id,t.kind]), [[teams.A,"direct"],[teams.B,"own"]]);
    assert.deepEqual((await scope("sup")).teams.map(t=>t.id),[teams.A]);

    const { current, previous } = team;
    assert.equal(current.contests,1);
    assert.equal(current.orders,2);
    assert.equal(current.active,1);
    assert.equal(team.members,1);
    assert.equal(team.open,2);
    assert.equal(team.late,1);
    assert.equal(previous.delivered,1);
    assert.equal(current.delivered,1);
    assert.equal(current.privateDelivered,1);
    const net = async order => Number((await raw("select items_total - wallet_refunded_total n from orders where id=$1", [order]))[0].n);
    assert.equal(current.sales, await net(sold));
    assert.equal(current.personal, await net(mine));
    assert.equal(previous.sales, await net(old));
    assert.equal(current.products.reduce((s,x)=>s+x.sales,0),current.sales);
    assert.equal(current.products.reduce((s,x)=>s+x.personalSales,0),current.personal);
    assert.equal(current.products.find(x=>x.id===id(1)).quantity,2);
    assert.equal(current.products.find(x=>x.id===id(1)).personalQuantity,1);

    const delivered = await orders("manager","delivered");
    assert.equal(delivered.sales,current.sales);
    assert.deepEqual(delivered.rows.map(o=>o.id), [sold]);
    assert.equal(delivered.rows[0].marketer,"Mira");
    assert.doesNotMatch(JSON.stringify(delivered), /Adel|0933111111|Mazza street|customer|phone|profit/);
    assert.equal((await orders("manager","all")).total, current.orders);
    assert.equal((await orders("manager","open")).total, team.open);
    assert.deepEqual((await orders("manager","late")).rows.map(o=>o.id),[waiting]);
    assert.deepEqual((await orders("manager","cancelled")).rows.map(o=>o.id),[cancelled]);
    assert.deepEqual((await orders("manager","open",null,"oil")).rows.map(o=>o.id),[recent,waiting]);
    assert.equal((await orders("manager","all",null,"%")).total,0);
    assert.equal((await orders("supB","all",own)).total,0);
    assert.equal((await orders("sup","all",teams.B)).total,0);
    assert.equal((await orders("manager","all",null,"mIrA")).total,2);

    // Force a time tie at the page boundary. Re-reading the cursor after a transfer must close access.
    await raw(`insert into orders(customer_name,customer_phone,origin_team_id,seller_role,membership_id,seller_auth_id,
        order_source,created_at)
      select 'Redacted','0933000261',origin_team_id,seller_role,membership_id,seller_auth_id,order_source,
        now()-interval '1 hour' from orders cross join generate_series(1,42) where id=$1`,[recent]);
    const first = await orders("manager","open");
    const orderNumber = String(first.rows[0].number).replace(/[0-9]/g,n=>"٠١٢٣٤٥٦٧٨٩"[n]);
    const exact = await orders("manager","open",null,"طلب رقم "+orderNumber);
    assert.deepEqual(exact.rows.map(row=>row.id), [first.rows[0].id]);
    assert.equal((await orders("manager","open",null,"طلب رقم ٩٩٩٩")).total,0);
    assert.equal(first.total,44);
    assert.equal(first.rows.length,40);
    assert.ok(first.next);
    const second = await orders("manager","open",null,null,first.next);
    assert.equal(second.next,null);
    assert.equal(new Set([...first.rows,...second.rows].map(o=>o.id)).size,44);
    assert.equal((await orders("manager","open",null,orderNumber)).rows[0].id,first.rows[0].id);
    await raw("update sales_teams set deputy_id=null where id=$1", [teams.A]);
    assert.equal((await orders("manager","open",null,null,first.next)).total,0);
    assert.equal((await scope("manager")).teams.length,99);
    assert.equal((await orders("supB","open")).total,44);
    await raw("update auth.users set banned_until=now()+interval '1 hour' where id=$1",[line]);
    assert.equal(await identity("supB"),null);
    await assert.rejects(orders("supB"),e=>e.code==="42501");
  } finally {
    await db.close();
  }
});
