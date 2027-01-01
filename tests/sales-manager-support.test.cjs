const test = require("node:test");
const assert = require("node:assert/strict");
const {company, id} = require("./goals-fixture.cjs");

test("support assignment, measured progress, private history and reassignment", async () => {
  const c = await company("smp");
  const {db,call,raw,teams} = c;
  const user = role => c.who(role).uid;
  const list = role => call(role,"select sales_support_plans()");
  const scope = (kind,products=[],role="manager") =>
    call(role,"select sales_support_baseline($1,$2,7,$3)",[teams.A,kind,products]);
  const denied = error => error.code==="42501";
  const senior = user("manager"), line = user("supB");
  try {
    await raw("insert into naturecare_private.sales_profiles(user_id,assigned_by) values ($1,$2)", [senior,user("admin")]);
    await raw("update sales_teams set manager_id=$1 where id=$2",[senior,teams.B]);
    await call("manager","select sales_promote_supervisor($1,$2)",[teams.B,line]);
    await raw("update sales_teams set manager_id=$1,deputy_id=$2 where id=$3", [line,senior,teams.A]);
    await db.exec("set role anon");
    await assert.rejects(c.one("select sales_support_plans()"),denied);
    await c.as("sup");
    await assert.rejects(c.one("select * from naturecare_private.sales_support_plans"),denied);
    await assert.rejects(scope("seed",[],"sup"),denied);
    const baseline = await scope("seed");
    assert.equal(baseline.max,2);
    assert.deepEqual(baseline.assignees.map(a=>a.id),[user("sup"),line,senior]);
    assert.deepEqual((await scope("seed",[],"supB")).assignees.map(a=>a.id),[user("sup"),line]);
    const create=(key,kind="seed",assignee="sup",products=[],base=0,goal=2,role="manager") =>
      call(role,"select sales_support_create($1,$2,7,$3,$4,$5,$6,$7,$8,60,$9)",
        [teams.A,kind,products,baseline.period,base,goal,user(assignee),"نتابع الأداء",id(key)]);
    const update=(role,key,plan,state,note) =>
      call(role,"select sales_support_update($1,$2,$3,$4)",[plan,state,note,id(key)]);
    await assert.rejects(create(621,"seed","manager",[],0,2,"supB"),denied);
    const seed=await create(622);
    assert.equal(await create(622),seed);
    await assert.rejects(create(622,"seed","supB"),/مفتاح/);
    await assert.rejects(create(623),/مفتوحة/);
    assert.equal((await call("sup","select sales_chat_inbox()")).unread,1);
    assert.deepEqual(await list("supB"),[]);
    assert.deepEqual(await list("admin"),[]);
    assert.equal((await list("sup"))[0].current,0);
    await c.marketer("member", id(151), id(251), "Mira", "0933000261", teams.A, "sup");
    assert.equal((await list("manager"))[0].current,1);
    await c.sell("member",id(303),3);
    assert.equal((await list("sup"))[0].current,2);
    assert.equal(await create(622),seed);
    await assert.rejects(scope("seed"),/مسوّقات/);
    await assert.rejects(update("supB",631,seed,"started",""),denied);
    await update("sup",632,seed,"started","تم البدء");
    await update("sup",632,seed,"started","تم البدء");
    await assert.rejects(update("sup",632,seed,"started","تغيير"),/مفتاح/);
    await update("manager",633,seed,"done","أحسنت");
    const progress=(await list("sup"))[0];
    assert.equal(progress.state,"done");
    assert.deepEqual(progress.events.map(e=>e.note),["تم البدء","أحسنت"]);
    assert.equal(progress.complete,false);
    await assert.rejects(update("sup",634,seed,"started",""),/حالة/);
    await assert.rejects(scope("pieces",[]),/المنتجات/);
    assert.equal((await scope("contest")).base,0);
    assert.equal((await scope("owners").catch(()=>null)),null);
    assert.equal((await scope("delivery")).base,1);
    assert.equal((await scope("active")).base,1);
    assert.equal((await scope("repeat")).base,0);
    assert.equal((await scope("sellers",[id(1)])).base,1);
    assert.equal((await scope("pieces",[id(1)])).base,3);
    assert.equal((await scope("personal",[id(1)])).base,0);
    assert.equal((await scope("own")).base,0);
    await assert.rejects(create(641,"pieces","supB",[id(1)],2,4),/الأساس/);
    const pieces=await create(641,"pieces","supB",[id(1)],3,4);
    assert.equal((await list("supB"))[0].current,0);
    await raw("update naturecare_private.sales_support_plans set created_at=now()-interval '1 day' where id=$1",[pieces]);
    await c.sell("member",id(304),1,id(4));
    assert.equal((await list("supB"))[0].current,3);
    assert.equal((await scope("repeat")).base,1);
    const late=await c.place("member",id(305),[{product_id:id(1),qty:1,profit:2}]);
    await raw("update orders set created_at=now()-interval '4 days' where id=$1",[late]);
    assert.equal((await scope("late")).max,1);
    const latePlan=await create(642,"late","manager",[],0,1);
    await c.sell("member",id(306));
    assert.equal((await list("manager")).find(p=>p.id===latePlan).current,0);
    await c.deliver(late);
    assert.equal((await list("manager")).find(p=>p.id===latePlan).current,1);
    await raw("update sales_teams set deputy_id=null where id=$1",[teams.A]);
    await raw("update sales_teams set deputy_id=$1 where id=$2",[senior,teams.A]);
    assert.deepEqual(await list("sup"),[]);
    assert.deepEqual(await list("manager"),[]);
    await assert.rejects(create(622),denied);
    await assert.rejects(update("supB",634,pieces,"done",""),denied);
  } finally {
    await db.close();
  }
});
