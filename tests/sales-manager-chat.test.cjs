// Sales 8.0. The sender and recipient share one active assignment, not a global staff directory.
const test = require("node:test");
const assert = require("node:assert/strict");
const {company, id} = require("./goals-fixture.cjs");

test("private sales chat isolates each active pair, retries, unread watermarks, and team reassignments", async () => {
  const c = await company("smc");
  const { db, raw, call, teams } = c;
  const user = role => c.who(role).uid;
  const inbox = role => call(role, "select sales_chat_inbox()");
  const thread = (role, peer, before = null, team = teams.A) =>
    call(role, "select sales_chat_thread($1,$2,$3)", [team,user(peer),before]);
  const send = (role, peer, text, key, team = teams.A) =>
    call(role, "select sales_chat_send($1,$2,$3,$4)", [team,user(peer),text,id(key)]);
  const seen = (role, peer, through) =>
    call(role, "select sales_chat_read($1,$2,$3)", [teams.A,user(peer),through]);
  const denied = e => e.code === "42501";
  try {
    const senior = user("manager"), line = user("supB");
    await raw("insert into naturecare_private.sales_profiles(user_id,assigned_by) values ($1,$2)", [senior,user("admin")]);
    await raw("update sales_teams set manager_id=$1 where id=$2",[senior,teams.B]);
    await call("manager","select sales_promote_supervisor($1,$2)",[teams.B,line]);
    await raw("update sales_teams set manager_id=$1,deputy_id=$2 where id=$3", [line,senior,teams.A]);
    await db.exec("set role anon");
    await assert.rejects(c.one("select sales_chat_inbox()"),denied);
    await c.as("sup");
    await assert.rejects(c.one("select * from naturecare_private.sales_chat_messages"),denied);
    await assert.rejects(c.one("select * from naturecare_private.sales_chat_peers($1)",[senior]),denied);
    for(const role of ["admin","deputy","cap1"]) {
      assert.deepEqual(await inbox(role),{threads:[],unread:0});
      await assert.rejects(thread(role,"manager"),denied);
      await assert.rejects(send(role,"manager","hello",1),denied);
    }
    const empty = await inbox("sup");
    assert.equal(empty.unread,0);
    assert.deepEqual(new Set(empty.threads.map(t=>t.peerId)),new Set([line,senior]));
    assert.ok(empty.threads.every(t=>t.teamId===teams.A && t.last===null && t.unread===0));
    await assert.rejects(send("sup","sup","hello",2),denied);
    await assert.rejects(send("sup","manager","hello",2,teams.B),denied);
    await assert.rejects(send("sup","manager"," \t\n ",2),/رسالة/);
    await assert.rejects(send("sup","manager","أ".repeat(1501),2),/رسالة/);
    const first = await send("sup","manager","  طلب متابعة  ",5);
    assert.deepEqual(Object.keys(first).sort(),["at","body","id","mine","read"]);
    assert.equal(first.body,"طلب متابعة");
    assert.ok(first.mine && !first.read);
    assert.equal((await send("sup","manager",first.body,5)).id, first.id);
    await assert.rejects(send("sup","manager","تغيير النص",5),/مفتاح/);
    await assert.rejects(send("sup","supB",first.body,5),/مفتاح/);
    const second = await send("sup","manager","تفاصيل",6);
    const other = await send("supB","manager","عرض مختلف",7);
    await send("supB","sup","الطلب",8);
    const incoming = await inbox("manager");
    assert.equal(incoming.unread,3);
    assert.equal(incoming.threads.find(t=>t.peerId===user("sup")).last.id,second.id);
    assert.equal(incoming.threads.find(t=>t.peerId===line && t.teamId===teams.A).last.id,other.id);
    assert.equal(incoming.threads.find(t=>t.teamId===teams.B).last,null);
    const received = (await thread("manager","sup")).rows;
    assert.deepEqual(received.map(m=>m.id),[first.id,second.id]);
    assert.ok(received.every(m=>!m.mine&&!m.read));
    await assert.rejects(thread("manager","sup",other.id),/حدّثي/);
    await assert.rejects(seen("manager","sup",other.id),/حدّثي/);
    assert.equal(await seen("manager","sup",first.id),1);
    assert.equal(await seen("manager","sup",first.id),0);
    assert.equal((await inbox("manager")).unread,2);
    assert.deepEqual((await thread("sup","manager")).rows.map(m=>m.read),[true,false]);
    assert.equal(await seen("sup","manager",second.id),0);
    await send("manager","sup","وصلت",9);
    assert.equal((await thread("sup","manager")).rows.at(-1).mine,false);

    // Warm a long live conversation with equal times. Keyset paging is by the internal sequence, not the timestamp.
    await raw(`insert into naturecare_private.sales_chat_messages(team_id, period_id, sender, recipient, request_id, body, created_at)
      select team_id,period_id,sender,recipient,gen_random_uuid(),'نص '||n,now()
      from naturecare_private.sales_chat_messages cross join generate_series(1,44) n where id=$1 order by n`, [first.id]);
    const latest = await thread("manager","sup");
    const earlier = await thread("manager","sup",latest.next);
    assert.equal(latest.rows.length,40);
    assert.equal(latest.rows[0].body,"نص 5");
    assert.equal(earlier.next,null);
    assert.equal(new Set([...earlier.rows,...latest.rows].map(r=>r.id)).size,47);
    await assert.rejects(send("sup","manager","أخرى",11),/دقيقة/);
    assert.equal((await send("sup","manager",first.body,5)).id,first.id,"retry remains idempotent at the rate limit");
    await raw("update sales_teams set name='Renamed' where id=$1",[teams.A]);
    assert.equal((await thread("manager","sup")).rows.length,40);
    await raw("update sales_teams set active=false where id=$1",[teams.A]);
    assert.equal((await inbox("manager")).unread,0);
    await assert.rejects(thread("manager","sup"),denied);
    await assert.rejects(send("manager","sup","أخرى",12),denied);
    await assert.rejects(seen("manager","sup",second.id),denied);
    await raw("update sales_teams set active=true where id=$1",[teams.A]);
    const restarted = await thread("manager","sup");
    assert.deepEqual(restarted.rows,[]);
    assert.notEqual(restarted.period,latest.period);
    await assert.rejects(call("manager","select sales_chat_send($1,$2,$3,$4,$5)",[teams.A,user("sup"),"متابعة",id(20),latest.period]),denied);
    await assert.rejects(send("sup","manager",first.body,5),/مفتاح/);
    await assert.rejects(seen("manager","sup",second.id),/حدّثي/);
    await send("manager","sup","متابعة جديدة",13);
    await raw("update sales_teams set supervisor_auth_id=null where id=$1",[teams.A]);
    await assert.rejects(thread("manager","sup"),denied);
    await raw("update sales_teams set supervisor_auth_id=$1 where id=$2",[user("sup"),teams.A]);
    assert.equal((await thread("sup","manager")).rows.length,0);
    await raw("update auth.users set banned_until=now()+interval '1 hour' where id=$1", [line]);
    await assert.rejects(send("manager","supB","أخرى",14),denied);
  } finally {
    await db.close();
  }
});
